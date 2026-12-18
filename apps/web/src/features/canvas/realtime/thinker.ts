import type { Hooks } from "./audio.ts";
import { sessionUpdate, type Tool } from "./protocol.ts";

export const thinkerUrl = "http://127.0.0.1:18080/v1";
export const thinkerModel = "fishaudio/realtime1-mini-thinker";

export async function checkThinker() {
  const response = await fetch(thinkerUrl + "/models", {
    credentials: "omit",
    redirect: "error",
    signal: AbortSignal.timeout(12000),
  });
  return (
    response.ok &&
    (await response.json()).data.some(
      (m: { id: string }) => m.id === thinkerModel,
    )
  );
}

export function encodeWav(frames: Int16Array[]) {
  const size = frames.reduce((sum, f) => sum + f.byteLength, 0);
  const bytes = new Uint8Array(44 + size);
  const view = new DataView(bytes.buffer);
  const label = (offset: number, text: string) =>
    bytes.set(new TextEncoder().encode(text), offset);
  label(0, "RIFF");
  view.setUint32(4, 36 + size, true);
  label(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, 16000, true);
  view.setUint32(28, 32000, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  label(36, "data");
  view.setUint32(40, size, true);
  let index = 44;
  for (const frame of frames)
    for (const sample of frame) {
      view.setInt16(index, sample, true);
      index += 2;
    }
  let raw = "";
  for (let i = 0; i < bytes.length; i += 8192)
    raw += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(raw);
}

export function compactTools(tools: Tool[]) {
  return tools.map(({ name, description, parameters }) => {
    const props = (parameters.properties ?? {}) as Record<
      string,
      { type?: string }
    >;
    const properties = Object.fromEntries(
      Object.entries(props).map(([key, field]) => [
        key,
        field.type ? { type: field.type } : {},
      ]),
    );
    return {
      type: "function",
      function: {
        name,
        description: description.slice(0, 88),
        parameters: {
          type: "object",
          properties,
          required: parameters.required,
        },
      },
    };
  });
}

type ModelCall = { id: string; function: { name: string; arguments: string } };
type Reply = { content?: string; tool_calls?: ModelCall[] };
export function thinker(h: Hooks & { thinking: () => void }) {
  const tools = compactTools(h.tools);
  const instructions =
    sessionUpdate(h.locale, []).session.instructions +
    " Respond in " +
    h.locale +
    ".";
  let active: AbortController | undefined;
  let frames: Int16Array[] = [];
  let speaking = false,
    voice = 0,
    silence = 0;
  function cancel() {
    active?.abort();
    active = undefined;
  }
  h.signal.addEventListener("abort", cancel, { once: true });
  async function respond(input: Int16Array[], signal: AbortSignal) {
    const messages: Record<string, unknown>[] = [
      { role: "system", content: instructions },
      {
        role: "user",
        content: [
          {
            type: "input_audio",
            input_audio: { format: "wav", data: encodeWav(input) },
          },
        ],
      },
    ];
    const calls = new Set<string>();
    const turn = crypto.randomUUID();
    for (let step = 0; step < 8; step++) {
      signal.throwIfAborted();
      h.thinking();
      const response = await fetch(thinkerUrl + "/chat/completions", {
        method: "POST",
        credentials: "omit",
        redirect: "error",
        signal: AbortSignal.any([signal, AbortSignal.timeout(85000)]),
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: thinkerModel,
          stream: false,
          messages,
          tools,
          temperature: 0,
          max_tokens: 512,
        }),
      });
      if (!response.ok) throw Error();
      const choice = (await response.json()).choices[0];
      signal.throwIfAborted();
      if (choice.finish_reason === "length") throw Error();
      const message: Reply = choice.message;
      if (!message.tool_calls?.length) {
        if (!message.content?.trim()) throw Error();
        h.reply(message.content.trim());
        h.ready();
        return;
      }
      messages.push({
        role: "assistant",
        content: message.content ?? "",
        tool_calls: message.tool_calls,
      });
      for (const call of message.tool_calls) {
        signal.throwIfAborted();
        if (
          !call.id ||
          calls.has(call.id) ||
          !tools.some((t) => t.function.name === call.function.name)
        )
          throw Error();
        calls.add(call.id);
        const args = JSON.parse(call.function.arguments);
        if (!args || typeof args !== "object" || Array.isArray(args))
          throw Error();
        const result = await h.execute({
          callId: turn + "-" + call.id,
          name: call.function.name,
          arguments: args,
        });
        signal.throwIfAborted();
        const text = JSON.stringify(result);
        messages.push({
          role: "tool",
          tool_call_id: call.id,
          content:
            text.length <= 5500
              ? text
              : JSON.stringify({
                  status: "too_large",
                  hint: "Narrow itemIds or command_schema path.",
                }),
        });
      }
    }
    throw Error();
  }
  h.ready();
  return {
    cancel,
    append(frame: Int16Array) {
      if (h.signal.aborted) return;
      const loud =
        frame.reduce((s, v) => s + v * v, 0) > frame.length * 500 ** 2;
      frames.push(frame);
      if (!speaking) {
        if (frames.length > 7) frames.shift();
        voice = loud ? voice + 1 : 0;
        if (voice < 3) return;
        cancel();
        h.interrupt();
        speaking = true;
      }
      silence = loud ? 0 : silence + 1;
      if (silence < 9 && frames.length < 300) return;
      const input = frames;
      frames = [];
      speaking = false;
      voice = 0;
      silence = 0;
      const controller = new AbortController();
      active = controller;
      void respond(input, controller.signal).catch(() => {
        if (!controller.signal.aborted) h.error();
      });
    },
  };
}

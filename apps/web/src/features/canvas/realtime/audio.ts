import worklet from "./mic-worklet.js?url";
import {
  FishTurns,
  sessionUpdate,
  toolResult,
  type Call,
  type Tool,
  type Output,
} from "./protocol.ts";

export type Hooks = {
  signal: AbortSignal;
  locale: string;
  ready: () => void;
  error: (failedUpgrade?: string) => void;
  interrupt: () => void;
  reply: (text: string) => void;
  tools: Tool[];
  execute: (call: Call) => Promise<Output>;
};

export async function microphone(
  signal: AbortSignal,
  frame: (pcm: Int16Array) => void,
  lost: () => void,
  sampleRate = 24000,
) {
  const context = new AudioContext({ sampleRate });
  signal.addEventListener("abort", () => void context.close(), { once: true });
  await context.resume();
  await context.audioWorklet.addModule(worklet);
  if (signal.aborted) return;
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1, echoCancellation: true },
    video: false,
  });
  const stop = () => stream.getTracks().forEach((track) => track.stop());
  if (signal.aborted) return stop();
  signal.addEventListener("abort", stop, { once: true });
  stream.getAudioTracks()[0].onended = lost;
  const input = new AudioWorkletNode(context, "od-input", {
    numberOfOutputs: 0,
  });
  input.port.onmessage = (e) => {
    if (!signal.aborted) frame(e.data);
  };
  context.createMediaStreamSource(stream).connect(input);
}

export function fish(h: Hooks) {
  const { signal } = h;
  const turns = new FishTurns(h.tools);
  const attempt = "/od-fish/" + crypto.randomUUID();
  const socket = new WebSocket(
    new URL(attempt, location.origin.replace(/^http/, "ws")),
  );
  const send = (event: unknown) => {
    if (!signal.aborted && socket.readyState === WebSocket.OPEN)
      socket.send(JSON.stringify(event));
  };
  let text = "";
  let opened = false;
  const timeout = setTimeout(
    () => h.error(opened ? undefined : attempt),
    15000,
  );
  signal.addEventListener(
    "abort",
    () => {
      clearTimeout(timeout);
      turns.interrupt();
      socket.close();
    },
    { once: true },
  );
  socket.onclose = () => {
    if (!signal.aborted) h.error(opened ? undefined : attempt);
  };
  socket.onopen = () => {
    opened = true;
    send(sessionUpdate(h.locale, h.tools));
  };
  socket.onmessage = async (message) => {
    if (signal.aborted) return;
    try {
      const e = JSON.parse(message.data);
      switch (e.type) {
        case "session.updated":
          if (e.session?.output_modalities?.join() !== "text") return h.error();
          clearTimeout(timeout);
          h.ready();
          break;
        case "input_audio_buffer.speech_started":
          turns.interrupt();
          h.interrupt();
          break;
        case "response.created":
          turns.start(e.response.id);
          text = "";
          break;
        case "response.output_text.delta":
          if (turns.active(e.response_id)) h.reply((text += e.delta));
          break;
        case "response.function_call_arguments.done": {
          if (!e.call_id) return h.error();
          const result = await turns.run(
            e.response_id,
            e.call_id,
            e.name,
            e.arguments,
            h.execute,
          );
          if (result) send(toolResult(e.call_id, result));
          break;
        }
        case "response.done":
          turns.finish(e.response.id);
          if (e.response.status === "failed") h.error();
          break;
        case "error":
          h.error();
      }
    } catch {
      h.error();
    }
  };
  return {
    append(pcm: Int16Array) {
      if (socket.bufferedAmount > 192000) return h.error();
      send({
        type: "input_audio_buffer.append",
        audio: btoa(
          String.fromCharCode(
            ...new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength),
          ),
        ),
      });
    },
    cancel() {
      turns.interrupt();
      send({ type: "response.cancel" });
    },
  };
}

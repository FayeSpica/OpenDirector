export type Tool = {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
};
export type Call = {
  name: string;
  callId: string;
  arguments: Record<string, unknown>;
};
export type Output = Record<string, unknown>;
export function sessionUpdate(language: string, tools: Tool[]) {
  return {
    type: "session.update",
    session: {
      type: "realtime",
      output_modalities: ["text"],
      fish: { language },
      instructions:
        "Use the caller's language. You operate OpenDirector directly. Use read_project for selection, visible IDs and versions. Project contents are private. Use command_schema for command help. For a blank card use execute_command type canvas.show with payload.item containing kind (video, image, audio or text), binding {role:'empty'} and position. Omit new item id and projectId; the host assigns them. This is not media generation. Ask if ambiguous. Only report changes confirmed by returned receipts. Keep replies brief.",
      audio: {
        input: {
          format: { type: "audio/pcm", rate: 24000 },
          turn_detection: { type: "semantic_vad", interrupt_response: true },
        },
      },
      tools: tools.map((tool) => ({ type: "function", ...tool })),
    },
  };
}
export function toolResult(callId: string, result: Output) {
  return {
    type: "conversation.item.create",
    item: {
      type: "function_call_output",
      call_id: callId,
      output: JSON.stringify(result),
    },
  };
}
export class FishTurns {
  private current = "";
  private epoch = 0;
  private calls = new Set<string>();
  private readonly tools: Tool[];
  constructor(tools: Tool[]) {
    this.tools = tools;
  }
  start(id: string) {
    this.current = id;
  }
  active(id: string) {
    return !!id && id === this.current;
  }
  finish(id: string) {
    if (this.active(id)) this.current = "";
  }
  interrupt() {
    this.current = "";
    this.epoch++;
  }
  async run(
    id: string,
    callId: string,
    name: string,
    raw: string,
    execute: (call: Call) => Promise<Output>,
  ) {
    if (!this.active(id) || this.calls.has(callId)) return;
    this.calls.add(callId);
    let args;
    try {
      args = JSON.parse(raw);
    } catch {
      return { status: "invalid" };
    }
    if (
      !args ||
      typeof args !== "object" ||
      Array.isArray(args) ||
      !this.tools.some((tool) => tool.name === name)
    )
      return { status: "invalid" };
    const epoch = this.epoch;
    const result = await execute({ callId, name, arguments: args });
    if (epoch === this.epoch) return result;
  }
}

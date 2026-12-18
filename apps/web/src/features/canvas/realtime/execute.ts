import { json, request } from "../../../backend/api.ts";
import { creationClient } from "../../../backend/creationClient.ts";
import type { WorkspaceRuntime } from "../workspace/runtimeTypes.ts";
import type { Call, Tool, Output } from "./protocol.ts";

export async function connectTools(project: string, signal: AbortSignal) {
  const base = `/creation/projects/${project}/assistant/realtime`;
  const session = await request<{ id: string; tools: Tool[] }>(base, {
    method: "POST",
  });
  const path = base + "/" + session.id;
  const close = () => {
    void request(path, { method: "DELETE", keepalive: true }).catch(() => {});
  };
  if (signal.aborted) {
    close();
    throw new DOMException("", "AbortError");
  }
  signal.addEventListener("abort", close, { once: true });
  return {
    tools: session.tools,
    async invoke(
      rt: WorkspaceRuntime,
      call: Call,
      cursor: number,
      requestSignal: AbortSignal,
      backgroundRefresh = false,
    ): Promise<Output> {
      const client = creationClient(project);
      const selection = rt.selectedRef.current.join();
      if (rt.doc.id !== project || rt.switchPending.current || signal.aborted)
        return { status: "stale" };
      const result = await request<Output>(path, {
        ...json("POST", { ...call, cursor }),
        signal: requestSignal,
      });
      if (
        result.status === "applied" &&
        !signal.aborted &&
        !rt.switchPending.current
      ) {
        const refresh = async () => {
          await client
            .refresh(
              typeof result.eventCursor === "number"
                ? result.eventCursor
                : undefined,
              true,
            )
            .catch(() => {});
          if (
            typeof result.itemId === "string" &&
            selection === rt.selectedRef.current.join() &&
            !requestSignal.aborted &&
            !signal.aborted &&
            !rt.switchPending.current &&
            client.snapshot.canvasItems.some(
              (i) => i.id === result.itemId && i.visible,
            )
          ) {
            rt.setSelectedEdges([]);
            rt.setDismissedComposer(result.itemId);
            rt.setSelected([result.itemId]);
          }
        };
        if (backgroundRefresh) void refresh();
        else await refresh();
      }
      if (call.name === "read_project" && Array.isArray(result.canvasItems)) {
        const ids = new Set(result.canvasItems.map((i) => i.id));
        result.selection = rt.selectedRef.current.filter((id: string) =>
          ids.has(id),
        );
        result.center = rt.center();
      }
      return result;
    },
  };
}

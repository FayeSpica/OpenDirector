import { creationClient } from "../../../backend/creationClient.ts";
import type { WorkspaceRuntime } from "../workspace/runtimeTypes.ts";
import { connectTools } from "./execute.ts";
import type {Action} from "../../providers/voiceExamples";
export type Result =
  | "created"
  | "videoCreated"
  | "selected"
  | "moved"
  | "fitted"
  | "ambiguous"
  | "missing"
  | "locked"
  | "stale"
  | "failed"
  | "busy"
  | "invalid";

export type VisibleItem = { id: string; kind: string; centerX: number };
export function resolveTarget(items: VisibleItem[], action: Action) {
  const candidates = items.filter(
    (i) => action !== "select_video" || i.kind === "video",
  );
  if (action !== "select_video")
    candidates.sort((a, b) =>
      action === "select_left" ? a.centerX - b.centerX : b.centerX - a.centerX,
    );
  if (!candidates.length) return { error: "missing" } as const;
  if (
    candidates.length > 1 &&
    (action === "select_video" ||
      Math.abs(candidates[0].centerX - candidates[1].centerX) < 1)
  )
    return { error: "ambiguous" } as const;
  return { id: candidates[0].id } as const;
}

export function observe(rt: WorkspaceRuntime) {
  const { doc, flow } = rt;
  const bounds = rt.canvasRegion.current?.getBoundingClientRect();
  const visible = doc.nodes.flatMap((node) => {
    const internal = flow.getInternalNode(node.id);
    if (!bounds || !internal || internal.hidden || node.type === "group")
      return [];
    const { x, y } = flow.flowToScreenPosition(
      internal.internals.positionAbsolute,
    );
    const w = node.width * flow.getZoom(),
      h = node.height * flow.getZoom();
    if (
      x + w <= bounds.left ||
      x >= bounds.right ||
      y + h <= bounds.top ||
      y >= bounds.bottom
    )
      return [];
    return [{ id: node.id, kind: node.type, centerX: x + w / 2 }];
  });
  return {
    project: doc.id,
    cursor: creationClient(doc.id).snapshot.eventCursor,
    visible,
    selection: [...rt.selectedRef.current] as string[],
    nodes: doc.nodes,
  };
}

export async function executeIntent(
  rt: WorkspaceRuntime,
  action: Action,
  view: ReturnType<typeof observe>,
  signal: AbortSignal,
): Promise<Result> {
  const { project, cursor, selection, visible, nodes } = view;
  const current = () =>
    !signal.aborted &&
    !rt.switchPending.current &&
    rt.doc.id === project &&
    creationClient(project).snapshot.eventCursor === cursor &&
    rt.doc.nodes === nodes &&
    selection.join() === rt.selectedRef.current.join();
  if (!current()) return "stale";
  let target: string | undefined;
  if (action.startsWith("select_")) {
    const match = resolveTarget(visible, action);
    if (match.error) return match.error;
    target = match.id;
  } else if (action.startsWith("move_")) {
    if (selection.length !== 1) return "ambiguous";
    target = selection[0];
    if (!visible.some((v) => v.id === target)) return "missing";
  }
  if (action === "fit") {
    if (!nodes.length) return "missing";
    return (await rt.flow.fitView({ padding: 0.2, maxZoom: 1.2 }))
      ? "fitted"
      : "failed";
  }
  if (action.startsWith("select_") && target) {
    rt.setSelectedEdges([]);
    if (!selection.includes(target)) rt.setDismissedComposer(target);
    rt.setSelected([target]);
    return "selected";
  }
  const client = creationClient(project);
  const gateway = await connectTools(project, signal);
  if (!current()) return "stale";
  const call = (args: Record<string, unknown>) =>
    gateway.invoke(
      rt,
      { name: "execute_command", callId: crypto.randomUUID(), arguments: args },
      cursor,
      signal,
    );
  if (action === "create_note" || action === "create_video") {
    const center = rt.center();
    const position = { x: center.x - 150, y: center.y - 70 };
    while (
      nodes.some(
        (n) =>
          Math.abs(n.position.x - position.x) < 50 &&
          Math.abs(n.position.y - position.y) < 50,
      )
    ) {
      position.x += 64;
      position.y += 56;
    }
    const result = await call({
      type: "canvas.show",
      payload: {
        item: {
          kind: action === "create_video" ? "video" : "text",
          position,
          binding: { role: "empty" },
        },
      },
    });
    return result.status === "applied"
      ? action === "create_video"
        ? "videoCreated"
        : "created"
      : "failed";
  }
  const before = client.snapshot.canvasItems.find((i) => i.id === target);
  if (!before || !target || before.parentId || rt.lockedIds.has(target))
    return "locked";
  const position = {
    x:
      before.position.x +
      (action === "move_left" ? -100 : action === "move_right" ? 100 : 0),
    y: before.position.y + (action === "move_down" ? 100 : 0),
  };
  const result = await call({
    type: "canvas.move",
    payload: { items: [{ itemId: target, position }] },
    expectedVersions: [
      { objectType: "canvas_item", id: target, revision: before.revision },
    ],
  });
  return result.status === "applied" ? "moved" : "failed";
}

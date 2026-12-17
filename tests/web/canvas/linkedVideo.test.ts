import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { externalImportMode } from "../../../apps/web/src/features/canvas/workspace/entryPoints.ts";
import { CreationClient } from "../../../apps/web/src/backend/creationClient.ts";
import { CreationProjection } from "../../../apps/web/src/backend/creationProjection.ts";
import { createNode } from "../../../apps/web/src/features/providers/model.ts";
import { buildCanvasArchive } from "../../../apps/web/src/features/library/canvasArchive.ts";

test("linked video uses a single canvas command and reopens without uploading", async () => {
  const snapshot = JSON.parse(readFileSync(new URL("../../fixtures/creation-project.json", import.meta.url), "utf8"));
  Object.assign(snapshot, { canvasItems: [], generationSpecs: [], references: [], editorDocuments: [], jobs: [], results: [], assets: [] });
  const client = new CreationClient(snapshot.project.id);
  client.install(snapshot);
  client.view = async () => ({ projectId: client.id, clientId: crypto.randomUUID(), viewport: { x: 0, y: 0, zoom: 1 },
    selectedItemIds: [], activeEditorId: null, playheads: [], generationCounts: {} });
  const projection = new CreationProjection(client);
  const doc = await projection.read();
  projection.baseline = doc;
  projection.basis = snapshot;
  const link = { projectId: client.id, assetId: crypto.randomUUID(), size: 123, fingerprint: "sha256:" + "b".repeat(64), name: "clip.mp4" };
  const node = createNode("video", { x: 0, y: 0 }, { linkedVideo: link, title: link.name, mediaRole: "asset", backendAssetId: link.assetId });
  let staged = false;
  client.stageLinkedVideo = async value => { assert.deepEqual(value, link); staged = true; };
  const { operations } = await projection.prepare({ ...doc, nodes: [node] });
  assert.equal(operations.length, 1);
  const show = operations[0]!;
  assert.ok(show.type === "canvas.show");
  assert.equal(staged, true);
  assert.ok(!("linkedVideoSize" in show.payload));
  const saved = { ...snapshot, canvasItems: [{ ...show.payload.item, visible: true, revision: 1 }],
    assets: [{ ...link, id: link.assetId, revision: 1, kind: "video", provenance: { source: "manual" }, metadata: { size: 123, mimeType: "video/mp4" } }] };
  client.linkedVideoIds = new Set([link.assetId]);
  client.install(saved);
  const restored = await new CreationProjection(client).read();
  assert.deepEqual(restored.nodes[0]?.data.linkedVideo, link);
  assert.equal(restored.nodes[0]?.data.src, undefined);
  await assert.rejects(buildCanvasArchive(restored));
});

test("desktop video drops never implicitly upload, including mixed batches", () => {
  const video = { name: "clip.MP4", type: "" };
  const photo = { name: "photo.png", type: "image/png" };
  assert.equal(externalImportMode([video], true), "link");
  assert.equal(externalImportMode([photo, video], true), "choose");
  assert.equal(externalImportMode([{ name: "movie.mov", type: "video/quicktime" }], true), "choose");
  assert.equal(externalImportMode([photo], true), "upload");
  assert.equal(externalImportMode([video], false), "upload");
});

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { assetReference, CreationClient } from "../../../src/backend/creationClient.ts";
import { timelineOutputItem, timelinePublication } from "../../../src/backend/timelinePublication.ts";
import type { ProjectSnapshot } from "../../../src/contracts/generated.ts";

function fixture() {
  const snapshot = JSON.parse(
    readFileSync(new URL("../../fixtures/creation-project.json", import.meta.url), "utf8"),
  ) as ProjectSnapshot;
  const source = snapshot.canvasItems.find((item) => item.kind === "timeline")!;
  const video = snapshot.canvasItems.find((item) => item.kind === "video")!;
  const asset = snapshot.assets.find((item) => item.kind === "video")!;
  assert.equal(source.binding.role, "editor");
  return { snapshot, source, video, asset };
}

test("timeline render lookup has a linear asset-identity read budget on misses", () => {
  const { snapshot, source, video, asset } = fixture();
  const size = 400;
  let reads = 0;
  const assets = Array.from({ length: size }, (_, index) => ({
    ...asset,
    get id() {
      reads++;
      return `available-${index}`;
    },
  }));
  const canvasItems: ProjectSnapshot["canvasItems"] = [
    source,
    ...Array.from({ length: size }, (_, index) => ({
      ...video,
      id: `candidate-${index}`,
      visible: true,
      binding: {
        role: "material" as const,
        objectRef: assetReference({ ...asset, id: `missing-${index}` }),
      },
    })),
  ];
  assert.equal(timelineOutputItem({ ...snapshot, assets, canvasItems }, source.id), undefined);
  assert.ok(reads <= size * 4, `Read ${reads} asset identities for ${size} assets and ${size} candidates`);
});

test("an explicit publication target does not inspect render assets", () => {
  const { snapshot, source, video } = fixture();
  const client = new CreationClient(snapshot.project.id);
  const explicitSnapshot: ProjectSnapshot = {
    ...snapshot,
    canvasItems: [source, { ...video, visible: true }],
    get assets(): ProjectSnapshot["assets"] {
      throw new Error("Explicit target inspected render assets");
    },
  };
  assert.equal(typeof timelinePublication(client, explicitSnapshot, source.id, undefined, video.id), "function");
});

import assert from "node:assert/strict";
import test from "node:test";
import { partitionStoryboardAssets } from "../../../apps/web/src/features/drama/dramaPresets.ts";
import { drama as enDrama } from "../../../apps/web/src/i18n/messages/en-US/drama.ts";
import { drama as zhDrama } from "../../../apps/web/src/i18n/messages/zh-CN/drama.ts";

test("zh-CN and en-US drama message catalogs have identical keys and zero Chinese leakage in en-US", () => {
  const zhKeys = Object.keys(zhDrama).sort();
  const enKeys = Object.keys(enDrama).sort();
  assert.deepEqual(zhKeys, enKeys);

  const cjk = /[\u3400-\u9fff]/;
  for (const key of enKeys as Array<keyof typeof enDrama>) {
    const enValue = enDrama[key];
    assert.equal(typeof enValue, "string");
    assert.equal(
      cjk.test(enValue),
      false,
      `en-US key "${key}" leaked CJK text: ${enValue}`,
    );
    if (key !== "drama.style.preset.custom.prompt") {
      assert.ok(enValue.length > 0, `en-US key "${key}" must not be empty`);
      assert.ok(
        zhDrama[key].length > 0,
        `zh-CN key "${key}" must not be empty`,
      );
    }
  }
});

test("progressive references honor each clip's own image budget and replace draft hints", () => {
  const storyboard = {
    assets: [
      {
        key: "group",
        kind: "character" as const,
        name: "船员们",
        description: "",
        isEnsemble: true,
      },
      { key: "pier", kind: "scene" as const, name: "Pier", description: "" },
      ...["prop_1", "prop_10", "spare", "offscreen"].map((key) => ({
        key,
        kind: "prop" as const,
        name: key,
        description: "",
        isPlotCritical: true,
      })),
    ],
    scenes: [],
  };
  const missingAnchors = [{ assetKey: "spare" }, { assetKey: "prop_1" }];
  const draft = partitionStoryboardAssets(storyboard, { missingAnchors });
  assert.ok(draft.coreKeySet.has("prop_1"));
  assert.ok(!draft.coreKeySet.has("prop_10"));
  const preview = partitionStoryboardAssets(storyboard, {
    missingAnchors,
    clipPlans: [
      { attachedReferenceKeys: ["group", "pier", "prop_1"] },
      { attachedReferenceKeys: ["group", "pier", "prop_10"] },
    ],
  });
  assert.deepEqual(
    [...preview.coreKeySet],
    ["group", "pier", "prop_1", "prop_10"],
  );
  assert.deepEqual(
    preview.secondaryAssets.map((a) => a.key),
    ["spare", "offscreen"],
  );
  assert.equal(
    partitionStoryboardAssets(storyboard, { clipPlans: [] }).coreKeySet.size,
    0,
  );
});

test("partitionStoryboardAssets uses structural ensemble grammar without hardcoded occupation blacklists", () => {
  const partitioned = partitionStoryboardAssets({
    assets: [
      {
        key: "char_guard_lead",
        kind: "character",
        name: "保安",
        description: "夜班主角",
      },
      {
        key: "char_crowd",
        kind: "character",
        name: "保安群像",
        description: "背景群演",
      },
      {
        key: "scene_lobby",
        kind: "scene",
        name: "大厦大堂",
        description: "夜间大堂",
      },
      {
        key: "prop_cup",
        kind: "prop",
        name: "水杯",
        description: "指纹线索水杯",
        isPlotCritical: true,
      },
    ],
    scenes: [
      {
        title: "场1",
        shots: [
          {
            number: "1-1-01",
            durationMs: 3000,
            text: "保安拿起水杯检查。",
            sources: [{ assetId: "src_1", locator: "L1" }],
            characterKeys: ["char_guard_lead"],
            sceneKey: "scene_lobby",
            propKeys: ["prop_cup"],
            speakerKey: "char_guard_lead",
            dialogue: "杯口有指纹。",
          },
        ],
      },
    ],
  });

  assert.deepEqual(
    partitioned.coreAnchors.map((a) => a.key),
    ["char_guard_lead", "scene_lobby"],
  );
  assert.deepEqual(
    partitioned.secondaryAssets.map((a) => a.key),
    ["char_crowd", "prop_cup"],
  );

  const withActiveEnsemble = partitionStoryboardAssets({
    assets: [
      {
        key: "char_lead",
        kind: "character",
        name: "陆寒",
        description: "男主",
      },
      {
        key: "char_guards_active",
        kind: "character",
        name: "黑衣队员们",
        description: "蓝色工作服",
        isEnsemble: true,
      },
      {
        key: "char_idle_crowd",
        kind: "character",
        name: "围观群众",
        description: "未出镜群像",
      },
      {
        key: "scene_hall",
        kind: "scene",
        name: "展览中心",
        description: "挑高木梁大厅",
      },
    ],
    scenes: [
      {
        title: "场 1-1 展览中心",
        shots: [
          {
            number: "1-1-01",
            durationMs: 3000,
            text: "黑衣队员们在厅内搬运展架。",
            sources: [{ assetId: "src_1", locator: "L1" }],
            characterKeys: ["char_guards_active", "char_lead"],
            subjectRefs: [{ assetKey: "@char_guards_active" }],
            sceneKey: "scene_hall",
          },
        ],
      },
    ],
  });
  assert.deepEqual(withActiveEnsemble.coreAnchors.map((a) => a.key).sort(), [
    "char_guards_active",
    "char_lead",
    "scene_hall",
  ]);
  assert.deepEqual(
    withActiveEnsemble.secondaryAssets.map((a) => a.key),
    ["char_idle_crowd"],
  );
});

import assert from "node:assert/strict";
import test from "node:test";
import type { Translate } from "../../../apps/web/src/i18n/I18nProvider.tsx";
import {
  translate,
  translateDescriptor,
} from "../../../apps/web/src/i18n/messages.ts";
import type {
  Locale,
  MessageDescriptor,
  MessageKey,
  MessageParams,
} from "../../../apps/web/src/i18n/types.ts";
import {
  applyTrimProposalToStoryboard,
  boundPropKeys,
  CHINESE_CHARS_PER_SECOND,
  computeShotTightenFloorMs,
  computeSpokenDialogueFloorSec,
  computeTightenableSlackSec,
  countConflictingShots,
  createDefaultDramaStyle,
  DEFAULT_DRAMA_ASPECT_RATIO,
  DEFAULT_DRAMA_STYLE_PRESET,
  DEFAULT_TARGET_EPISODE_DURATION_SEC,
  DRAMA_ASPECT_RATIOS,
  DRAMA_STYLE_PRESETS,
  DRAMA_TARGET_DURATION_OPTIONS,
  editDramaShots,
  ENGLISH_WORDS_PER_SECOND,
  estimateDialogueDurationMs,
  estimateDialogueSeconds,
  extendConflictingShots,
  extendShotToSuggestedDuration,
  inferDramaTitleFromScript,
  isShotDurationConflict,
  parseEntityToken,
  presetPromptFor,
  recommendedShotDurationMs,
  renumberDramaShot,
  resolveCleanDramaBatchTitle,
  stripAtRef,
  tightenAllStoryboardSlack,
  totalStoryboardDurationMs,
  totalStoryboardShots,
} from "../../../apps/web/src/features/drama/dramaPresets.ts";
import type { DramaStoryboard } from "../../../apps/web/src/features/drama/dramaTypes.ts";

function makeTranslator(locale: Locale): Translate {
  return ((input: MessageKey | MessageDescriptor, params?: MessageParams) =>
    typeof input === "string"
      ? translate(locale, input, params)
      : translateDescriptor(locale, input)) as Translate;
}

test("DRAMA_STYLE_PRESETS provides all 6 required short drama style presets in zh-CN and en-US", () => {
  assert.deepEqual(
    DRAMA_STYLE_PRESETS.map((preset) => preset.id),
    [
      "urban-realistic",
      "ancient-film",
      "anime-2d",
      "period-nostalgic",
      "suspense-noir",
      "custom",
    ],
  );

  const tZh = makeTranslator("zh-CN");
  const tEn = makeTranslator("en-US");

  for (const preset of DRAMA_STYLE_PRESETS) {
    assert.ok(tZh(preset.nameKey).length > 0);
    assert.ok(tEn(preset.nameKey).length > 0);
    assert.ok(tZh(preset.descriptionKey).length > 0);
    assert.ok(tEn(preset.descriptionKey).length > 0);
    if (preset.id === "custom") {
      assert.equal(presetPromptFor(preset.id, tZh), "");
      assert.equal(presetPromptFor(preset.id, tEn), "");
    } else {
      assert.ok(presetPromptFor(preset.id, tZh).length > 10);
      assert.ok(presetPromptFor(preset.id, tEn).length > 10);
    }
  }
});

test("DRAMA_ASPECT_RATIOS defaults to 9:16 with neutral stylePreset='none' and 90s targetEpisodeDurationSec", () => {
  assert.equal(DEFAULT_DRAMA_ASPECT_RATIO, "9:16");
  assert.equal(DEFAULT_DRAMA_STYLE_PRESET, "none");
  assert.equal(DEFAULT_TARGET_EPISODE_DURATION_SEC, 90);
  assert.deepEqual(
    [...DRAMA_TARGET_DURATION_OPTIONS],
    [60, 90, 120, 180, 240, 0],
  );
  assert.deepEqual(
    DRAMA_ASPECT_RATIOS.map((option) => option.value),
    ["9:16", "16:9", "1:1", "3:4", "4:3"],
  );
  assert.equal(DRAMA_ASPECT_RATIOS[0]?.isDefault, true);

  const tZh = makeTranslator("zh-CN");
  const defaultStyle = createDefaultDramaStyle(tZh);
  assert.equal(defaultStyle.aspectRatio, "9:16");
  assert.equal(defaultStyle.stylePreset, "none");
  assert.equal(defaultStyle.stylePrompt, "");
  assert.equal(defaultStyle.targetEpisodeDurationSec, 90);
  assert.equal(presetPromptFor("none", tZh), "");
});

test("dialogue reading duration follows 3.5 Chinese chars/s and 2.5 English words/s", () => {
  assert.equal(CHINESE_CHARS_PER_SECOND, 3.5);
  assert.equal(ENGLISH_WORDS_PER_SECOND, 2.5);

  assert.equal(estimateDialogueSeconds(""), 0);
  assert.equal(estimateDialogueSeconds("   "), 0);
  assert.equal(estimateDialogueDurationMs(null), 0);

  const zh14 = "一二三四五六七八九十甲乙丙丁";
  assert.equal(estimateDialogueSeconds(zh14), 4);
  assert.equal(estimateDialogueDurationMs(zh14), 4000);

  const zh21 = "一二三四五六七，八九十甲乙丙丁！戊己庚辛壬癸子。";
  assert.equal(estimateDialogueSeconds(zh21), 6);
  assert.equal(estimateDialogueDurationMs(zh21), 6000);

  const en10 = "We will never leave anyone behind on this rainy platform.";
  assert.equal(estimateDialogueSeconds(en10), 4);
  assert.equal(estimateDialogueDurationMs(en10), 4000);

  const mixed = "快看那边站台的 train leaves at midnight tonight!";
  assert.equal(estimateDialogueSeconds(mixed), 4);
  assert.equal(estimateDialogueDurationMs(mixed), 4000);
});

test("shot conflict detection and batch one-click extend update only overflowing shots", () => {
  const storyboard: DramaStoryboard = {
    title: "Pacing Check",
    overview: "",
    scenes: [
      {
        title: "Scene 1",
        shots: [
          {
            number: "1-1",
            durationMs: 4000,
            text: "Short line",
            sources: [],
            dialogue: "那你呢？",
          },
          {
            number: "1-2",
            durationMs: 4000,
            text: "Long line",
            sources: [],
            dialogue: "三年前那趟车我没能上车，今天这班末班车如果连你也错过了吧",
          },
          {
            number: "1-3",
            durationMs: 3000,
            text: "Long English line",
            sources: [],
            dialogue:
              "You searched for me for three whole years just for this?",
          },
        ],
      },
    ],
  };

  assert.equal(isShotDurationConflict(storyboard.scenes[0]!.shots[0]!), false);
  assert.equal(isShotDurationConflict(storyboard.scenes[0]!.shots[1]!), true);
  assert.equal(isShotDurationConflict(storyboard.scenes[0]!.shots[2]!), true);
  assert.equal(countConflictingShots(storyboard), 2);
  assert.equal(
    recommendedShotDurationMs(storyboard.scenes[0]!.shots[2]!),
    4500,
  );

  const singleFixed = extendShotToSuggestedDuration(
    storyboard.scenes[0]!.shots[2]!,
  );
  assert.equal(singleFixed.durationMs, 4500);
  assert.equal(isShotDurationConflict(singleFixed), false);

  const { storyboard: extended, updatedCount } =
    extendConflictingShots(storyboard);
  assert.equal(updatedCount, 2);
  assert.equal(countConflictingShots(extended), 0);
  assert.equal(extended.scenes[0]!.shots[0]!.durationMs, 4000);
  assert.equal(extended.scenes[0]!.shots[1]!.durationMs, 8000);
  assert.equal(extended.scenes[0]!.shots[2]!.durationMs, 4500);
  assert.equal(totalStoryboardShots(extended), 3);
  assert.equal(totalStoryboardDurationMs(extended), 16500);
});

test("trimming and renumbering local shot numbers affect only the requested segment", () => {
  const ids = ["01", "02", "03"];
  const board: DramaStoryboard = {
    title: "Trip", overview: "",
    scenes: ["A", "B"].map((id) => ({
      sceneId: id, title: id,
      shots: ids.map((number) => ({
        shotKey: id + number, number, segmentId: id, durationMs: 7000, text: id, sources: [],
      })),
    })),
    l3Segments: ["A", "B"].map((id) => ({
      id, sceneId: id, sceneTitle: id, function: "conflict", event: id,
      emotionCurve: "", budgetSec: 21, shotIds: ids,
    })),
  };
  for (const action of ["delete", "tighten", "merge"] as const) {
    const proposal = {
      id: action, action, shotNumbers: action === "merge" ? ["02", "03"] : ["03"],
      savedSec: 2, reason: "", narrativeImpact: "",
    };
    assert.equal(applyTrimProposalToStoryboard(board, proposal), board);
    const result = applyTrimProposalToStoryboard(board, { ...proposal, segmentId: "A" });
    assert.deepEqual(result.scenes[1], board.scenes[1]);
    assert.deepEqual(result.l3Segments?.[1]?.shotIds, ids);
    assert.deepEqual(result.l3Segments?.[0]?.shotIds, action === "tighten" ? ids : ["01", "02"]);
    assert.equal(result.scenes[0]?.shots.at(-1)?.durationMs, { delete: 7000, tighten: 5000, merge: 12000 }[action]);
  }
  const source = { assetId: "source", locator: "L4" };
  board.expectedBeatSources = [source];
  board.scenes[0]!.shots[2]!.sources = [source];
  board.scenes[0]!.shots[1]!.segmentId = "single";
  for (const [segmentId, id] of [["single", "02"], ["A", "03"]] as const) {
    assert.equal(applyTrimProposalToStoryboard(board, {
      action: "delete", id, segmentId, shotNumbers: [id], savedSec: 7, reason: "", narrativeImpact: "",
    }), board);
  }
  const renamed = renumberDramaShot(board, 0, 2, "04");
  assert.deepEqual(renamed.l3Segments?.map((seg) => seg.shotIds), [["01", "02", "04"], ids]);
  assert.deepEqual(renamed.scenes[1], board.scenes[1]);
});

test("applyTrimProposalToStoryboard executes explicit merge, tighten, and delete proposals without dropping spoken dialogue", () => {
  const overBudgetSb: DramaStoryboard = {
    title: "Over-Budget Episode",
    overview: "",
    l3Segments: [
      {
        id: "1-1-seg1",
        sceneId: "1-1",
        sceneTitle: "Scene 1",
        function: "conflict",
        event: "Two characters confront each other",
        emotionCurve: "tense -> sharp",
        budgetSec: 12,
        shotIds: ["1-1-01", "1-1-02", "1-1-03", "1-1-04"],
      },
    ],
    scenes: [
      {
        sceneId: "1-1",
        title: "Scene 1",
        shots: [
          {
            number: "1-1-01",
            durationMs: 5000,
            text: "Reaction A",
            firstFrame: "A stares across the desk",
            actionAndLanding: "A taps finger",
            sources: [],
            dialogue: null,
          },
          {
            number: "1-1-02",
            durationMs: 4500,
            text: "Reaction B",
            firstFrame: "A narrows eyes",
            actionAndLanding: "A leans forward",
            sources: [],
            dialogue: "快把钥匙交出来。",
          },
          {
            number: "1-1-03",
            durationMs: 9000,
            text: "Long hold",
            firstFrame: "B holds envelope",
            actionAndLanding: "B hesitates",
            sources: [],
            dialogue: "不可能。",
          },
          {
            number: "1-1-04",
            durationMs: 4000,
            text: "Pure empty cutaway",
            firstFrame: "Rain on window",
            actionAndLanding: "Raindrops slide down glass",
            sources: [],
            dialogue: null,
          },
        ],
      },
    ],
  };

  const afterMerge = applyTrimProposalToStoryboard(overBudgetSb, {
    id: "trim_merge_1",
    action: "merge",
    shotNumbers: ["1-1-01", "1-1-02"],
    segmentId: "1-1-seg1",
    currentSec: 9.5,
    proposedSec: 5.0,
    savedSec: 4.5,
    reason: "Merge adjacent reaction shots",
    narrativeImpact: "Preserves dialogue",
  });
  assert.equal(totalStoryboardShots(afterMerge), 3);
  assert.equal(afterMerge.scenes[0]!.shots[0]!.dialogue, "快把钥匙交出来。");
  assert.equal(afterMerge.scenes[0]!.shots[0]!.durationMs, 5000);
  assert.deepEqual(afterMerge.l3Segments?.[0]?.shotIds, [
    "1-1-01",
    "1-1-03",
    "1-1-04",
  ]);

  const afterTighten = applyTrimProposalToStoryboard(afterMerge, {
    id: "trim_tighten_3",
    action: "tighten",
    shotNumbers: ["1-1-03"],
    segmentId: "1-1-seg1",
    currentSec: 9.0,
    proposedSec: 4.5,
    savedSec: 4.5,
    reason: "Tighten slack hold",
    narrativeImpact: "Preserves line",
  });
  assert.equal(afterTighten.scenes[0]!.shots[1]!.durationMs, 4500);
  assert.equal(afterTighten.scenes[0]!.shots[1]!.dialogue, "不可能。");

  const afterDelete = applyTrimProposalToStoryboard(afterTighten, {
    id: "trim_del_4",
    action: "delete",
    shotNumbers: ["1-1-04"],
    segmentId: "1-1-seg1",
    currentSec: 4.0,
    proposedSec: 0,
    savedSec: 4.0,
    reason: "Remove redundant atmospheric cutaway",
    narrativeImpact: "Core confrontation intact",
  });
  assert.equal(totalStoryboardShots(afterDelete), 2);
  assert.equal(totalStoryboardDurationMs(afterDelete), 9500);

  const backendShapedSb: DramaStoryboard = {
    title: "Backend Proposal Parity",
    overview: "",
    scenes: [
      {
        sceneId: "2-1",
        title: "Scene 2",
        shots: [
          {
            number: "2-1-07",
            durationMs: 8000,
            text: "Short spoken beat",
            sources: [],
            dialogue: "快走吧。",
          },
          {
            number: "2-1-08",
            durationMs: 8500,
            text: "Medium spoken beat",
            sources: [],
            dialogue: "这份合同今晚必须签字生效。",
          },
        ],
      },
    ],
  };
  assert.equal(
    computeShotTightenFloorMs(backendShapedSb.scenes[0]!.shots[0]!),
    3500,
  );
  assert.equal(
    computeShotTightenFloorMs(backendShapedSb.scenes[0]!.shots[1]!),
    4000,
  );
  assert.equal(computeSpokenDialogueFloorSec(backendShapedSb), 4.3);
  assert.deepEqual(computeTightenableSlackSec(backendShapedSb), {
    totalSavedSec: 9,
    tightenableShotCount: 2,
  });

  const singleBackendAdopt = applyTrimProposalToStoryboard(backendShapedSb, {
    id: "trim-tighten-2-1-07",
    action: "tighten",
    shotNumbers: ["2-1-07"],
    savedSec: 4.5,
    targetDurationMs: 3500,
    reason: "Tighten hold",
    narrativeImpact: "Preserves line",
  });
  assert.equal(singleBackendAdopt.scenes[0]!.shots[0]!.durationMs, 3500);
  assert.equal(
    isShotDurationConflict(singleBackendAdopt.scenes[0]!.shots[0]!),
    false,
  );

  const tightenedAll = tightenAllStoryboardSlack(backendShapedSb);
  assert.equal(tightenedAll.updatedCount, 2);
  assert.equal(tightenedAll.savedSec, 9);
  assert.equal(totalStoryboardDurationMs(tightenedAll.storyboard), 7500);
  assert.equal(countConflictingShots(tightenedAll.storyboard), 0);
  assert.equal(
    computeTightenableSlackSec(tightenedAll.storyboard).totalSavedSec,
    0,
  );
});

test("editing a shot drops stale prose and only its own clip directions", () => {
  const opening = {
    number: "1-1-01",
    durationMs: 3000,
    text: "frame",
    sources: [],
    beatGroupId: "A",
    shotProse: "Opening",
    clipAudioDirection: "Old audio",
    clipSceneBlocking: "Old blocking",
  };
  const shots = [
    opening,
    {
      number: "1-1-02",
      durationMs: 3000,
      text: "body",
      sources: [],
      beatGroupId: "A",
      shotProse: "Old motion",
    },
    { ...opening, number: "1-1-03", beatGroupId: "B" },
  ];
  for (const patch of [
    { firstFrame: "New frame" },
    { actionAndLanding: "New motion" },
    { dialogue: "Go" },
    { soundAndEdit: "New sound" },
    { speakerKey: "char_02" },
  ]) {
    const updated = editDramaShots(shots, 1, patch);
    assert.equal(updated[0]?.clipSceneBlocking, undefined);
    assert.equal(updated[0]?.clipAudioDirection, undefined);
    assert.equal(updated[0]?.shotProse, "Opening");
    assert.equal(updated[1]?.shotProse, undefined);
    assert.equal(updated[2], shots[2]);
  }
  assert.equal(editDramaShots(shots, 1, { durationMs: 2000 })[0], opening);
  assert.equal(
    editDramaShots(shots, 1, null)[0]?.clipAudioDirection,
    undefined,
  );
});

test("visual and action edits invalidate stale directing facts without dropping unrelated prop changes", () => {
  const shot = {
    number: "1", durationMs: 2000, text: "A", sources: [],
    beatKind: "action" as const,
    dominantSubjectKey: "char_01",
    propTransitions: [{ assetKey: "@prop_01", location: "removed" as const }],
  };
  const action = editDramaShots([shot], 0, { actionAndLanding: "Sits down" })[0]!;
  assert.equal(action.beatKind, shot.beatKind);
  assert.equal(action.dominantSubjectKey, shot.dominantSubjectKey);
  assert.equal(action.propTransitions, shot.propTransitions);
  const visual = editDramaShots([shot], 0, { firstFrame: "Sky" })[0]!;
  assert.equal(visual.dominantSubjectKey, shot.dominantSubjectKey);
  assert.equal(visual.propTransitions, shot.propTransitions);
  const sound = editDramaShots([shot], 0, { soundCue: "Rustle" })[0]!;
  assert.equal(sound.beatKind, shot.beatKind);
  assert.equal(sound.dominantSubjectKey, shot.dominantSubjectKey);
  assert.equal(sound.propTransitions, shot.propTransitions);
  const spoken = editDramaShots([{ ...shot, beatKind: "reaction" }], 0, { dialogue: "A" })[0]!;
  assert.equal(spoken.beatKind, undefined);
  const held = { assetKey: "@prop_010", holderRef: "@char_01", location: "held" as const };
  const withRefs = {
    ...shot,
    propKeys: ["prop_01", "prop_010"],
    characterKeys: ["char_01"],
    propTransitions: [...shot.propTransitions, held],
  };
  const noHolder = editDramaShots([withRefs], 0, { characterKeys: [] })[0]!;
  assert.equal(noHolder.dominantSubjectKey, undefined);
  assert.deepEqual(noHolder.propTransitions, shot.propTransitions);
  assert.deepEqual(
    editDramaShots([withRefs], 0, { propKeys: ["prop_010"] })[0]!.propTransitions,
    [held],
  );
});

test("unlinking a subject or prop clears only that asset's state and revision bindings", () => {
  const shot = {
    number: "1-1-01",
    durationMs: 2000,
    text: "Transfer",
    sources: [],
    characterKeys: ["char_01", "char_010"],
    propKeys: ["prop_01", "prop_010"],
    subjectRefs: [{ assetKey: "@char_01", stateKey: "ready" }],
    counterpartRefs: ["@char_010"],
    propStateRefs: [
      { assetKey: "@prop_01", stateKey: "new" },
      { assetKey: "@prop_010", stateKey: "worn" },
    ],
    propTransitions: [
      { assetKey: "@prop_01", location: "placed" as const, detail: "near side" },
      {
        assetKey: "@prop_010",
        location: "held" as const,
        holderRef: "@char_010",
        detail: "right hand",
      },
    ],
    pinnedAssetRevisions: { char_01: 1, char_010: 2, prop_01: 3, prop_010: 4 },
  };
  const edited = editDramaShots([shot], 0, {
    propKeys: ["prop_010"],
    characterKeys: ["char_010"],
  })[0]!;
  assert.deepEqual(edited.propStateRefs, [shot.propStateRefs[1]]);
  assert.deepEqual(edited.propTransitions, [shot.propTransitions[1]]);
  assert.deepEqual(edited.subjectRefs, []);
  assert.deepEqual(edited.counterpartRefs, ["@char_010"]);
  assert.deepEqual(edited.pinnedAssetRevisions, { char_010: 2, prop_010: 4 });
  const noHolder = editDramaShots([edited], 0, { characterKeys: [] })[0]!;
  assert.deepEqual(noHolder.counterpartRefs, []);
  assert.deepEqual(noHolder.propTransitions, []);
  assert.deepEqual(noHolder.pinnedAssetRevisions, { prop_010: 4 });
  assert.equal(shot.propTransitions.length, 2);
  assert.equal(shot.pinnedAssetRevisions.char_01, 1);

  const staged = {
    ...shot,
    sceneKey: "scene_01",
    environmentRef: { assetKey: "@scene_01", stateKey: "night" },
    pinnedAssetRevisions: { ...shot.pinnedAssetRevisions, scene_01: 2 },
  };
  const moved = editDramaShots([staged], 0, { sceneKey: "scene_02" })[0]!;
  assert.equal(moved.environmentRef, undefined);
  assert.deepEqual(moved.pinnedAssetRevisions, shot.pinnedAssetRevisions);
  assert.deepEqual(moved.propTransitions, shot.propTransitions);
});

test("unfrozen shot renumbering preserves scene selectors and updates only exact shot IDs", () => {
  const board: DramaStoryboard = {
    title: "Test",
    overview: "Test",
    assets: [
      {
        key: "scene_01",
        name: "Scene",
        description: "",
        kind: "scene",
        timeStates: { "1-2": "Scene", "1-1-02+": "After", "1-1-020": "Other" },
        stateEffectiveShots: { after: "1-1-02", later: "1-2" },
      },
    ],
    scenes: [
      {
        title: "Scene",
        shots: [
          {
            number: "1-1-02",
            durationMs: 2000,
            text: "Test",
            sources: [],
            environmentRef: { assetKey: "@scene_01", stateKey: "1-1-02+" },
          },
        ],
      },
    ],
  };
  const updated = renumberDramaShot(board, 0, 0, "1-1-03");
  const scene = updated.assets![0]!;
  assert.deepEqual(scene.timeStates, {
    "1-2": "Scene",
    "1-1-03+": "After",
    "1-1-020": "Other",
  });
  assert.deepEqual(scene.stateEffectiveShots, {
    after: "1-1-03",
    later: "1-2",
  });
  assert.equal(
    updated.scenes[0]!.shots[0]!.environmentRef?.stateKey,
    "1-1-03+",
  );

  const collidingStateBoard: DramaStoryboard = {
    ...board,
    assets: [
      {
        ...board.assets![0]!,
        timeStates: {
          "1-1-02": "Dusk",
          "1-1-03": "Midnight",
        },
      },
    ],
  };
  const rejectedCollision = renumberDramaShot(
    collidingStateBoard,
    0,
    0,
    "1-1-03",
  );
  assert.equal(rejectedCollision, collidingStateBoard);
  assert.deepEqual(rejectedCollision.assets![0]!.timeStates, {
    "1-1-02": "Dusk",
    "1-1-03": "Midnight",
  });

  const crossSegmentBoard: DramaStoryboard = {
    title: "Cross Segment",
    overview: "Cross Segment",
    assets: [
      {
        key: "scene_01",
        name: "Scene",
        description: "",
        kind: "scene",
        timeStates: { "1-1-02+": "After" },
      },
    ],
    l3Segments: [
      {
        id: "1-1-seg1",
        sceneId: "1-1",
        sceneTitle: "S1",
        function: "setup",
        event: "A",
        emotionCurve: "",
        budgetSec: 4,
        shotIds: ["1-1-02"],
      },
      {
        id: "1-2-seg1",
        sceneId: "1-2",
        sceneTitle: "S2",
        function: "conflict",
        event: "B",
        emotionCurve: "",
        budgetSec: 4,
        shotIds: ["1-2-01"],
      },
    ],
    scenes: [
      {
        sceneId: "1-1",
        title: "S1",
        shots: [
          {
            number: "1-1-02",
            segmentId: "1-1-seg1",
            durationMs: 2000,
            text: "A",
            sources: [],
          },
        ],
      },
      {
        sceneId: "1-2",
        title: "S2",
        shots: [
          {
            number: "1-2-01",
            segmentId: "1-2-seg1",
            durationMs: 2000,
            text: "B",
            sources: [],
          },
        ],
      },
    ],
  };
  assert.equal(
    renumberDramaShot(crossSegmentBoard, 0, 0, "1-2-01"),
    crossSegmentBoard,
  );
  assert.equal(
    renumberDramaShot(crossSegmentBoard, 0, 0, "02"),
    crossSegmentBoard,
  );
});

test("parseEntityToken, boundPropKeys and editDramaShots normalize hyphenated and versioned asset references", () => {
  const known = ["char_01", "prop_01", "prop_06", "prop_red-cup"];
  assert.deepEqual(parseEntityToken("@char_01:costume", known), {
    key: "char_01",
    stateKey: "costume",
    revision: null,
  });
  assert.deepEqual(parseEntityToken("@prop_06:used-常态", known), {
    key: "prop_06",
    stateKey: "used",
    revision: null,
  });
  assert.deepEqual(parseEntityToken("@char_01@v2-换装态", known), {
    key: "char_01",
    stateKey: "换装态",
    revision: 2,
  });
  assert.deepEqual(parseEntityToken("@prop_01-used", known), {
    key: "prop_01",
    stateKey: "used",
    revision: null,
  });
  assert.deepEqual(parseEntityToken("@prop_red-cup@v3-used", known), {
    key: "prop_red-cup",
    stateKey: "used",
    revision: 3,
  });
  assert.deepEqual(parseEntityToken("prop_08_prop_06_used", known), {
    key: "prop_06",
    stateKey: "used",
    revision: null,
  });
  const compoundKnown = ["prop_01_prop_02_used", "prop_02"];
  assert.deepEqual(parseEntityToken("@prop_01_prop_02_used", compoundKnown), {
    key: "prop_01_prop_02_used",
    stateKey: null,
    revision: null,
  });
  assert.deepEqual(
    parseEntityToken("@prop_01_prop_02_used@v2:cracked", compoundKnown),
    {
      key: "prop_01_prop_02_used",
      stateKey: "cracked",
      revision: 2,
    },
  );
  assert.deepEqual(
    parseEntityToken("@prop_01_prop_02_used-cracked", compoundKnown),
    {
      key: "prop_01_prop_02_used",
      stateKey: "cracked",
      revision: null,
    },
  );
  assert.equal(stripAtRef("@prop_red-cup-used", known), "prop_red-cup");

  const shot = {
    number: "1-1-01",
    durationMs: 2500,
    text: "Cup and coat",
    sources: [{ assetId: "src_1", locator: "L1", excerpt: "Cup on table" }],
    characterKeys: ["@char_01-换装态"],
    propKeys: ["prop_01", "prop_red-cup"],
    dominantSubjectKey: "@prop_red-cup-used",
    subjectRefs: [{ assetKey: "@char_01-换装态", stateKey: "换装态" }],
    propStateRefs: [
      { assetKey: "@prop_01-used", stateKey: "used" },
      { assetKey: "@prop_red-cup-used", stateKey: "used" },
    ],
    propTransitions: [
      { assetKey: "@prop_01-used", location: "placed" as const },
      {
        assetKey: "@prop_red-cup-used",
        location: "held" as const,
        holderRef: "@char_01-换装态",
      },
    ],
    pinnedAssetRevisions: {
      "@char_01@v2-换装态": 2,
      "@prop_01@v2-used": 2,
      "@prop_red-cup@v3-used": 3,
    },
  };
  assert.deepEqual(boundPropKeys(shot), ["prop_01", "prop_red-cup"]);

  const afterPropDetach = editDramaShots(
    [shot],
    0,
    { propKeys: ["prop_01"] },
    known,
  )[0]!;
  assert.deepEqual(afterPropDetach.propKeys, ["prop_01"]);
  assert.deepEqual(afterPropDetach.excludedPropKeys, ["prop_red-cup"]);
  assert.equal(afterPropDetach.dominantSubjectKey, undefined);
  assert.deepEqual(afterPropDetach.propStateRefs, [
    { assetKey: "@prop_01-used", stateKey: "used" },
  ]);
  assert.deepEqual(afterPropDetach.propTransitions, [
    { assetKey: "@prop_01-used", location: "placed" },
  ]);
  assert.deepEqual(afterPropDetach.pinnedAssetRevisions, {
    "@char_01@v2-换装态": 2,
    "@prop_01@v2-used": 2,
  });

  const afterCharDetach = editDramaShots(
    [afterPropDetach],
    0,
    { characterKeys: [] },
    known,
  )[0]!;
  assert.deepEqual(afterCharDetach.subjectRefs, []);
  assert.deepEqual(afterCharDetach.pinnedAssetRevisions, {
    "@prop_01@v2-used": 2,
  });

  const literalKnown = ["prop_01", "prop_01-used"];
  const literalShot = {
    number: "1-1-02",
    durationMs: 2500,
    text: "Two distinct cups",
    sources: [{ assetId: "src_1", locator: "L2", excerpt: "Two cups" }],
    propKeys: ["prop_01", "prop_01-used"],
    dominantSubjectKey: "@prop_01",
    propStateRefs: [
      { assetKey: "@prop_01", stateKey: "clean" },
      { assetKey: "@prop_01-used", stateKey: "worn" },
    ],
    propTransitions: [
      { assetKey: "@prop_01", location: "placed" as const },
      { assetKey: "@prop_01-used", location: "removed" as const },
    ],
    pinnedAssetRevisions: {
      "@prop_01@v2": 2,
      "@prop_01-used@v3": 3,
    },
  };
  const detachedUsedOnly = editDramaShots(
    [literalShot],
    0,
    { propKeys: ["prop_01"] },
    literalKnown,
  )[0]!;
  assert.deepEqual(detachedUsedOnly.propKeys, ["prop_01"]);
  assert.deepEqual(detachedUsedOnly.excludedPropKeys, ["prop_01-used"]);
  assert.equal(detachedUsedOnly.dominantSubjectKey, "@prop_01");
  assert.deepEqual(detachedUsedOnly.propStateRefs, [
    { assetKey: "@prop_01", stateKey: "clean" },
  ]);
  assert.deepEqual(detachedUsedOnly.propTransitions, [
    { assetKey: "@prop_01", location: "placed" },
  ]);
  assert.deepEqual(detachedUsedOnly.pinnedAssetRevisions, {
    "@prop_01@v2": 2,
  });
  assert.deepEqual(boundPropKeys(detachedUsedOnly, literalKnown), ["prop_01"]);
});

test("trim merges reject different speakers, stale model limits and unreadable lines", () => {
  const first = {
    number: "1-1-01",
    durationMs: 4500,
    text: "First",
    sources: [],
    dialogueSpec: { speakerRef: "@char_01", line: "Go." },
    shotProse: "Stale prose",
    clipAudioDirection: "Stale directions",
    propTransitions: [{ assetKey: "@prop_01", location: "removed" as const }],
  };
  const second = {
    ...first,
    number: "1-1-02",
    dialogueSpec: { speakerRef: "@char_010", line: "Wait." },
    speakerKey: "char_010",
    propTransitions: [{ assetKey: "@prop_02", location: "ground" as const }],
  };
  const board: DramaStoryboard = {
    title: "Test",
    overview: "Test",
    style: { ...createDefaultDramaStyle(), maxClipDurationMs: 5000 },
    scenes: [{ title: "Scene", shots: [first, second] }],
  };
  const merge = {
    id: "merge",
    action: "merge" as const,
    shotNumbers: [first.number, second.number],
    savedSec: 4,
    targetDurationMs: 5000,
    reason: "Adjacent",
    narrativeImpact: "None",
  };
  assert.equal(applyTrimProposalToStoryboard(board, merge), board);
  board.style!.maxClipDurationMs = 10000;
  assert.equal(
    applyTrimProposalToStoryboard(board, { ...merge, targetDurationMs: 8000 }),
    board,
  );
  board.style!.maxClipDurationMs = 5000;
  board.scenes[0]!.shots[0] = { ...first, dialogueSpec: null };
  assert.equal(
    applyTrimProposalToStoryboard(board, { ...merge, targetDurationMs: 5500 }),
    board,
  );
  assert.equal(applyTrimProposalToStoryboard(board, merge, 4000), board);
  const merged = applyTrimProposalToStoryboard(board, merge).scenes[0]!
    .shots[0]!;
  assert.equal(merged.dialogue, "Wait.");
  assert.equal(merged.speakerKey, second.speakerKey);
  assert.equal(merged.dialogueSpec?.speakerRef, second.dialogueSpec.speakerRef);
  assert.equal(merged.shotProse, undefined);
  assert.equal(merged.clipAudioDirection, undefined);
  assert.deepEqual(merged.propTransitions, [...first.propTransitions, ...second.propTransitions]);
  assert.equal(applyTrimProposalToStoryboard(board, {
    ...merge, action: "delete", shotNumbers: [first.number],
  }), board);
  second.dialogueSpec.line =
    "That is a long wait for a change that might never come.";
  assert.equal(applyTrimProposalToStoryboard(board, merge), board);
  board.scenes[0]!.shots = [first, second].map((s) => ({
    ...s,
    beatKind: "reaction",
    dialogueSpec: null,
    propTransitions: undefined,
  }));
  assert.equal(applyTrimProposalToStoryboard(board, merge), board);
  const reactionTrim = applyTrimProposalToStoryboard(board, {
    ...merge, action: "tighten", shotNumbers: [first.number], targetDurationMs: 3500,
  });
  assert.equal(reactionTrim.scenes[0]!.shots[0]!.durationMs, 3500);
});

test("inferDramaTitleFromScript and resolveCleanDramaBatchTitle extract real drama titles and never fall back to host projectTitle", () => {
  const hostProjectTitle = "4K 超分实测示例（Pika H3 IC 4K）";
  const pastedScriptWithBookQuotes = [
    "【第1集】",
    "场 1-1 内 夜 海岛观测站",
    "△ 《海岛观测日记》正式开拍，海鸟掠过沙洲。",
    "艾琳：今晚八点前把清单送到。",
  ].join("\n");

  assert.equal(
    inferDramaTitleFromScript(pastedScriptWithBookQuotes),
    "海岛观测日记",
  );
  assert.equal(
    inferDramaTitleFromScript("# 末班列车\n【第1集】\n场 1-1 外 夜 站台"),
    "末班列车",
  );
  assert.equal(
    inferDramaTitleFromScript("剧名：雪夜归途\n第1场 外 夜"),
    "雪夜归途",
  );
  assert.equal(
    inferDramaTitleFromScript("【第1集】\n场 1-1 内 夜", "海岛观测日记.txt"),
    "海岛观测日记",
  );

  assert.equal(
    resolveCleanDramaBatchTitle({
      storyboardTitle: hostProjectTitle,
      hostProjectTitle,
      scriptText: pastedScriptWithBookQuotes,
      fallbackTitle: "未命名短剧",
    }),
    "海岛观测日记",
  );
  assert.equal(
    resolveCleanDramaBatchTitle({
      storyboardTitle: "",
      hostProjectTitle,
      scriptText: "【第1集】\n场 1-1 内 夜 大厅\n艾琳：你好。",
      fallbackTitle: "未命名短剧",
    }),
    "未命名短剧",
  );
});

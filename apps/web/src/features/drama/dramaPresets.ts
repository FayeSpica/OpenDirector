import type { Translate } from "../../i18n/I18nProvider.tsx";
import {
  nonCharacterSpeakerLabels as zhNonCharacterLabels,
  plainSceneHeading as zhPlainSceneHeading,
  zhActionOrSubtitleMarkerRe,
  zhEpisodeOnlyHeadingRe,
  zhExplicitTitleLabelRe,
  zhGenericDramaPlaceholderTitles,
  zhTrailingEpisodeSuffixRe,
} from "../../i18n/messages/zh-CN/drama.ts";
import { plainSceneHeading as enPlainSceneHeading } from "../../i18n/messages/en-US/drama.ts";
import type { MessageKey } from "../../i18n/types.ts";
import type {
  DramaAspectRatio,
  DramaAssetSpec,
  DramaClipPlan,
  DramaMissingAnchorEntry,
  DramaShot,
  DramaShotAssetStateRef,
  DramaShotSource,
  DramaStoryboard,
  DramaStoryboardTrimProposal,
  DramaStreamAssetPreview,
  DramaStyleSpec,
} from "./dramaTypes.ts";

export const DEFAULT_DRAMA_ASPECT_RATIO: DramaAspectRatio = "9:16";
export const DEFAULT_DRAMA_STYLE_PRESET = "none";
export const DEFAULT_TARGET_EPISODE_DURATION_SEC = 90;
export const DRAMA_TARGET_DURATION_OPTIONS = [60, 90, 120, 180, 240, 0] as const;

export const CHINESE_CHARS_PER_SECOND = 3.5;
export const ENGLISH_WORDS_PER_SECOND = 2.5;
export const DEFAULT_SHOT_DURATION_MS = 4000;
export const MIN_SHOT_DURATION_MS = 1000;
const MIN_REACTION_MS = 1200;
const MAX_REACTION_MS = 2000;
export const SHOT_DURATION_STEP_MS = 500;

export type DramaStylePresetId =
  | "none"
  | "urban-realistic"
  | "ancient-film"
  | "anime-2d"
  | "period-nostalgic"
  | "suspense-noir"
  | "custom";

export interface DramaStylePresetOption {
  id: DramaStylePresetId;
  nameKey: MessageKey;
  descriptionKey: MessageKey;
  promptKey: MessageKey;
  swatch: string;
}

export const DRAMA_STYLE_PRESETS: readonly DramaStylePresetOption[] = [
  {
    id: "urban-realistic",
    nameKey: "drama.style.preset.urban-realistic.name",
    descriptionKey: "drama.style.preset.urban-realistic.desc",
    promptKey: "drama.style.preset.urban-realistic.prompt",
    swatch: "linear-gradient(135deg, #2d8a8a 0%, #163a40 100%)",
  },
  {
    id: "ancient-film",
    nameKey: "drama.style.preset.ancient-film.name",
    descriptionKey: "drama.style.preset.ancient-film.desc",
    promptKey: "drama.style.preset.ancient-film.prompt",
    swatch: "linear-gradient(135deg, #b07d4f 0%, #3a2a1d 100%)",
  },
  {
    id: "anime-2d",
    nameKey: "drama.style.preset.anime-2d.name",
    descriptionKey: "drama.style.preset.anime-2d.desc",
    promptKey: "drama.style.preset.anime-2d.prompt",
    swatch: "linear-gradient(135deg, #eb6a4b 0%, #f0a843 100%)",
  },
  {
    id: "period-nostalgic",
    nameKey: "drama.style.preset.period-nostalgic.name",
    descriptionKey: "drama.style.preset.period-nostalgic.desc",
    promptKey: "drama.style.preset.period-nostalgic.prompt",
    swatch: "linear-gradient(135deg, #c9963b 0%, #4d3620 100%)",
  },
  {
    id: "suspense-noir",
    nameKey: "drama.style.preset.suspense-noir.name",
    descriptionKey: "drama.style.preset.suspense-noir.desc",
    promptKey: "drama.style.preset.suspense-noir.prompt",
    swatch: "linear-gradient(135deg, #24635f 0%, #111818 100%)",
  },
  {
    id: "custom",
    nameKey: "drama.style.preset.custom.name",
    descriptionKey: "drama.style.preset.custom.desc",
    promptKey: "drama.style.preset.custom.prompt",
    swatch: "linear-gradient(135deg, #78756e 0%, #2b2a27 100%)",
  },
] as const;

export interface DramaAspectRatioOption {
  value: DramaAspectRatio;
  labelKey: MessageKey;
  descriptionKey: MessageKey;
  frameWidth: number;
  frameHeight: number;
  isDefault?: boolean;
}

export const DRAMA_ASPECT_RATIOS: readonly DramaAspectRatioOption[] = [
  {
    value: "9:16",
    labelKey: "drama.style.ratio.9:16",
    descriptionKey: "drama.style.ratio.9:16.desc",
    frameWidth: 18,
    frameHeight: 32,
    isDefault: true,
  },
  {
    value: "16:9",
    labelKey: "drama.style.ratio.16:9",
    descriptionKey: "drama.style.ratio.16:9.desc",
    frameWidth: 32,
    frameHeight: 18,
  },
  {
    value: "1:1",
    labelKey: "drama.style.ratio.1:1",
    descriptionKey: "drama.style.ratio.1:1.desc",
    frameWidth: 24,
    frameHeight: 24,
  },
  {
    value: "3:4",
    labelKey: "drama.style.ratio.3:4",
    descriptionKey: "drama.style.ratio.3:4.desc",
    frameWidth: 21,
    frameHeight: 28,
  },
  {
    value: "4:3",
    labelKey: "drama.style.ratio.4:3",
    descriptionKey: "drama.style.ratio.4:3.desc",
    frameWidth: 28,
    frameHeight: 21,
  },
] as const;

export function presetPromptFor(presetId: string, t: Translate): string {
  if (!presetId || presetId === "none" || presetId === "custom") return "";
  const found = DRAMA_STYLE_PRESETS.find((preset) => preset.id === presetId);
  if (!found || found.id === "custom") return "";
  return t(found.promptKey);
}

export function createDefaultDramaStyle(_t?: Translate): DramaStyleSpec {
  return {
    aspectRatio: DEFAULT_DRAMA_ASPECT_RATIO,
    stylePreset: DEFAULT_DRAMA_STYLE_PRESET,
    stylePrompt: "",
    imageModelConfigId: null,
    videoModelConfigId: null,
    speechModelConfigId: null,
    targetEpisodeDurationSec: DEFAULT_TARGET_EPISODE_DURATION_SEC,
  };
}

const CJK_OR_NUMBER_PATTERN =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{N}]/gu;
const LATIN_WORD_PATTERN =
  /[\p{Script=Latin}]+(?:['\u2019][\p{Script=Latin}]+)*/gu;

export function estimateDialogueSeconds(
  dialogue: string | null | undefined,
): number {
  const text = dialogue?.trim();
  if (!text) return 0;
  const cjkChars = text.match(CJK_OR_NUMBER_PATTERN)?.length ?? 0;
  const latinWords = text.match(LATIN_WORD_PATTERN)?.length ?? 0;
  return (
    cjkChars / CHINESE_CHARS_PER_SECOND + latinWords / ENGLISH_WORDS_PER_SECOND
  );
}

export function estimateDialogueDurationMs(
  dialogue: string | null | undefined,
): number {
  const seconds = estimateDialogueSeconds(dialogue);
  return seconds > 0 ? Math.ceil(seconds * 1000) : 0;
}

export function isShotDurationConflict(
  shot: Pick<DramaShot, "durationMs" | "dialogue">,
): boolean {
  const estimatedMs = estimateDialogueDurationMs(shot.dialogue);
  return estimatedMs > 0 && estimatedMs > shot.durationMs;
}

export function recommendedShotDurationMs(
  shot: Pick<DramaShot, "durationMs" | "dialogue">,
  stepMs = SHOT_DURATION_STEP_MS,
): number {
  const estimatedMs = estimateDialogueDurationMs(shot.dialogue);
  if (estimatedMs <= 0) {
    return Math.max(MIN_SHOT_DURATION_MS, shot.durationMs);
  }
  const aligned = Math.ceil(estimatedMs / stepMs) * stepMs;
  return Math.max(MIN_SHOT_DURATION_MS, shot.durationMs, aligned);
}

export function extendShotToSuggestedDuration(shot: DramaShot): DramaShot {
  if (!isShotDurationConflict(shot)) return shot;
  return {
    ...shot,
    durationMs: recommendedShotDurationMs(shot),
  };
}

export function countConflictingShots(storyboard: DramaStoryboard): number {
  let count = 0;
  for (const scene of storyboard.scenes) {
    for (const shot of scene.shots) {
      if (isShotDurationConflict(shot)) count += 1;
    }
  }
  return count;
}

export function extendConflictingShots(storyboard: DramaStoryboard): {
  storyboard: DramaStoryboard;
  updatedCount: number;
} {
  let updatedCount = 0;
  const scenes = storyboard.scenes.map((scene) => {
    let sceneChanged = false;
    const shots = scene.shots.map((shot) => {
      if (!isShotDurationConflict(shot)) return shot;
      updatedCount += 1;
      sceneChanged = true;
      return extendShotToSuggestedDuration(shot);
    });
    return sceneChanged ? { ...scene, shots } : scene;
  });
  return {
    storyboard: updatedCount > 0 ? { ...storyboard, scenes } : storyboard,
    updatedCount,
  };
}

export function totalStoryboardShots(storyboard: DramaStoryboard): number {
  return storyboard.scenes.reduce((sum, scene) => sum + scene.shots.length, 0);
}

export function totalStoryboardDurationMs(storyboard: DramaStoryboard): number {
  return storyboard.scenes.reduce(
    (sum, scene) =>
      sum +
      scene.shots.reduce(
        (shotSum, shot) => shotSum + Math.max(0, shot.durationMs || 0),
        0,
      ),
    0,
  );
}

export function boundPropKeys(
  shot: DramaShot,
  knownKeys?: Iterable<string>,
): string[] {
  const baseKnown = [...(knownKeys ?? [])];
  const excluded = new Set(
    (shot.excludedPropKeys ?? [])
      .map((key) => stripAtRef(key, baseKnown))
      .filter(Boolean),
  );
  const propBases = (shot.propKeys ?? [])
    .map((key) => stripAtRef(key, [...baseKnown, ...excluded]))
    .filter(Boolean);
  const effectiveKnown = [...baseKnown, ...excluded, ...propBases];
  return [
    ...new Set(
      [
        ...propBases,
        ...(shot.propStateRefs ?? []).map((ref) =>
          stripAtRef(ref.assetKey, effectiveKnown),
        ),
        ...(shot.propTransitions ?? []).map((move) =>
          stripAtRef(move.assetKey, effectiveKnown),
        ),
      ].filter((key) => key && !excluded.has(key)),
    ),
  ];
}

export function omitShotDirectionAsset(
  shot: DramaShot,
  key: string,
  knownKeys?: Iterable<string>,
) {
  const baseKnown = [...(knownKeys ?? [])];
  const target = stripAtRef(key, baseKnown);
  const effectiveKnown = target ? [target, ...baseKnown] : baseKnown;
  const keep = (ref?: string | null) =>
    stripAtRef(ref, effectiveKnown) !== target;
  return {
    dominantSubjectKey: keep(shot.dominantSubjectKey)
      ? shot.dominantSubjectKey
      : undefined,
    subjectRefs: shot.subjectRefs?.filter((ref) => keep(ref.assetKey)),
    counterpartRefs: shot.counterpartRefs?.filter(keep),
    environmentRef: keep(shot.environmentRef?.assetKey)
      ? shot.environmentRef
      : undefined,
    propStateRefs: shot.propStateRefs?.filter((ref) => keep(ref.assetKey)),
    propTransitions: shot.propTransitions?.filter(
      (change) => keep(change.assetKey) && keep(change.holderRef),
    ),
    pinnedAssetRevisions:
      shot.pinnedAssetRevisions &&
      Object.fromEntries(
        Object.entries(shot.pinnedAssetRevisions).filter(([asset]) =>
          keep(asset),
        ),
      ),
  };
}

export function editDramaShots(
  shots: DramaShot[],
  index: number,
  patch: Partial<DramaShot> | null,
  knownKeys?: Iterable<string>,
): DramaShot[] {
  const baseKnown = [...(knownKeys ?? [])];
  const next = shots.slice();
  const shot = shots[index]!;
  if (patch) next[index] = { ...shot, ...patch };
  const changed =
    !patch ||
    (Object.keys(patch) as (keyof DramaShot)[]).some(
      (key) =>
        ![
          "number",
          "durationMs",
          "overlayText",
          "screenText",
          "overlayContinueFromPrev",
        ].includes(key) && patch[key] !== shot[key],
    );
  if (changed) {
    let start = index;
    while (
      start > 0 &&
      !shots[start]!.clipSceneBlocking &&
      !shots[start]!.clipAudioDirection &&
      shots[start - 1]!.beatGroupId === shot.beatGroupId
    )
      start--;
    next[start] = {
      ...next[start]!,
      clipSceneBlocking: undefined,
      clipAudioDirection: undefined,
    };
    if (!patch) {
      next.splice(index, 1);
      return next;
    }
    const edited = next[index]!;
    edited.shotProse = undefined;
    const priorScene = stripAtRef(
      shot.sceneKey ?? shot.environmentRef?.assetKey,
      baseKnown,
    );
    if (
      "sceneKey" in patch &&
      priorScene &&
      stripAtRef(patch.sceneKey, [priorScene, ...baseKnown]) !== priorScene
    ) {
      Object.assign(
        edited,
        omitShotDirectionAsset(edited, priorScene, baseKnown),
      );
    }
    if (patch.characterKeys) {
      const priorChars = (shot.characterKeys ?? [])
        .map((key) => stripAtRef(key, baseKnown))
        .filter(Boolean);
      const charKnown = [...baseKnown, ...priorChars];
      const keepChars = new Set(
        patch.characterKeys
          .map((key) => stripAtRef(key, charKnown))
          .filter(Boolean),
      );
      for (const key of priorChars) {
        if (!keepChars.has(key)) {
          Object.assign(edited, omitShotDirectionAsset(edited, key, charKnown));
        }
      }
      edited.characterKeys = [...keepChars];
    }
    if (patch.propKeys) {
      const priorBound = boundPropKeys(shot, baseKnown);
      const propKnown = [...baseKnown, ...priorBound];
      const keep = new Set(
        patch.propKeys
          .map((key) => stripAtRef(key, propKnown))
          .filter(Boolean),
      );
      const excluded = new Set(
        (edited.excludedPropKeys ?? [])
          .map((key) => stripAtRef(key, propKnown))
          .filter(Boolean),
      );
      for (const key of priorBound) {
        if (!keep.has(key)) {
          excluded.add(key);
          Object.assign(edited, omitShotDirectionAsset(edited, key, propKnown));
        }
      }
      for (const key of keep) excluded.delete(key);
      edited.propKeys = [...keep];
      edited.excludedPropKeys = excluded.size ? [...excluded] : undefined;
    }
    if (
      ("dialogue" in patch || "dialogueSpec" in patch) &&
      edited.beatKind === "reaction" &&
      spokenLine(edited)
    )
      edited.beatKind = undefined;
  }
  return next;
}

export function indexDramaShots(board: DramaStoryboard) {
  const owner = new Map<DramaShot, string>();
  const required = new Set<DramaShot>();
  const citation = (src: DramaShotSource) => JSON.stringify([src.assetId, src.locator]);
  const uncited = new Set(board.expectedBeatSources?.map(citation));
  const covered = new Set<string>();
  const shots = new Map<string, DramaShot | null>();
  const label = (number: string, segmentId?: string | null) =>
    JSON.stringify([segmentId || null, number]);
  const add = (key: string, shot: DramaShot) =>
    shots.set(key, shots.has(key) ? null : shot);
  for (const [i, scene] of board.scenes.entries()) {
    const sceneId = scene.sceneId || `${board.episodeId || "1"}-${i + 1}`;
    const segments = board.l3Segments?.filter((seg) => seg.sceneId === sceneId);
    for (const shot of scene.shots) {
      const candidates = !shot.segmentId && segments?.filter((s) => s.shotIds?.includes(shot.number));
      const id = shot.segmentId || (candidates && candidates.length === 1 ? candidates[0]?.id : null);
      if (id) {
        if (!covered.has(id)) required.add(shot);
        covered.add(id);
        owner.set(shot, id);
        add(label(shot.number, id), shot);
      } else if (board.l3Segments?.length) {
        required.add(shot);
      }
      for (const source of shot.sources) {
        if (uncited.delete(citation(source))) required.add(shot);
      }
      add(label(shot.number), shot);
      if (shot.shotKey) add(`key:${shot.shotKey}`, shot);
    }
  }
  const find = (number: string, segmentId?: string | null) => shots.get(label(number, segmentId));
  const canDelete = (shot: DramaShot) =>
    !required.has(shot) && !spokenLine(shot) && !shot.propTransitions?.length;
  return { find, owner, canDelete, byKey: (key: string) => shots.get(`key:${key}`) };
}

const CAUSAL_SHOT_ID_RE = /^\d+-\d+-\d+[a-z0-9]*$/i;

export function renumberDramaShot(
  board: DramaStoryboard,
  sceneIndex: number,
  shotIndex: number,
  number: string,
): DramaStoryboard {
  const shot = board.scenes[sceneIndex]!.shots[shotIndex]!;
  const old = shot.number;
  if (board.idsFrozen || old === number || !number) return board;
  const { find, owner } = indexDramaShots(board);
  const segmentId = owner.get(shot);
  if (find(old, segmentId) !== shot || find(number, segmentId) !== undefined)
    return board;
  if (CAUSAL_SHOT_ID_RE.test(number) && find(number) !== undefined)
    return board;
  const rename = (id: string) => (id === old ? number : id);
  const selector = (value: string) =>
    value
      .split("..")
      .map((id) => (id === `${old}+` ? `${number}+` : rename(id)))
      .join("..");
  const oldIsUniqueCausal =
    find(old) === shot && CAUSAL_SHOT_ID_RE.test(old);
  const hasSelectorRefs =
    oldIsUniqueCausal &&
    ((board.assets ?? []).some((asset) =>
      [
        asset.stateOutfits,
        asset.stateVariants,
        asset.timeStates,
        asset.stateEffectiveShots,
      ].some(
        (map) =>
          map !== undefined &&
          Object.entries(map).some(
            ([id, val]) =>
              selector(id) !== id ||
              (map === asset.stateEffectiveShots && selector(val) !== val),
          ),
      ),
    ) ||
      board.scenes.some((sc) =>
        sc.shots.some((sh) =>
          [
            ...(sh.subjectRefs ?? []),
            ...(sh.propStateRefs ?? []),
            ...(sh.environmentRef ? [sh.environmentRef] : []),
          ].some((r) => Boolean(r.stateKey && selector(r.stateKey) !== r.stateKey)),
        ),
      ));
  if (
    hasSelectorRefs &&
    (!CAUSAL_SHOT_ID_RE.test(number) || find(number) !== undefined)
  ) {
    return board;
  }
  const updateSelectors =
    oldIsUniqueCausal &&
    CAUSAL_SHOT_ID_RE.test(number) &&
    find(number) === undefined;
  if (updateSelectors) {
    for (const asset of board.assets ?? []) {
      for (const map of [
        asset.stateOutfits,
        asset.stateVariants,
        asset.timeStates,
        asset.stateEffectiveShots,
      ]) {
        if (!map) continue;
        const mappedKeys = Object.keys(map).map(selector);
        if (new Set(mappedKeys).size !== mappedKeys.length) {
          return board;
        }
      }
    }
  }
  const states = (map?: Record<string, string>, effective = false) =>
    map &&
    Object.fromEntries(
      Object.entries(map).map(([id, value]) => [
        selector(id),
        effective ? selector(value) : value,
      ]),
    );
  const ref = (r: DramaShotAssetStateRef) =>
    r.stateKey ? { ...r, stateKey: selector(r.stateKey) } : r;
  return {
    ...board,
    assets: !updateSelectors ? board.assets : board.assets?.map((asset) => ({
      ...asset,
      stateOutfits: states(asset.stateOutfits),
      stateVariants: states(asset.stateVariants),
      timeStates: states(asset.timeStates),
      stateEffectiveShots: states(asset.stateEffectiveShots, true),
    })),
    l3Segments: board.l3Segments?.map((seg) =>
      seg.id === segmentId ? { ...seg, shotIds: seg.shotIds?.map(rename) } : seg,
    ),
    scenes: board.scenes.map((scene) => ({
      ...scene,
      shots: scene.shots.map((sh) => {
        const updated = sh === shot ? { ...sh, number } : sh;
        if (!updateSelectors) return updated;
        return {
          ...updated,
          subjectRefs: sh.subjectRefs?.map(ref),
          propStateRefs: sh.propStateRefs?.map(ref),
          environmentRef: sh.environmentRef ? ref(sh.environmentRef) : sh.environmentRef,
        };
      }),
    })),
  };
}

const COLLECTIVE_ENSEMBLE_MARKERS = new Set<string>([
  "\u7fa4\u4f17",
  "\u7fa4\u6f14",
  "\u7fa4\u50cf",
  "\u4f17\u4eba",
  "\u4eba\u7fa4",
  "\u56f4\u89c2\u7fa4\u4f17",
  "crowd",
  "extras",
  "ensemble",
  "passersby",
  "bystanders",
]);

export function isMinorOrExtraCharacterName(
  name: string | null | undefined,
): boolean {
  const cleaned = (name ?? "")
    .replace(/[\uff08(\u3010[][^()\uff08\uff09\u3010[\]\u3011]*[\uff09)\u3011\]]/g, "")
    .trim();
  if (!cleaned) return true;
  if (cleaned.includes("/") || cleaned.includes("\uff0f")) return true;
  if (COLLECTIVE_ENSEMBLE_MARKERS.has(cleaned.toLowerCase())) return true;
  if (
    cleaned.length >= 2 &&
    (cleaned.endsWith("\u4eec") ||
      cleaned.endsWith("\u7fa4\u50cf") ||
      cleaned.endsWith("\u4eba\u7fa4"))
  ) {
    return true;
  }
  return false;
}

const DEFAULT_PARSED_STATE_KEYS = new Set([
  "\u5e38\u6001",
  "\u9ed8\u8ba4",
  "\u521d\u59cb",
  "\u57fa\u7840\u573a\u666f",
  "\u5b8c\u597d\u521d\u6001",
  "default",
  "normal",
  "base",
  "initial",
]);
const DEFAULT_STATE_SUFFIX_RE = /-(?:\u5e38\u6001|\u9ed8\u8ba4|default|normal)$/i;
const INTERNAL_ENTITY_BASE_RE = /^(?:char|scene|prop)_\d+$/i;
const COMPOUND_DUP_ENTITY_KEY_RE =
  /^(?:char|scene|prop)_\d+_((?:char|scene|prop)_\d+)(?:_([A-Za-z0-9\u4e00-\u9fff-]+))?$/i;
const ENTITY_REV_TOKEN_RE = /@[vV]?(\d+)(?=$|[:-])/;
const ENTITY_REV_SUFFIX_RE = /@[vV]?(\d+)$/;
const CJK_STATE_TAIL_RE =
  /^([A-Za-z][A-Za-z0-9_-]*?)-([\u4e00-\u9fff]{1,8}\u6001)$/;

function cleanParsedStateKey(rawState: string | null | undefined): string | null {
  if (!rawState) return null;
  const trimmed = rawState.trim().replace(DEFAULT_STATE_SUFFIX_RE, "").trim();
  if (!trimmed || DEFAULT_PARSED_STATE_KEYS.has(trimmed.toLowerCase())) {
    return null;
  }
  return trimmed;
}

export function parseEntityToken(
  raw: string | null | undefined,
  knownKeys?: Iterable<string>,
): {
  key: string;
  stateKey: string | null;
  revision: number | null;
} {
  if (typeof raw !== "string") {
    return { key: "", stateKey: null, revision: null };
  }
  const cleaned = raw.trim().replace(/^@+/, "");
  if (!cleaned) {
    return { key: "", stateKey: null, revision: null };
  }
  if (cleaned.startsWith("unregistered:")) {
    return { key: cleaned, stateKey: null, revision: null };
  }
  const knownSet = new Set<string>();
  for (const k of knownKeys ?? []) {
    if (typeof k === "string" && k.trim()) knownSet.add(k.trim());
  }
  if (knownSet.has(cleaned)) {
    return { key: cleaned, stateKey: null, revision: null };
  }
  let stateKey: string | null = null;
  let revision: number | null = null;
  let work = cleaned;
  while (true) {
    const revMatch = ENTITY_REV_TOKEN_RE.exec(work);
    if (!revMatch) break;
    if (revision === null) revision = Number.parseInt(revMatch[1]!, 10);
    work = `${work.slice(0, revMatch.index)}${work.slice(revMatch.index + revMatch[0].length)}`;
  }
  const colonIdx = work.indexOf(":");
  if (colonIdx >= 0) {
    const stPart = work.slice(colonIdx + 1);
    work = work.slice(0, colonIdx).trim();
    stateKey = cleanParsedStateKey(stPart);
  }
  if (knownSet.has(work)) {
    return { key: work, stateKey, revision };
  }
  const revBase = ENTITY_REV_SUFFIX_RE.exec(work);
  if (revBase) {
    if (revision === null) revision = Number.parseInt(revBase[1]!, 10);
    work = work.slice(0, revBase.index);
  }
  if (knownSet.has(work)) {
    return { key: work, stateKey, revision };
  }
  if (work.includes("-")) {
    if (knownSet.size > 0) {
      const sortedKnown = [...knownSet].sort((a, b) => b.length - a.length);
      for (const k of sortedKnown) {
        if (work.startsWith(`${k}-`)) {
          const tailSt = cleanParsedStateKey(work.slice(k.length + 1));
          return { key: k, stateKey: stateKey ?? tailSt, revision };
        }
      }
    }
    const dashIdx = work.indexOf("-");
    const baseH = work.slice(0, dashIdx);
    const tailH = work.slice(dashIdx + 1);
    if (INTERNAL_ENTITY_BASE_RE.test(baseH) && tailH) {
      return {
        key: baseH,
        stateKey: stateKey ?? cleanParsedStateKey(tailH),
        revision,
      };
    }
    const cjkTail = CJK_STATE_TAIL_RE.exec(work);
    if (cjkTail) {
      return {
        key: cjkTail[1]!,
        stateKey: stateKey ?? cleanParsedStateKey(cjkTail[2]),
        revision,
      };
    }
  }
  const compoundMatch2 = COMPOUND_DUP_ENTITY_KEY_RE.exec(work);
  if (compoundMatch2) {
    const innerKey = compoundMatch2[1]!;
    const innerState = cleanParsedStateKey(compoundMatch2[2]);
    if (knownSet.size === 0 || knownSet.has(innerKey) || !knownSet.has(work)) {
      return { key: innerKey, stateKey: stateKey ?? innerState, revision };
    }
  }
  return { key: work, stateKey, revision };
}

export function stripAtRef(
  raw: string | null | undefined,
  knownKeys?: Iterable<string>,
): string {
  return parseEntityToken(raw, knownKeys).key;
}

export function selectCoreCanvasAnchorKeys(
  storyboard: Pick<DramaStoryboard, "assets" | "scenes">,
  options: {
    maxCharacters?: number;
    maxScenes?: number;
    maxTotal?: number;
  } = {},
): Set<string> {
  const maxCharacters = options.maxCharacters ?? 5;
  const maxScenes = options.maxScenes ?? 3;
  const maxTotal = options.maxTotal ?? 9;
  const assets = storyboard.assets ?? [];
  if (assets.length === 0) return new Set();
  const knownKeys = assets.map((a) => a.key);

  const spokenCounts = new Map<string, number>();
  const subjectCounts = new Map<string, number>();
  const appearCounts = new Map<string, number>();
  const sceneCounts = new Map<string, number>();

  for (const sc of storyboard.scenes ?? []) {
    for (const sh of sc.shots ?? []) {
      const spRef = stripAtRef(sh.dialogueSpec?.speakerRef, knownKeys);
      const hasLine = Boolean(
        sh.dialogueSpec?.line?.trim() || sh.dialogue?.trim(),
      );
      if (hasLine) {
        const effSp = stripAtRef(sh.speakerKey, knownKeys) || spRef;
        if (effSp) {
          spokenCounts.set(effSp, (spokenCounts.get(effSp) ?? 0) + 1);
        }
      }
      for (const sr of sh.subjectRefs ?? []) {
        const rk = stripAtRef(sr.assetKey, knownKeys);
        if (rk) subjectCounts.set(rk, (subjectCounts.get(rk) ?? 0) + 1);
      }
      const seenInShot = new Set<string>();
      for (const ck of sh.characterKeys ?? []) {
        const cleanCk = stripAtRef(ck, knownKeys);
        if (cleanCk && !seenInShot.has(cleanCk)) {
          seenInShot.add(cleanCk);
          appearCounts.set(cleanCk, (appearCounts.get(cleanCk) ?? 0) + 1);
        }
      }
      const scKey =
        stripAtRef(sh.sceneKey, knownKeys) ||
        stripAtRef(sh.environmentRef?.assetKey, knownKeys);
      if (scKey) {
        sceneCounts.set(scKey, (sceneCounts.get(scKey) ?? 0) + 1);
      }
    }
  }

  const charAssets = assets.filter((a) => a.kind === "character");
  const sceneAssets = assets.filter((a) => a.kind === "scene");

  const isActiveEnsemble = (a: DramaAssetSpec) =>
    a.isEnsemble === true ||
    (subjectCounts.get(a.key) ?? 0) >= 1 ||
    (appearCounts.get(a.key) ?? 0) >= 2;

  let eligibleChars = charAssets.filter(
    (a) =>
      Boolean(a.existingAsset || a.existingSubjectItemId) ||
      !isMinorOrExtraCharacterName(a.name) ||
      isActiveEnsemble(a),
  );
  if (eligibleChars.length === 0 && charAssets.length > 0) {
    eligibleChars = [charAssets[0]!];
  }

  const rankedChars = eligibleChars
    .map((a, idx) => {
      const bound = Boolean(a.existingAsset || a.existingSubjectItemId);
      const score =
        (bound ? 10_000 : 0) +
        (spokenCounts.get(a.key) ?? 0) * 5 +
        (subjectCounts.get(a.key) ?? 0) * 2 +
        (appearCounts.get(a.key) ?? 0) +
        (a.isEnsemble === true ? 3 : 0);
      return { asset: a, idx, bound, score };
    })
    .sort((x, y) => y.score - x.score || x.idx - y.idx);

  const explicitBoundCount = rankedChars.filter((r) => r.bound).length;
  const effCharCap = Math.min(6, Math.max(maxCharacters, explicitBoundCount));
  const selectedCharKeys: string[] = [];
  for (const entry of rankedChars) {
    if (selectedCharKeys.length >= effCharCap) break;
    if (
      !entry.bound &&
      !isActiveEnsemble(entry.asset) &&
      selectedCharKeys.length >= 3 &&
      (spokenCounts.get(entry.asset.key) ?? 0) === 0 &&
      (subjectCounts.get(entry.asset.key) ?? 0) <= 1
    ) {
      continue;
    }
    selectedCharKeys.push(entry.asset.key);
  }

  const rankedScenes = sceneAssets
    .map((a, idx) => ({
      asset: a,
      idx,
      score:
        (a.existingAsset ? 10_000 : 0) + (sceneCounts.get(a.key) ?? 0),
    }))
    .sort((x, y) => y.score - x.score || x.idx - y.idx);

  const effSceneCap = Math.max(
    1,
    Math.min(maxScenes, maxTotal - selectedCharKeys.length),
  );
  const selectedSceneKeys = rankedScenes
    .slice(0, effSceneCap)
    .map((r) => r.asset.key);

  return new Set([...selectedCharKeys, ...selectedSceneKeys]);
}

export function partitionStreamPreviewAssets(
  assets: readonly DramaStreamAssetPreview[],
): {
  coreAnchors: DramaStreamAssetPreview[];
  secondaryAssets: DramaStreamAssetPreview[];
} {
  const coreChars: DramaStreamAssetPreview[] = [];
  const coreScenes: DramaStreamAssetPreview[] = [];
  const secondaryAssets: DramaStreamAssetPreview[] = [];

  for (const asset of assets) {
    if (asset.kind === "prop") {
      secondaryAssets.push(asset);
      continue;
    }
    if (asset.kind === "character") {
      if (!isMinorOrExtraCharacterName(asset.name) && coreChars.length < 4) {
        coreChars.push(asset);
      } else {
        secondaryAssets.push(asset);
      }
      continue;
    }
    if (asset.kind === "scene") {
      if (coreScenes.length < 3 && coreChars.length + coreScenes.length < 7) {
        coreScenes.push(asset);
      } else {
        secondaryAssets.push(asset);
      }
    }
  }

  if (coreChars.length === 0) {
    const firstCharIdx = secondaryAssets.findIndex(
      (a) => a.kind === "character",
    );
    if (firstCharIdx >= 0) {
      coreChars.push(secondaryAssets.splice(firstCharIdx, 1)[0]!);
    }
  }

  return {
    coreAnchors: [...coreChars, ...coreScenes],
    secondaryAssets,
  };
}

export function partitionStoryboardAssets(
  storyboard: Pick<DramaStoryboard, "assets" | "scenes">,
  references: {
    clipPlans?: ReadonlyArray<Pick<DramaClipPlan, "attachedReferenceKeys">>;
    missingAnchors?: ReadonlyArray<Pick<DramaMissingAnchorEntry, "assetKey">>;
  } = {},
): {
  coreAnchors: DramaAssetSpec[];
  secondaryAssets: DramaAssetSpec[];
  coreKeySet: Set<string>;
} {
  const coreKeySet = references.clipPlans
    ? new Set(references.clipPlans.flatMap((clip) => clip.attachedReferenceKeys))
    : selectCoreCanvasAnchorKeys(storyboard);
  if (!references.clipPlans) {
    for (const entry of references.missingAnchors ?? []) {
      coreKeySet.add(entry.assetKey);
    }
  }
  const coreAnchors: DramaAssetSpec[] = [];
  const secondaryAssets: DramaAssetSpec[] = [];
  for (const asset of storyboard.assets ?? []) {
    if (coreKeySet.has(asset.key)) {
      coreAnchors.push(asset);
    } else {
      secondaryAssets.push(asset);
    }
  }
  return { coreAnchors, secondaryAssets, coreKeySet };
}

export function extractPureSpokenDialogue(
  shot: Pick<DramaShot, "dialogue" | "dialogueSpec">,
): string {
  const raw = shot.dialogueSpec?.line?.trim() || shot.dialogue?.trim() || "";
  if (!raw) return "";
  return raw
    .split(/\r?\n/)
    .map((line) =>
      line
        .trim()
        .replace(
          /^[^:\uFF1A(\uFF08)\uFF09\u3010\[<>#*\x60]{1,20}(?:\s*[\uFF08(][^()\uFF08\uFF09]{1,60}[\uFF09)])?\s*[:\uFF1A]\s*/u,
          "",
        )
        .replace(
          /[\uFF08(\u3010\[][^()\uFF08\uFF09\u3010\u3011[\]]*[\uFF09)\u3011\]]/gu,
          "",
        )
        .trim(),
    )
    .filter(Boolean)
    .join(" ");
}

type TimedBeat = Pick<DramaShot, "dialogue" | "dialogueSpec" | "beatKind" | "propTransitions">;

function isSilentReaction(shot: TimedBeat): boolean {
  return shot.beatKind === "reaction" && !shot.propTransitions?.length && !spokenLine(shot);
}

function isReactionLeadIn(
  shot: DramaShot,
  next: DramaShot | undefined,
  maxMs: number,
  knownKeys?: Iterable<string>,
) {
  if (maxMs <= 6000 || !next || !isSilentReaction(shot)) return false;
  const focus = (s: DramaShot) => stripAtRef(
    s.dominantSubjectKey || s.subjectRefs?.[0]?.assetKey || (s.characterKeys?.length === 1 ? s.characterKeys[0] : ""),
    knownKeys,
  );
  const actor = focus(shot);
  if (!actor || boundPropKeys(shot, knownKeys).includes(actor) || actor === stripAtRef(shot.sceneKey, knownKeys)) return false;
  if (shot.sceneKey && next.sceneKey && stripAtRef(shot.sceneKey, knownKeys) !== stripAtRef(next.sceneKey, knownKeys)) return false;
  if (next.dialogueSpec?.deliveryMode && next.dialogueSpec.deliveryMode !== "on_screen") return false;
  if (spokenLine(next)) return trimSpeaker(next, knownKeys) === actor;
  return next.beatKind === "action" &&
    (focus(next) === actor || stripAtRef(next.subjectRefs?.[0]?.assetKey, knownKeys) === actor);
}

export function computeShotTightenFloorMs(
  shot: TimedBeat,
): number {
  const pure = extractPureSpokenDialogue(shot);
  if (!pure && !shot.dialogue?.trim()) return 2500;
  const spokenSec = Math.max(
    estimateDialogueSeconds(pure),
    estimateDialogueSeconds(shot.dialogue),
  );
  if (spokenSec <= 0) return 2500;
  return Math.max(3500, Math.ceil((spokenSec + 0.5) * 2) * 500);
}

export function computeSpokenDialogueFloorSec(
  storyboard: Pick<DramaStoryboard, "scenes">,
): number {
  let totalSpokenSec = 0;
  for (const scene of storyboard.scenes) {
    for (const shot of scene.shots) {
      const pure = extractPureSpokenDialogue(shot);
      const sec = Math.max(
        estimateDialogueSeconds(pure),
        estimateDialogueSeconds(shot.dialogue),
      );
      if (sec > 0) {
        totalSpokenSec += sec;
      }
    }
  }
  return Math.round(totalSpokenSec * 10) / 10;
}

export function computeTightenableSlackSec(
  storyboard: Pick<DramaStoryboard, "scenes">,
): { totalSavedSec: number; tightenableShotCount: number } {
  let savedMs = 0;
  let tightenableShotCount = 0;
  for (const scene of storyboard.scenes) {
    for (const shot of scene.shots) {
      const floorMs = computeShotTightenFloorMs(shot);
      if (shot.durationMs - floorMs >= 1500) {
        savedMs += shot.durationMs - floorMs;
        tightenableShotCount += 1;
      }
    }
  }
  return {
    totalSavedSec: Math.round(savedMs / 100) / 10,
    tightenableShotCount,
  };
}

export function tightenAllStoryboardSlack(storyboard: DramaStoryboard): {
  storyboard: DramaStoryboard;
  savedSec: number;
  updatedCount: number;
} {
  let savedMs = 0;
  let updatedCount = 0;
  const scenes = storyboard.scenes.map((scene) => {
    let changed = false;
    const shots = scene.shots.map((shot) => {
      const floorMs = computeShotTightenFloorMs(shot);
      if (shot.durationMs - floorMs < 1500) return shot;
      savedMs += shot.durationMs - floorMs;
      updatedCount += 1;
      changed = true;
      return {
        ...shot,
        durationMs: floorMs,
      };
    });
    return changed ? { ...scene, shots } : scene;
  });
  return {
    storyboard: updatedCount > 0 ? { ...storyboard, scenes } : storyboard,
    savedSec: Math.round(savedMs / 100) / 10,
    updatedCount,
  };
}

export function storyboardMaxClipMs(
  storyboard: DramaStoryboard,
  modelMaxMs?: number,
): number {
  const maxMs = Math.min(
    modelMaxMs ?? Infinity,
    storyboard.style?.maxClipDurationMs ?? Infinity,
    (storyboard.l1Constitution?.maxClipDurationSec ?? Infinity) * 1000,
  );
  return Number.isFinite(maxMs)
    ? Math.max(2000, Math.min(60000, Math.round(maxMs)))
    : 15000;
}

function trimTargetMs(proposal: DramaStoryboardTrimProposal): number | null {
  return typeof proposal.targetDurationMs === "number" &&
    Number.isFinite(proposal.targetDurationMs) &&
    proposal.targetDurationMs > 0
    ? Math.round(proposal.targetDurationMs)
    : typeof proposal.proposedSec === "number" &&
        Number.isFinite(proposal.proposedSec) &&
        proposal.proposedSec > 0
      ? Math.round(proposal.proposedSec * 1000)
      : null;
}

function spokenLine(shot: TimedBeat): string {
  return shot.dialogueSpec?.line?.trim() || shot.dialogue?.trim() || "";
}

function trimSpeaker(shot: DramaShot, knownKeys?: Iterable<string>): string {
  return (
    stripAtRef(shot.dialogueSpec?.speakerRef || shot.speakerKey, knownKeys) ||
    shot.dialogueSpec?.speakerLabel?.trim() ||
    ""
  );
}

export function trimMergeTargetMs(
  primary: DramaShot,
  secondary: DramaShot,
  proposal: DramaStoryboardTrimProposal,
  maxClipMs: number,
  knownKeys?: Iterable<string>,
): number | null {
  const a = spokenLine(primary);
  const b = spokenLine(secondary);
  if (isSilentReaction(primary) && isSilentReaction(secondary)) return null;
  if (
    a &&
    b &&
    (!trimSpeaker(primary, knownKeys) ||
      trimSpeaker(primary, knownKeys) !== trimSpeaker(secondary, knownKeys))
  ) {
    return null;
  }
  const sumMs = primary.durationMs + secondary.durationMs;
  const floor = Math.max(
    2500,
    (a ? computeShotTightenFloorMs(primary) : 0) +
      (b ? computeShotTightenFloorMs(secondary) : 0),
  );
  const target =
    trimTargetMs(proposal) ??
    sumMs - Math.max(500, Math.round((proposal.savedSec || 1.5) * 1000));
  const duration = Math.max(target, floor);
  return duration <= maxClipMs && duration < sumMs ? duration : null;
}

export function applyTrimProposalToStoryboard(
  storyboard: DramaStoryboard,
  proposal: DramaStoryboardTrimProposal,
  modelMaxMs?: number,
): DramaStoryboard {
  const knownKeys = (storyboard.assets ?? []).map((a) => a.key);
  const { find, owner, canDelete } = indexDramaShots(storyboard);
  const targets = proposal.shotNumbers.map((n) => find(n.trim(), proposal.segmentId));
  if (!targets.length || targets.some((sh) => !sh) || new Set(targets).size !== targets.length)
    return storyboard;
  const explicitTargetMs = trimTargetMs(proposal);
  const removed = new Set<DramaShot>();
  const nextScenes = storyboard.scenes.map((scene) => {
    if (proposal.action === "merge") {
      const [primary, secondary] = targets;
      if (targets.length !== 2 || !primary || !secondary || owner.get(primary) !== owner.get(secondary))
        return scene;
      const firstIdx = scene.shots.indexOf(primary);
      if (firstIdx < 0 || scene.shots[firstIdx + 1] !== secondary) return scene;
      const proposedMs = trimMergeTargetMs(
        primary,
        secondary,
        proposal,
        storyboardMaxClipMs(storyboard, modelMaxMs),
        knownKeys,
      );
      if (proposedMs == null) return scene;
      const combinedDialogue = [spokenLine(primary), spokenLine(secondary)]
        .filter(Boolean)
        .join("\n");
      const speaker = spokenLine(primary) ? primary : secondary;
      const mergedAction =
        [
          primary.actionAndLanding || primary.motionPrompt,
          secondary.actionAndLanding || secondary.motionPrompt,
        ]
          .filter(Boolean)
          .join("; ") || null;
      const mergedSound =
        [
          primary.soundAndEdit || primary.soundCue,
          secondary.soundAndEdit || secondary.soundCue,
        ]
          .filter(Boolean)
          .join("; ") || null;
      const mergedChars = [
        ...new Set([
          ...(primary.characterKeys ?? []),
          ...(secondary.characterKeys ?? []),
        ]),
      ];
      const mergedProps = [
        ...new Set([
          ...boundPropKeys(primary, knownKeys),
          ...boundPropKeys(secondary, knownKeys),
        ]),
      ];
      const mergedSources = [
        ...primary.sources,
        ...secondary.sources.filter(
          (src) =>
            !primary.sources.some(
              (p) => p.assetId === src.assetId && p.locator === src.locator,
            ),
        ),
      ];
      removed.add(secondary);
      const mergedShot = {
        durationMs: proposedMs,
        beatKind: undefined,
        dominantSubjectKey: primary.dominantSubjectKey,
        propTransitions: [
          ...(primary.propTransitions ?? []),
          ...(secondary.propTransitions ?? []),
        ],
        text: [primary.text, secondary.text].join("\n"),
        actionAndLanding: mergedAction,
        motionPrompt: mergedAction,
        soundAndEdit: mergedSound,
        soundCue: mergedSound,
        dialogue: combinedDialogue || null,
        speakerKey: speaker.speakerKey,
        dialogueSpec: speaker.dialogueSpec
          ? { ...speaker.dialogueSpec, line: combinedDialogue, rawCell: null }
          : null,
        characterKeys: mergedChars,
        propKeys: mergedProps,
        excludedPropKeys: [...new Set([
          ...(primary.excludedPropKeys ?? []), ...(secondary.excludedPropKeys ?? []),
        ])]
          .map((key) => stripAtRef(key, knownKeys))
          .filter((key) => Boolean(key) && !mergedProps.includes(key)),
        sources: mergedSources,
      };
      const shots = editDramaShots(scene.shots, firstIdx + 1, null, knownKeys);
      return { ...scene, shots: editDramaShots(shots, firstIdx, mergedShot, knownKeys) };
    }

    if (proposal.action === "delete") {
      let shots = scene.shots;
      for (let i = shots.length - 1; i >= 0 && shots.length > 1; i--) {
        const shot = scene.shots[i]!;
        if (targets.includes(shot) && canDelete(shot)) {
          removed.add(shot);
          shots = editDramaShots(shots, i, null, knownKeys);
        }
      }
      return { ...scene, shots };
    }

    const perShotSaveMs = Math.max(
      500,
      Math.round(
        ((proposal.savedSec || 1.5) * 1000) / targets.length,
      ),
    );
    const tightenedShots = scene.shots.map((sh, index) => {
      if (!targets.includes(sh)) return sh;
      const lead = isReactionLeadIn(sh, scene.shots[index + 1], storyboardMaxClipMs(storyboard, modelMaxMs), knownKeys);
      const speechFloor = lead ? MIN_REACTION_MS : computeShotTightenFloorMs(sh);
      const targetMs =
        targets.length === 1 && explicitTargetMs !== null
          ? explicitTargetMs
          : sh.durationMs - perShotSaveMs;
      const maxMs = lead ? MAX_REACTION_MS : sh.durationMs;
      return {
        ...sh,
        durationMs: Math.min(sh.durationMs, maxMs, Math.max(speechFloor, targetMs)),
      };
    });
    return { ...scene, shots: tightenedShots };
  });

  if (proposal.action !== "tighten" && !removed.size)
    return storyboard;
  const nextL3 = storyboard.l3Segments?.map((seg) =>
    seg.shotIds
      ? {
          ...seg,
          shotIds: seg.shotIds.filter((id) => !removed.has(find(id, seg.id)!)),
        }
      : seg,
  );

  return {
    ...storyboard,
    scenes: nextScenes,
    ...(nextL3 ? { l3Segments: nextL3 } : {}),
  };
}

export interface VideoModelTimingCapLike {
  modelId?: string | null;
  modelName?: string | null;
  videoCapabilities?: {
    maxDurationSeconds?: number;
    durations?: readonly number[];
    outputs?: ReadonlyArray<{ durations?: readonly number[] }>;
  } | null;
  inputRules?: {
    videoCapabilities?: {
      maxDurationSeconds?: number;
      durations?: readonly number[];
      outputs?: ReadonlyArray<{ durations?: readonly number[] }>;
    } | null;
  } | null;
}

export function resolveMaxVideoClipDurationMs(
  videoModel?: VideoModelTimingCapLike | null,
  style?: Pick<DramaStyleSpec, "maxClipDurationMs"> | null,
): number {
  let modelMaxSec = 0;
  for (const caps of [
    videoModel?.videoCapabilities,
    videoModel?.inputRules?.videoCapabilities,
  ]) {
    if (!caps) continue;
    if (
      typeof caps.maxDurationSeconds === "number" &&
      Number.isFinite(caps.maxDurationSeconds) &&
      caps.maxDurationSeconds > 0
    ) {
      modelMaxSec = Math.max(modelMaxSec, caps.maxDurationSeconds);
    }
    if (Array.isArray(caps.durations)) {
      for (const d of caps.durations) {
        if (typeof d === "number" && Number.isFinite(d)) {
          modelMaxSec = Math.max(modelMaxSec, d);
        }
      }
    }
    if (Array.isArray(caps.outputs)) {
      for (const out of caps.outputs) {
        for (const d of out.durations ?? []) {
          if (typeof d === "number" && Number.isFinite(d)) {
            modelMaxSec = Math.max(modelMaxSec, d);
          }
        }
      }
    }
  }
  if (modelMaxSec > 0) {
    return Math.max(4000, Math.min(60000, Math.round(modelMaxSec * 1000)));
  }
  if (
    style?.maxClipDurationMs &&
    Number.isFinite(style.maxClipDurationMs) &&
    style.maxClipDurationMs >= 4000
  ) {
    return Math.min(60000, Math.round(style.maxClipDurationMs));
  }
  return 15000;
}

const GENERIC_DRAMA_PLACEHOLDER_TITLES = new Set<string>([
  ...zhGenericDramaPlaceholderTitles.map((s) => s.toLowerCase()),
  "short drama",
  "short drama script",
  "short drama storyboard",
  "short-drama-script",
  "script",
  "storyboard",
  "untitled",
]);

const BOOK_TITLE_EXACT_RE = /^\u300a([^\u300a\u300b]{1,60})\u300b$/;
const BOOK_TITLE_INLINE_RE = /\u300a([^\u300a\u300b]{2,48})\u300b/;
const BOOK_TITLE_BODY_RE = /\u300a([^\u300a\u300b]{2,36})\u300b/;
const BOOK_TITLE_GLOBAL_RE = /\u300a[^\u300a\u300b]+\u300b/g;
const COLON_CHAR_RE = /[:\uff1a]/;
const SENTENCE_END_PUNCT_RE = /[.\u3002!\uff01?\uff1f;\uff1b,\uff0c]$/;

function isSceneHeadingLine(line: string): boolean {
  return zhPlainSceneHeading.test(line) || enPlainSceneHeading.test(line);
}

function isScriptMetaLine(line: string): boolean {
  const colonIdx = line.search(COLON_CHAR_RE);
  if (colonIdx <= 0) return false;
  const prefix = line.slice(0, colonIdx).trim();
  return (
    zhNonCharacterLabels.test(prefix) ||
    /^(?:cast|characters|location|setting|time|props?)$/iu.test(prefix)
  );
}

function cleanCandidateDramaTitle(raw: string): string {
  let text = raw
    .trim()
    .replace(/^#+\s*/, "")
    .trim();
  const bookMatch = BOOK_TITLE_EXACT_RE.exec(text);
  if (bookMatch) {
    text = bookMatch[1]!.trim();
  } else {
    text = text
      .replace(/^["'\u201c\u201d\u2018\u2019]+|["'\u201c\u201d\u2018\u2019]+$/g, "")
      .trim();
  }
  const strippedEp = text.replace(zhTrailingEpisodeSuffixRe, "").trim();
  if (strippedEp.length >= 2) {
    text = strippedEp;
  }
  return text.slice(0, 80);
}

export function inferDramaTitleFromScript(
  rawText: string,
  attachmentName?: string | null,
): string {
  const lines = (rawText || "")
    .split(/\r?\n/)
    .map((ln) => ln.trim())
    .filter(Boolean);

  for (let i = 0; i < Math.min(lines.length, 15); i++) {
    const line = lines[i]!;
    const explicit = zhExplicitTitleLabelRe.exec(line);
    if (explicit?.[1]) {
      const cleaned = cleanCandidateDramaTitle(explicit[1]);
      if (
        cleaned.length >= 2 &&
        !zhEpisodeOnlyHeadingRe.test(cleaned) &&
        !GENERIC_DRAMA_PLACEHOLDER_TITLES.has(cleaned.toLowerCase())
      ) {
        return cleaned;
      }
    }

    if (isSceneHeadingLine(line)) {
      break;
    }
    if (
      line.startsWith("\u25b3") ||
      line.startsWith("\u25b2") ||
      zhActionOrSubtitleMarkerRe.test(line) ||
      isScriptMetaLine(line)
    ) {
      break;
    }
    if (zhEpisodeOnlyHeadingRe.test(line)) {
      continue;
    }

    if (/^#\s+/.test(line) && !/^##/.test(line)) {
      const cleaned = cleanCandidateDramaTitle(line);
      if (
        cleaned.length >= 2 &&
        !isSceneHeadingLine(cleaned) &&
        !zhEpisodeOnlyHeadingRe.test(cleaned)
      ) {
        return cleaned;
      }
    }

    const headerBook = BOOK_TITLE_INLINE_RE.exec(line);
    if (
      headerBook?.[1] &&
      !COLON_CHAR_RE.test(line.replace(BOOK_TITLE_GLOBAL_RE, ""))
    ) {
      const cleaned = cleanCandidateDramaTitle(headerBook[1]);
      if (cleaned.length >= 2 && !zhEpisodeOnlyHeadingRe.test(cleaned)) {
        return cleaned;
      }
    }

    if (
      i <= 1 &&
      line.length >= 2 &&
      line.length <= 36 &&
      !COLON_CHAR_RE.test(line) &&
      !SENTENCE_END_PUNCT_RE.test(line)
    ) {
      const cleaned = cleanCandidateDramaTitle(line);
      if (
        cleaned.length >= 2 &&
        !GENERIC_DRAMA_PLACEHOLDER_TITLES.has(cleaned.toLowerCase())
      ) {
        return cleaned;
      }
    }
  }

  if (attachmentName) {
    const stem = cleanCandidateDramaTitle(
      attachmentName.replace(/\.[^./\\]+$/, ""),
    );
    if (
      stem.length >= 2 &&
      !zhEpisodeOnlyHeadingRe.test(stem) &&
      !GENERIC_DRAMA_PLACEHOLDER_TITLES.has(stem.toLowerCase())
    ) {
      return stem;
    }
  }

  const firstBodyBook = BOOK_TITLE_BODY_RE.exec(rawText || "");
  if (firstBodyBook?.[1]) {
    const cleaned = cleanCandidateDramaTitle(firstBodyBook[1]);
    if (cleaned.length >= 2 && !zhEpisodeOnlyHeadingRe.test(cleaned)) {
      return cleaned;
    }
  }

  return "";
}

export function resolveCleanDramaBatchTitle(options: {
  storyboardTitle?: string | null;
  scriptText?: string | null;
  attachmentName?: string | null;
  hostProjectTitle?: string | null;
  userEditedTitle?: boolean;
  fallbackTitle?: string;
}): string {
  const sbTitle = (options.storyboardTitle ?? "").trim();
  const hostTitle = (options.hostProjectTitle ?? "").trim();
  const scriptRaw = options.scriptText ?? "";
  const isLeakedHostTitle = Boolean(
    !options.userEditedTitle &&
      sbTitle &&
      hostTitle &&
      sbTitle === hostTitle &&
      !scriptRaw.includes(hostTitle),
  );
  const isGenericPlaceholder = GENERIC_DRAMA_PLACEHOLDER_TITLES.has(
    sbTitle.toLowerCase(),
  );

  if (options.userEditedTitle && sbTitle) {
    return sbTitle.slice(0, 80);
  }
  if (sbTitle && !isLeakedHostTitle && !isGenericPlaceholder) {
    return sbTitle.slice(0, 80);
  }
  const inferred = inferDramaTitleFromScript(
    scriptRaw,
    options.attachmentName,
  );
  if (inferred) {
    return inferred;
  }
  if (sbTitle && !isLeakedHostTitle) {
    return sbTitle.slice(0, 80);
  }
  return (options.fallbackTitle ?? "Short Drama").trim() || "Short Drama";
}

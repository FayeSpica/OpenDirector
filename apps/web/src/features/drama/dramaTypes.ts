
export type DramaAspectRatio = "9:16" | "16:9" | "1:1" | "4:3" | "3:4";
export type DramaAssetKind = "character" | "scene" | "prop";
export type DramaAssetPreset = "three-view" | "four-view" | "none";
export type DramaPlaceMode =
  | "progressive_workflow"
  | "workbench_workflow"
  | "text_only";
export type DramaParseMode = "auto" | "llm" | "rule";
export type DramaBreakdownEngine = "llm" | "rule_fallback" | "rule";
export type DramaDialogueDeliveryMode =
  | "on_screen"
  | "off_screen"
  | "voiceover";
export type DramaL5ChainId =
  | "chain1_narrative"
  | "chain2_asset"
  | "chain3_timing";
export type DramaL5AuditPass =
  | "pass1_information"
  | "pass2_rhythm"
  | "pass3_immersion";
export type DramaL5Severity = "blocker" | "warning";
export type DramaSegmentArchetype =
  | "establish"
  | "clash"
  | "climax"
  | "suspense";
export type DramaCameraMovementKind = "static" | "single" | "compound";

export interface DramaForeshadowingTag {
  role: "plant" | "payoff";
  pairId: string;
  assetKey?: string | null;
}
export type DramaL3FunctionKind =
  | "hook"
  | "setup"
  | "conflict"
  | "escalation"
  | "reversal"
  | "cliffhanger"
  | (string & {});

export interface DramaL1Constitution {
  aspectRatio: DramaAspectRatio;
  minClipDurationSec: number;
  maxClipDurationSec: number;
  maxReferenceImages?: number | null;
  targetEpisodeDurationSec: number;
  visualToneTerms: string[];
  visualMotifPolarity?: string | null;
  narrativeArc: string;
  positiveNorms: string;
  compiledText: string;
}

export interface DramaL3Segment {
  id: string;
  sceneId: string;
  sceneTitle: string;
  function: DramaL3FunctionKind;
  event: string;
  emotionCurve: string;
  budgetSec: number;
  sourceLocators?: string[];
  shotIds?: string[];
  segmentArchetype?: DramaSegmentArchetype | null;
}

export interface DramaShotAssetStateRef {
  assetKey: string;
  stateKey?: string | null;
}

export interface DramaShotDialogueSpec {
  speakerRef?: string | null;
  speakerLabel?: string | null;
  emotionTone?: string | null;
  deliveryMode?: DramaDialogueDeliveryMode;
  isContinuation?: boolean;
  line: string;
  rawCell?: string | null;
}

export interface DramaL5GateIssue {
  id: string;
  chain: DramaL5ChainId;
  auditPass?: DramaL5AuditPass | null;
  severity: DramaL5Severity;
  code: string;
  shotId?: string | null;
  segmentId?: string | null;
  assetKey?: string | null;
  message: string;
  suggestion?: string | null;
  actionKind?: string | null;
  actionParams?: Record<string, unknown>;
}

export interface DramaStoryboardTrimProposal {
  id: string;
  action: "merge" | "tighten" | "delete";
  shotNumbers: string[];
  segmentId?: string | null;
  currentSec?: number;
  proposedSec?: number;
  targetDurationMs?: number | null;
  savedSec: number;
  reason: string;
  narrativeImpact: string;
}

export interface DramaReadbackDiscrepancy {
  code: string;
  targetId?: string | null;
  expected?: string | null;
  actual?: string | null;
  message: string;
}

export interface DramaArtifactReadbackReport {
  passed: boolean;
  stage: "draft" | "place";
  checkedCounts: Record<string, number>;
  discrepancies: DramaReadbackDiscrepancy[];
  summary: string;
}

export interface DramaExpectedSpokenLine {
  segmentId: string;
  locator?: string | null;
  speaker?: string | null;
  line: string;
}

export interface DramaL5GateChecklist {
  passed: boolean;
  qualityPassed?: boolean;
  blockerCount: number;
  warningCount: number;
  fastCutTrimShotCount: number;
  twoSecondFastCutCount: number;
  targetDurationSec?: number;
  actualDurationSec?: number;
  spokenDialogueFloorSec?: number;
  totalTightenableSec?: number;
  episodeOverBudget?: boolean;
  overBudgetPct?: number;
  excessSec?: number;
  missingDialogueCount?: number;
  missingAnchors?: DramaMissingAnchorEntry[];
  speechOverflowShotIds: string[];
  unregisteredCharacterNames: string[];
  items: DramaL5GateIssue[];
  trimProposals?: DramaStoryboardTrimProposal[];
}

export interface DramaStaleAssetRef {
  assetKey: string;
  assetName: string;
  pinnedRev: number;
  currentRev: number;
}

export interface DramaStaleShotImpact {
  shotId: string;
  shotKey: string;
  sceneId?: string | null;
  staleRefs: DramaStaleAssetRef[];
}

export interface DramaStoryboardBlastRadius {
  staleShotCount: number;
  affectedAssetKeys: string[];
  staleShots: DramaStaleShotImpact[];
}

export interface DramaAssetReference {
  assetId: string;
  revision?: number;
  fingerprint?: string;
  kind?: "image" | "video" | "audio" | "text" | "file";
}

export interface DramaStyleSpec {
  aspectRatio: "9:16" | "16:9" | "1:1" | "4:3" | "3:4";
  stylePreset: string;
  stylePrompt: string;
  imageModelConfigId?: string | null;
  videoModelConfigId?: string | null;
  speechModelConfigId?: string | null;
  progressivePlacement?: boolean;
  minClipDurationMs?: number;
  maxClipDurationMs?: number;
  maxReferenceImages?: number | null;
  targetEpisodeDurationSec?: number | null;
}

export interface DramaVoiceSelection {
  connectionId: string;
  voiceId: string;
  name: string;
  source: "builtin" | "uploaded";
  hasReferenceAudio: boolean;
  embeddingDim?: number | null;
  refText?: string | null;
}

export interface DramaAssetSpec {
  key: string;
  kind: "character" | "scene" | "prop";
  name: string;
  description: string;
  existingSubjectItemId?: string | null;
  existingAsset?: DramaAssetReference | null;
  preset?: "three-view" | "four-view" | "none";
  defaultVoiceName?: string | null;
  defaultVoiceSelection?: DramaVoiceSelection | null;
  voicePrompt?: string | null;
  anchor?: string;
  baseOutfit?: string;
  stateOutfits?: Record<string, string>;
  externalizedTraits?: string[];
  voiceProfile?: string | null;
  spatialTopology?: string;
  timeStates?: Record<string, string>;
  ownerRef?: string | null;
  appearingScenes?: string[];
  stateVariants?: Record<string, string>;
  visualForbidden?: string;
  isPlotCritical?: boolean;
  isEnsemble?: boolean;
  baseStateLabel?: string;
  stateEffectiveShots?: Record<string, string>;
  revision?: number;
}

export interface DramaShotSource {
  assetId: string;
  locator: string;
  excerpt?: string | null;
}

export interface DramaShot {
  number: string;
  durationMs: number;
  text: string;
  sources: DramaShotSource[];
  shotKey?: string | null;
  characterKeys?: string[];
  sceneKey?: string | null;
  propKeys?: string[];
  excludedPropKeys?: string[];
  visualPrompt?: string | null;
  motionPrompt?: string | null;
  speakerKey?: string | null;
  dialogue?: string | null;
  soundCue?: string | null;
  sceneId?: string | null;
  segmentId?: string | null;
  startTimecode?: string | null;
  compileClipDurationMs?: number | null;
  shotSizeAndAngle?: string | null;
  shotSize?: string | null;
  cameraAngle?: string | null;
  cameraMove?: string | null;
  subjectRefs?: DramaShotAssetStateRef[];
  counterpartRefs?: string[];
  environmentRef?: DramaShotAssetStateRef | null;
  propStateRefs?: DramaShotAssetStateRef[];
  lighting?: string | null;
  firstFrame?: string | null;
  actionAndLanding?: string | null;
  dialogueSpec?: DramaShotDialogueSpec | null;
  soundAndEdit?: string | null;
  continuityFromPrev?: string | null;
  overlayText?: string | null;
  screenText?: string | null;
  overlayContinueFromPrev?: boolean;
  tensionIntensity?: number | null;
  segmentArchetype?: DramaSegmentArchetype | null;
  cameraMovementKind?: DramaCameraMovementKind | null;
  foreshadowingTag?: DramaForeshadowingTag | null;
  beatGroupId?: string | null;
  beatKind?: "reaction" | "action" | "hold" | null;
  dominantSubjectKey?: string | null;
  propTransitions?: Array<{
    assetKey: string;
    location: "held" | "ground" | "removed" | "installed" | "placed";
    holderRef?: string | null;
    detail?: string | null;
  }>;
  blockingPosition?: string | null;
  facingDirection?: string | null;
  shotProse?: string | null;
  clipSceneBlocking?: string | null;
  clipAudioDirection?: string | null;
  pinnedAssetRevisions?: Record<string, number>;
}

export interface DramaScene {
  title: string;
  shots: DramaShot[];
  sceneId?: string | null;
}

export interface DramaStoryboard {
  title: string;
  overview: string;
  scenes: DramaScene[];
  style?: DramaStyleSpec | null;
  assets?: DramaAssetSpec[];
  episodeId?: string;
  idsFrozen?: boolean;
  visualMotifPolarity?: string | null;
  l1Constitution?: DramaL1Constitution | null;
  l3Segments?: DramaL3Segment[];
  expectedSpokenLines?: DramaExpectedSpokenLine[];
  expectedBeatSources?: DramaShotSource[];
}

export interface DramaTimingWarning {
  shotIndex: number;
  sceneIndex: number;
  sceneTitle: string;
  shotNumber: string;
  shotKey: string;
  speakerKey?: string | null;
  dialogue: string;
  durationMs: number;
  estimatedDurationMs: number;
  recommendedDurationMs: number;
  overflowMs: number;
}

export interface DramaScriptAttachment {
  id: string;
  name: string;
  format: "txt" | "md" | "docx" | "xlsx" | "csv" | "tsv";
  assetId?: string | null;
  extractedText?: string;
}

export interface DramaBreakdownMeta {
  engine: DramaBreakdownEngine;
  modelConfigId?: string | null;
  modelName?: string | null;
  harnessValidated: boolean;
  repairAttempts: number;
  notes?: string[];
}

export interface DramaUserChangedModelFields {
  imageModelConfigId?: boolean;
  videoModelConfigId?: boolean;
  speechModelConfigId?: boolean;
}

export interface DramaLocalWorkingDraft {
  storyboard: DramaStoryboard;
  scriptText?: string;
  scriptEditedSinceUpload?: boolean;
  analyzedScriptSig?: string | null;
  attachments?: DramaScriptAttachment[];
  sourceAssetIds?: string[];
  breakdownMeta?: DramaBreakdownMeta | null;
  l5Checklist?: DramaL5GateChecklist | null;
  readbackVerification?: DramaArtifactReadbackReport | null;
  blastRadius?: DramaStoryboardBlastRadius | null;
  parseMode?: DramaParseMode;
  llmModelConfigId?: string | null;
  userEditedTitle?: boolean;
  userChangedModelFields?: DramaUserChangedModelFields;
  updatedAt?: string;
}

export interface DramaPendingPlaceOperation {
  operationId: string;
  confirmedVersion: string;
  mode: DramaPlaceMode;
  storyboardKey: string;
  status: "submitting" | "uncertain";
}

export interface DramaStoryboardDraftRequest {
  assetId?: string | null;
  assetIds?: string[];
  text?: string | null;
  title?: string | null;
  style?: DramaStyleSpec | null;
  llmModelConfigId?: string | null;
  parseMode?: DramaParseMode;
  operationId?: string | null;
}

export interface DramaStoryboardDraftResponse {
  projectId: string;
  sourceAssetId: string;
  sourceAssetIds: string[];
  storyboard: DramaStoryboard;
  totalDurationMs?: number;
  formattedDuration?: string;
  timingWarnings: DramaTimingWarning[];
  l5Checklist?: DramaL5GateChecklist | null;
  readbackVerification?: DramaArtifactReadbackReport | null;
  blastRadius?: DramaStoryboardBlastRadius | null;
  breakdownMeta?: DramaBreakdownMeta | null;
}

export interface DramaAnchoredSegmentPreview {
  id: string;
  locator: string;
  kind: string;
  preview: string;
}

export interface DramaStreamAssetPreview {
  key: string;
  kind: DramaAssetKind;
  name: string;
}

export interface DramaStreamL3SegmentPreview {
  id: string;
  sceneId: string;
  function: string;
  event: string;
  budgetSec: number;
}

export interface DramaStreamShotPreview {
  number: string;
  sceneTitle: string;
  durationMs: number;
  visualSnippet: string;
  dialogueSnippet?: string | null;
  segmentIds: string[];
  segmentId?: string | null;
  shotSizeAndAngle?: string | null;
}

export interface DramaStreamLivePreview {
  kind: "shot" | "asset" | "l3";
  number?: string | null;
  shotSizeAndAngle?: string | null;
  visualText?: string | null;
  actionText?: string | null;
  dialogueText?: string | null;
  label?: string | null;
}

export type DramaStreamPhase =
  | "thinking"
  | "initializing"
  | "extracting_assets"
  | "planning_l3"
  | "staging_shots";

export type DramaDraftStreamEvent =
  | {
      type: "anchoring_done";
      parseMode: "llm" | "rule";
      modelName?: string | null;
      inputMode: string;
      totalSegments: number;
      charCount: number;
      segments: DramaAnchoredSegmentPreview[];
    }
  | {
      type: "l2_assets_ready";
      attempt: number;
      assets: DramaStreamAssetPreview[];
    }
  | {
      type: "l3_segments_ready";
      attempt: number;
      segments: DramaStreamL3SegmentPreview[];
    }
  | {
      type: "l4_segment_progress";
      attempt: number;
      completedSegments: number;
      totalL3Segments: number;
      currentSegmentId?: string | null;
      shotsReady: number;
    }
  | {
      type: "llm_delta";
      attempt: number;
      currentPhase: DramaStreamPhase;
      receivedChars: number;
      receivedTokens: number;
      totalSegments: number;
      coveredSegmentIndex: number;
      activeSegmentId?: string | null;
      latestAssets: DramaStreamAssetPreview[];
      latestL3Segments?: DramaStreamL3SegmentPreview[];
      latestShots: DramaStreamShotPreview[];
      streamingPreview?: DramaStreamLivePreview | null;
    }
  | {
      type: "verifying";
      attempt: number;
      verified?: boolean;
      receivedChars: number;
      receivedTokens: number;
      assetsDetected?: number;
      shotsDetected?: number;
      assetsClosed?: number;
      shotsCount?: number;
      locatorsMapped?: number;
      timingWarningsCount?: number;
    }
  | {
      type: "l5_gate_report";
      l5Checklist: DramaL5GateChecklist;
    }
  | {
      type: "repairing";
      attempt: number;
      issueCount: number;
      issuesPreview: string;
    }
  | {
      type: "complete";
      response: DramaStoryboardDraftResponse;
    }
  | {
      type: "error";
      status?: number;
      code?: string;
      detail: string;
    };

export interface DramaPlannedNodesSummary {
  totalOperations: number;
  subjectCount: number;
  imageDraftCount: number;
  videoDraftCount: number;
  audioDraftCount: number;
  mediaJobsSubmitted: number;
}

export interface DramaAssetPlacement {
  key: string;
  kind: DramaAssetKind;
  name: string;
  subjectItemId: string | null;
  referenceItemId: string;
  anchorImageItemId: string | null;
  preset: DramaAssetPreset;
  voicePolicy?:
    | "inherited_subject"
    | "per_shot_override"
    | "subject_default"
    | "none";
  subjectLocked?: boolean;
}

export interface DramaShotPlacement {
  shotIndex: number;
  sceneIndex: number;
  sceneGroupId: string;
  shotNumber: string;
  shotKey: string;
  segmentId?: string | null;
  durationMs: number;
  compileClipDurationMs?: number;
  effectiveVideoDurationSeconds?: number;
  dialogue?: string | null;
  overlayText?: string | null;
  overlayContinueFromPrev?: boolean;
  pinnedAssetRevisions?: Record<string, number>;
  textItemId: string | null;
  imageItemId: string | null;
  videoItemId: string | null;
  audioItemId?: string | null;
  subShotKeys?: string[];
  subShotNumbers?: string[];
  isPackedMultiShot?: boolean;
  retainedReferenceKeys?: string[];
  droppedReferenceKeys?: string[];
  position: { x: number; y: number };
}

export interface DramaResolvedCapabilities {
  contentLocale?: "zh-CN" | "en-US";
  imageModel: {
    status: "configured" | "unconfigured" | "missing";
    modelConfigId: string | null;
    modelId: string | null;
    requestedAspectRatio: string;
    effectiveAspectRatio: string;
    effectiveTurnaroundAspectRatio: string;
    maxReferenceImages: number | null;
  };
  videoModel: {
    status: "configured" | "unconfigured" | "missing";
    modelConfigId: string | null;
    modelId: string | null;
    requestedAspectRatio: string;
    effectiveAspectRatio: string;
    durationMode: string;
    maxReferenceImages?: number | null;
    directReferenceVideo?: boolean;
  };
  speechModel: {
    status: "configured" | "disabled" | "missing";
    modelConfigId: string | null;
    modelId: string | null;
  };
  truncatedShotCount: number;
}

export interface DramaClipPlan {
  clipIndex: number;
  clipKey: string;
  clipLabel: string;
  sceneIndex: number;
  sceneId: string;
  sceneTitle: string;
  shots?: DramaShot[];
  subShotKeys: string[];
  subShotNumbers: string[];
  durationMs: number;
  compileClipDurationMs: number;
  participatingEntityKeys: string[];
  attachedReferenceKeys: string[];
  droppedReferenceKeys: string[];
  unattachedEntityKeys?: string[];
  inFrameCharacterKeys?: string[];
  offFrameCharacterKeys?: string[];
  peakTensionIntensity: number;
  softTargetDurationMs?: number;
  isPackedMultiShot: boolean;
  feasible?: boolean;
  exceedsMaxDuration?: boolean;
  infeasibleReason?: "duration_exceeds_max" | "no_supported_duration_tier" | null;
}

export interface DramaMissingAnchorEntry {
  assetKey: string;
  assetName?: string;
  name?: string;
  kind: DramaAssetKind;
  clipLabels?: string[];
  shotNumbers?: string[];
  referencedInClips?: string[];
  reason?: string;
}

export interface DramaAnchorReconciliationReport {
  ready?: boolean;
  allAnchorsReady?: boolean;
  totalReferencedEntities?: number;
  totalReferencedAssets?: number;
  readyAnchorKeys: string[];
  missingAnchors: DramaMissingAnchorEntry[];
}

export interface DramaStoryboardPreviewRequest {
  storyboard: DramaStoryboard;
  shot?: number | null;
  mode?: DramaPlaceMode;
  includeDraft?: boolean;
}

export interface DramaStoryboardPreviewResponse {
  version: string;
  projectId: string;
  eventCursor: number;
  mode?: DramaPlaceMode;
  progressivePlacement?: boolean;
  workflowId?: string;
  title: string;
  overview: string;
  sources: Array<{
    assetId: string;
    name: string;
    revision: number;
    fingerprint: string;
  }>;
  shotCount: number;
  durationMs: number;
  formattedDuration?: string;
  scenes: Array<{
    id: string;
    sceneId?: string;
    title: string;
    shotCount: number;
    durationMs: number;
    position?: { x: number; y: number };
    firstShot: DramaShot;
  }>;
  style?: DramaStyleSpec;
  assets?: DramaAssetPlacement[];
  shots?: DramaShotPlacement[];
  clipPlans?: DramaClipPlan[];
  anchorReconciliation?: DramaAnchorReconciliationReport | null;
  timingWarnings: DramaTimingWarning[];
  l5Checklist?: DramaL5GateChecklist | null;
  blastRadius?: DramaStoryboardBlastRadius | null;
  resolvedCapabilities?: DramaResolvedCapabilities;
  plannedNodes?: DramaPlannedNodesSummary;
  draft?: unknown;
}

export interface DramaStoryboardPlaceRequest {
  confirmedVersion: string;
  mode: DramaPlaceMode;
  storyboard?: DramaStoryboard | null;
  draft?: unknown;
  operationId?: string | null;
}

export interface DramaStoryboardPlaceResponse {
  commandId: string;
  projectId: string;
  status: "applied" | "accepted" | "rejected";
  eventCursor?: number | null;
  changed?: Array<{ objectType: string; id: string; revision: number }>;
  issues?: Array<{ code: string; message: string; objectId?: string | null }>;
  mode: DramaPlaceMode;
  idsFrozen?: boolean;
  workflowId?: string;
  placedItemIds?: string[];
  assetPlacements?: DramaAssetPlacement[];
  shotPlacements?: DramaShotPlacement[];
  readbackVerification?: DramaArtifactReadbackReport | null;
}

export interface DramaRebreakSegmentRequest {
  storyboard: DramaStoryboard;
  segmentId: string;
  directorNote?: string | null;
  instruction?: string | null;
  parseMode?: DramaParseMode;
  llmModelConfigId?: string | null;
}

export interface DramaRebreakSegmentResponse {
  projectId: string;
  segmentId: string;
  storyboard: DramaStoryboard;
  totalDurationMs: number;
  formattedDuration: string;
  timingWarnings: DramaTimingWarning[];
  l5Checklist: DramaL5GateChecklist;
  readbackVerification?: DramaArtifactReadbackReport | null;
  blastRadius: DramaStoryboardBlastRadius;
  breakdownMeta: DramaBreakdownMeta;
}

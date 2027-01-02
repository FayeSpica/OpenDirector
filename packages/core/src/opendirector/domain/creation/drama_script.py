"""Stage 2 · Pure Model-Agnostic Directorial Shot Script.

Fine-grained beat-cut shot contracts (typical 2–5s), structured `DialogueTurn`
with zero `"Speaker:"` prefixes inside spoken text, explicit spatial blocking
(`inFrame` vs `offFrame`), structured `screenText` / `overlayText` supers, and
natural speaking-rate timing helpers.
"""
from __future__ import annotations

from collections.abc import Iterable, Mapping
import math
import re
from typing import Any, Literal
from uuid import UUID

from pydantic import Field, model_validator

from ..projects import ProjectError
from .base import Contract, Identifier, PositiveInt, unique
from .contract_messages import contract_text
from .drama_continuity import PropTransition
from .drama_registry import (
    DramaAssetSpec,
    DramaStyleSpec,
    L1Constitution,
    ShotAssetStateRef,
    StoryboardBreakdownEngine,
    clean_and_expand_prose,
    compute_compile_clip_duration_ms,
    ensure_at_prefix,
    format_mm_ss,
    is_collective_ensemble_label,
    resolve_at_entity_tokens,
    scan_at_entity_keys,
    strip_at_prefix,
)

L3FunctionKind = Literal[
    '钩子',
    '铺垫',
    '冲突',
    '升级',
    '反转',
    '收尾钩',
    'hook',
    'setup',
    'conflict',
    'escalation',
    'reversal',
    'cliffhanger',
]

DialogueDeliveryMode = Literal['on_screen', 'off_screen', 'voiceover']
SegmentArchetype = Literal['establish', 'clash', 'climax', 'suspense']
ForeshadowingRole = Literal['plant', 'payoff']
CameraMovementKind = Literal['static', 'single', 'compound']

SINGLE_SHOT_MAX_MS = 6000

L3_FORBIDDEN_CAMERA_TERMS: tuple[str, ...] = (
    '大特写',
    '特写',
    '近景',
    '中近景',
    '中景',
    '中全景',
    '全景',
    '大远景',
    '远景',
    '推镜头',
    '拉镜头',
    '摇镜头',
    '移镜头',
    '移焦',
    '跟拍',
    '切镜',
    '慢动作',
    '越肩',
    '俯拍',
    '仰拍',
    '主观镜头',
    '空镜',
    'j-cut',
    'l-cut',
    'close-up',
    'wide shot',
    'medium shot',
    'push-in',
    'pull-back',
    'camera pan',
    'whip pan',
    'slow motion',
)

_HANZI_RE = re.compile(r'[\u4e00-\u9fff]')
_EN_WORD_RE = re.compile(r"[A-Za-z]+(?:['’][A-Za-z]+)*")
_CJK_OR_DIGIT_RE = re.compile(r'[\u4e00-\u9fff\u3400-\u4dbf\u3040-\u309f\u30a0-\u30ff0-9\uff10-\uff19]')
_LATIN_WORD_RE = re.compile(
    r"[A-Za-z\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u00FF]+(?:['’][A-Za-z\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u00FF]+)*"
)
_DIALOGUE_TAG_RE = re.compile(r'^(?:对白|台词|旁白|独白|Dialogue|Line|Speech)\s*[:：]\s*(.+)$', re.IGNORECASE)
_META_PREFIX_RE = re.compile(
    r'^(?:镜号|景别|机位|运镜|画面|动作|环境|场景|道具|音效|声音|配乐|音乐|备注|时长|出处|'
    r'大特写|特写|近景|中近景|中景|中远景|全景|远景|大远景|空镜|主观镜头|主观视角|俯拍|仰拍|平视|推镜|拉镜|摇镜|移镜|跟拍|'
    r'Shot|Camera|Visual|Picture|Action|Scene|Location|Prop|Props|Sound|SFX|BGM|Audio|Note|Duration|Source|'
    r'Close-up|Close up|Extreme close-up|Medium shot|Wide shot|Establishing shot|CU|ECU|MCU|MS|MLS|WS|EWS|POV)\s*[:：]',
    re.IGNORECASE,
)
_SPEAKER_LINE_RE = re.compile(r'^([^:：（()）【\[<>#*\x60]{1,32}?)(?:\s*[（(][^()（）]{1,40}[）)])?\s*[:：]\s*(.+)$')
_RAW_DIALOGUE_CELL_RE = re.compile(
    r'^(?P<speaker>[^:：\n（()）]{1,28}?)\s*(?:[（(](?P<mod>[^()（）\n]{1,60})[）)])?\s*(?:[:：]|\n)\s*(?P<body>[\s\S]+)$'
)
_INLINE_PAREN_RE = re.compile(r'[（(][^()（）]{1,40}[）)]')


class L3Segment(Contract):
    """Zero-camera narrative & emotional beat unit between Stage 1 assets and Stage 2 shots."""

    id: Identifier = Field(description='Frozen segment ID such as 1-1-seg1 or patch 1-1-seg1a.')
    sceneId: Identifier = Field(description='Parent scene ID such as 1-1.')
    sceneTitle: str = Field(min_length=1, max_length=160, description='Parent scene heading.')
    function: L3FunctionKind = Field(default='铺垫', description='Dramatic function of this narrative segment.')
    event: str = Field(
        min_length=1, max_length=400, description='One-sentence SVO plot event without camera terms.'
    )
    emotionCurve: str = Field(
        default='平稳→推进', max_length=160, description='Start -> End emotional trajectory.'
    )
    budgetSec: float = Field(default=12.0, gt=0, le=600, description='Allocated duration budget in seconds.')
    sourceLocators: tuple[str, ...] = Field(
        default=(), description='Anchored source document locators covered by this segment.'
    )
    shotIds: tuple[str, ...] = Field(
        default=(), description='Ordered L4 shot numbers belonging to this segment.'
    )
    segmentArchetype: SegmentArchetype | None = Field(
        default=None,
        exclude_if=lambda value: value is None,
        description='Director-only dramatic archetype: establish, clash, climax, or suspense.',
    )


class ForeshadowingTag(Contract):
    """Director-only foreshadowing plant/payoff ledger tag (NEVER compiled into media prompts)."""

    role: ForeshadowingRole = Field(description='plant (natural action embed) or payoff (dramatic callback).')
    pairId: str = Field(min_length=1, max_length=80, description='Shared identifier linking plant -> payoff.')
    assetKey: str | None = Field(
        default=None,
        max_length=120,
        exclude_if=lambda value: value is None,
        description='Optional canonical @prop_id associated with this plant/payoff.',
    )


class ShotDialogueSpec(Contract):
    """Structured dialogue specification for a fine-grained directorial shot."""

    speakerRef: str | None = Field(
        default=None,
        max_length=120,
        exclude_if=lambda value: value is None,
        description='@char_id reference (or @unregistered:<name> when missing from L2).',
    )
    speakerLabel: str | None = Field(
        default=None,
        max_length=80,
        exclude_if=lambda value: value is None,
        description='Display speaker name from script/table.',
    )
    emotionTone: str | None = Field(
        default=None,
        max_length=120,
        exclude_if=lambda value: value is None,
        description='Parenthetical delivery emotion/action cue.',
    )
    deliveryMode: DialogueDeliveryMode = Field(
        default='on_screen', description='Spoken delivery mode: on_screen, off_screen, or voiceover.'
    )
    isContinuation: bool = Field(
        default=False, description='True when marked with (续) continuation.'
    )
    line: str = Field(
        default='', max_length=4000, description='Pure spoken words stripped of speaker & parentheticals.'
    )
    rawCell: str | None = Field(
        default=None,
        max_length=5000,
        exclude_if=lambda value: value is None,
        description='Original raw cell text for lossless round-tripping.',
    )


class DialogueTurn(Contract):
    """Normalized spoken dialogue turn guaranteed free of leading `'Speaker:'` prefixes inside `text`."""

    speakerKey: str | None = Field(default=None, description='Canonical character key when resolved.')
    speakerName: str = Field(description='Human-readable speaker display name.')
    emotionTone: str | None = Field(default=None, description='Delivery tone / vocal emphasis.')
    deliveryMode: DialogueDeliveryMode = Field(default='on_screen', description='on_screen, off_screen, or voiceover.')
    offScreen: bool = Field(default=False, description='True when voice is off_screen or voiceover.')
    isContinuation: bool = Field(default=False, description='True when continuing an earlier utterance.')
    text: str = Field(description='Pure spoken utterance stripped of speaker labels and quotes.')


class Citation(Contract):
    assetId: UUID = Field(description='Registered source document.')
    locator: Identifier = Field(description='Paragraph, sheet cell or line range.')
    excerpt: str | None = Field(
        default=None,
        max_length=2000,
        exclude_if=lambda value: value is None,
        description='Optional source excerpt preview.',
    )


class Shot(Contract):
    number: Identifier = Field(description='Original label, including leading zeros and repeats.')
    durationMs: int = Field(strict=True, gt=0, le=2**31 - 1, description='Estimated duration in milliseconds.')
    text: str = Field(pattern=r'\S', description="Picture, dialogue and sound in the user's language.")
    sources: tuple[Citation, ...] = Field(min_length=1, description='Ordered supporting passages.')
    shotKey: Identifier | None = Field(
        default=None,
        exclude_if=lambda value: value is None,
        description='Stable shot key for placement and readback.',
    )
    characterKeys: tuple[Identifier, ...] = Field(
        default=(),
        exclude_if=lambda value: not value,
        description='Ordered character asset keys appearing in this shot.',
    )
    sceneKey: Identifier | None = Field(
        default=None,
        exclude_if=lambda value: value is None,
        description='Optional scene asset key for this shot.',
    )
    propKeys: tuple[Identifier, ...] = Field(
        default=(),
        exclude_if=lambda value: not value,
        description='Ordered prop asset keys appearing in this shot.',
    )
    excludedPropKeys: tuple[Identifier, ...] = Field(
        default=(), exclude_if=lambda value: not value,
        description='Explicitly detached props. A prose mention cannot reattach them.',
    )
    visualPrompt: str | None = Field(
        default=None,
        max_length=20000,
        exclude_if=lambda value: value is None,
        description='Optional first-frame visual prompt without spoken subtitle text.',
    )
    motionPrompt: str | None = Field(
        default=None,
        max_length=20000,
        exclude_if=lambda value: value is None,
        description='Optional camera and character motion prompt for video generation.',
    )
    speakerKey: Identifier | None = Field(
        default=None,
        exclude_if=lambda value: value is None,
        description='Optional speaking character asset key.',
    )
    dialogue: str | None = Field(
        default=None,
        max_length=10000,
        exclude_if=lambda value: value is None,
        description='Spoken dialogue for timing checks and speech drafts.',
    )
    soundCue: str | None = Field(
        default=None,
        max_length=4000,
        exclude_if=lambda value: value is None,
        description='Optional sound effect or ambience cue.',
    )
    sceneId: str | None = Field(
        default=None,
        max_length=64,
        exclude_if=lambda value: value is None,
        description='Parent scene ID such as 1-1.',
    )
    segmentId: str | None = Field(
        default=None,
        max_length=80,
        exclude_if=lambda value: value is None,
        description='Parent L3 segment ID such as 1-1-seg1.',
    )
    startTimecode: str | None = Field(
        default=None,
        max_length=16,
        exclude_if=lambda value: value is None,
        description='Derived cascading MM:SS start timecode.',
    )
    compileClipDurationMs: int | None = Field(
        default=None,
        ge=1000,
        le=60000,
        exclude_if=lambda value: value is None,
        description='Model clip duration in milliseconds clamped to video model bounds.',
    )
    shotSizeAndAngle: str | None = Field(
        default=None,
        max_length=200,
        exclude_if=lambda value: value is None,
        description='Column 4: Framing scale and camera angle.',
    )
    shotSize: str | None = Field(
        default=None,
        max_length=80,
        exclude_if=lambda value: value is None,
        description='Normalized shot scale prefix.',
    )
    cameraAngle: str | None = Field(
        default=None,
        max_length=160,
        exclude_if=lambda value: value is None,
        description='Camera elevation and perspective angle.',
    )
    cameraMove: str | None = Field(
        default=None,
        max_length=300,
        exclude_if=lambda value: value is None,
        description='Column 5: Fixed or start -> target camera trajectory.',
    )
    subjectRefs: tuple[ShotAssetStateRef, ...] = Field(
        default=(),
        exclude_if=lambda value: not value,
        description='Primary in-frame @char_id references with active stateKey.',
    )
    counterpartRefs: tuple[str, ...] = Field(
        default=(),
        exclude_if=lambda value: not value,
        description='Counterpart in-frame @char_id references.',
    )
    environmentRef: ShotAssetStateRef | None = Field(
        default=None,
        exclude_if=lambda value: value is None,
        description='@scene_id reference with active timeStateKey.',
    )
    propStateRefs: tuple[ShotAssetStateRef, ...] = Field(
        default=(),
        exclude_if=lambda value: not value,
        description='Key @prop_id references with active stateVariant key.',
    )
    lighting: str | None = Field(
        default=None,
        max_length=500,
        exclude_if=lambda value: value is None,
        description='Per-shot lighting setup.',
    )
    firstFrame: str | None = Field(
        default=None,
        max_length=10000,
        exclude_if=lambda value: value is None,
        description='Column 6: Pure t=0 static frame composition.',
    )
    actionAndLanding: str | None = Field(
        default=None,
        max_length=10000,
        exclude_if=lambda value: value is None,
        description='Column 7: Single core action verb and cut landing point.',
    )
    dialogueSpec: ShotDialogueSpec | None = Field(
        default=None,
        exclude_if=lambda value: value is None,
        description='Column 8: Structured speaker, deliveryMode, continuation & pure line.',
    )
    soundAndEdit: str | None = Field(
        default=None,
        max_length=4000,
        exclude_if=lambda value: value is None,
        description='Column 9: SFX cue and physical cut / J-cut / L-cut bridge.',
    )
    continuityFromPrev: str | None = Field(
        default=None,
        max_length=1000,
        exclude_if=lambda value: value is None,
        description='180-degree axis, eyeline, or prop handoff from previous shot.',
    )
    overlayText: str | None = Field(
        default=None,
        max_length=1000,
        exclude_if=lambda value: value is None,
        description='Column 10: Resolved on-screen super/caption text (`screenText` alias supported).',
    )
    overlayContinueFromPrev: bool = Field(
        default=False,
        exclude_if=lambda value: not value,
        description='True when Column 10 continues the previous shot screen caption.',
    )
    pinnedAssetRevisions: dict[str, int] = Field(
        default_factory=dict,
        exclude_if=lambda value: not value,
        description='Pinned @ID@vN asset revisions for blast-radius tracking.',
    )
    tensionIntensity: int | None = Field(
        default=None,
        ge=1,
        le=10,
        exclude_if=lambda value: value is None,
        description='Director-only 1..10 dramatic tension intensity driving curve audit & dynamic clip packing.',
    )
    segmentArchetype: SegmentArchetype | None = Field(
        default=None,
        exclude_if=lambda value: value is None,
        description='Director-only beat archetype: establish, clash, climax, or suspense.',
    )
    foreshadowingTag: ForeshadowingTag | None = Field(
        default=None,
        exclude_if=lambda value: value is None,
        description='Director-only foreshadowing plant/payoff tag (excluded from media prompts).',
    )
    cameraMovementKind: CameraMovementKind | None = Field(
        default=None,
        exclude_if=lambda value: value is None,
        description='Director-only camera motion complexity: static, single, or compound.',
    )
    beatKind: Literal['reaction', 'action', 'hold'] | None = Field(
        default=None, exclude_if=lambda value: value is None,
        description='Silent micro-reaction, substantial action or intentional sustained composition.',
    )
    dominantSubjectKey: str | None = Field(
        default=None, max_length=120, exclude_if=lambda value: value is None,
        description='Primary visible subject at the cut, independent of the speaking role.',
    )
    propTransitions: tuple[PropTransition, ...] = Field(
        default=(), exclude_if=lambda value: not value,
        description='Physical changes to registered objects completed within this shot.',
    )
    beatGroupId: str | None = Field(
        default=None,
        max_length=80,
        exclude_if=lambda value: value is None,
        description='Optional dramatic beat unit ID grouping 2–5 shots into a cohesive Multi-Shot Clip.',
    )
    blockingPosition: str | None = Field(
        default=None,
        max_length=400,
        exclude_if=lambda value: value is None,
        description='Concrete spatial zone and in-frame/off-frame entry coordinate for 4+5 Scene & Blocking.',
    )
    facingDirection: str | None = Field(
        default=None,
        max_length=300,
        exclude_if=lambda value: value is None,
        description='Concrete facing direction, eyeline axis, and relative height/depth relation.',
    )
    shotProse: str | None = Field(
        default=None,
        max_length=10000,
        exclude_if=lambda value: value is None,
        description='Cohesive single-flow film-literature shot description replacing mechanical semicolon stitching.',
    )
    clipSceneBlocking: str | None = Field(
        default=None,
        max_length=10000,
        exclude_if=lambda value: value is None,
        description='Optional LLM-direct finished 4+5 【场景与落位】 / [Scene & Blocking] authored for the clip opening at this shot.',
    )
    clipAudioDirection: str | None = Field(
        default=None,
        max_length=4000,
        exclude_if=lambda value: value is None,
        description='Optional LLM-direct finished layered 【声音要求】 / [Audio Direction] authored for the clip opening at this shot.',
    )

    @model_validator(mode='before')
    @classmethod
    def accept_screen_text_alias(cls, value: Any) -> Any:
        if isinstance(value, dict) and 'screenText' in value:
            copied = dict(value)
            screen_txt = copied.pop('screenText')
            if not copied.get('overlayText') and isinstance(screen_txt, str) and screen_txt.strip():
                copied['overlayText'] = screen_txt.strip()
            return copied
        return value

    def _reconcile_detached_props_with_keys(self, known_keys: Iterable[str] = ()) -> Shot:
        if not self.excludedPropKeys:
            return self
        known_tuple = tuple(known_keys)
        normalized_excluded = tuple(
            dict.fromkeys(
                norm
                for raw in self.excludedPropKeys
                if (norm := strip_at_prefix(raw, known_tuple))
            )
        )
        updates: dict[str, Any] = {}
        if normalized_excluded != self.excludedPropKeys:
            updates['excludedPropKeys'] = normalized_excluded
        excluded = set(normalized_excluded)
        if not excluded:
            return self.model_copy(update=updates) if updates else self
        effective_known = tuple(dict.fromkeys([*known_tuple, *normalized_excluded]))
        for field in ('propKeys', 'propStateRefs', 'propTransitions'):
            refs = getattr(self, field)
            kept = tuple(
                r
                for r in refs
                if strip_at_prefix(r if isinstance(r, str) else r.assetKey, effective_known) not in excluded
            )
            if len(kept) != len(refs):
                updates[field] = kept
        if strip_at_prefix(self.dominantSubjectKey, effective_known) in excluded:
            updates['dominantSubjectKey'] = None
        if self.pinnedAssetRevisions:
            kept_revs = {
                k: v
                for k, v in self.pinnedAssetRevisions.items()
                if strip_at_prefix(k, effective_known) not in excluded
            }
            if len(kept_revs) != len(self.pinnedAssetRevisions):
                updates['pinnedAssetRevisions'] = kept_revs
        return self.model_copy(update=updates) if updates else self

    def reconcile_detached_props(self, known_keys: Iterable[str] = ()) -> Shot:
        return self._reconcile_detached_props_with_keys(known_keys)

    @property
    def screenText(self) -> str | None:
        return self.overlayText


class ExpectedSpokenLineSpec(Contract):
    segmentId: str = Field(min_length=1, max_length=64, description='Source segment ID such as seg_029.')
    locator: str | None = Field(
        default=None,
        max_length=100,
        exclude_if=lambda value: value is None,
        description='Optional source line or cell locator.',
    )
    speaker: str | None = Field(
        default=None,
        max_length=120,
        exclude_if=lambda value: value is None,
        description='Optional normalized speaker label from source script.',
    )
    line: str = Field(min_length=1, max_length=4000, description='Verbatim spoken line from source script.')


class Scene(Contract):
    title: Identifier = Field(description='Scene heading.')
    shots: tuple[Shot, ...] = Field(min_length=1, description='Shots in playback order.')
    sceneId: str | None = Field(
        default=None,
        max_length=64,
        exclude_if=lambda value: value is None,
        description='Frozen scene identifier such as 1-1.',
    )


class Storyboard(Contract):
    title: Identifier = Field(description='Title for the overview card.')
    overview: str = Field(pattern=r'\S', description='Story and assumptions.')
    scenes: tuple[Scene, ...] = Field(min_length=1, description='Scenes in playback order.')
    style: DramaStyleSpec | None = Field(
        default=None,
        exclude_if=lambda value: value is None,
        description='Optional global aspect ratio, style, and default model configuration.',
    )
    assets: tuple[DramaAssetSpec, ...] = Field(
        default=(),
        exclude_if=lambda value: not value,
        description='Optional required character, scene, and prop asset manifest.',
    )
    episodeId: str = Field(
        default='1',
        max_length=32,
        exclude_if=lambda value: value == '1',
        description='Episode identifier prefix for three-tier frozen addressing.',
    )
    idsFrozen: bool = Field(
        default=False,
        exclude_if=lambda value: not value,
        description='When true, shot and segment edits use patch IDs (a/b) without destructive renumbering.',
    )
    l1Constitution: L1Constitution | None = Field(
        default=None,
        exclude_if=lambda value: value is None,
        description='Project-level L1 constitution capped at <= 300 chars.',
    )
    l3Segments: tuple[L3Segment, ...] = Field(
        default=(),
        exclude_if=lambda value: not value,
        description='Zero-camera L3 narrative & emotional beat segments.',
    )
    expectedBeatSources: tuple[Citation, ...] = Field(
        default=(),
        exclude_if=lambda value: not value,
        description='Ordered source action and dialogue citations, independent of generated shots.',
    )
    expectedSpokenLines: tuple[ExpectedSpokenLineSpec, ...] = Field(
        default=(),
        exclude_if=lambda value: not value,
        description='Ordered source spoken lines for honest Chain 1 dialogue completeness verification.',
    )
    visualMotifPolarity: str | None = Field(
        default=None,
        max_length=240,
        exclude_if=lambda value: value is None,
        description='Director-only filmable material/color/geometry contrast & progression note.',
    )

    def _reconcile_shots_with_registry(self) -> Storyboard:
        known_tuple = tuple(asset.key for asset in self.assets)
        scenes_changed = False
        reconciled_scenes: list[Scene] = []
        for scene in self.scenes:
            shots_changed = False
            reconciled_shots: list[Shot] = []
            for shot in scene.shots:
                if shot.excludedPropKeys:
                    next_shot = shot._reconcile_detached_props_with_keys(known_tuple)
                    if next_shot is not shot:
                        shots_changed = True
                    reconciled_shots.append(next_shot)
                else:
                    reconciled_shots.append(shot)
            if shots_changed:
                scenes_changed = True
                reconciled_scenes.append(scene.model_copy(update={'shots': tuple(reconciled_shots)}))
            else:
                reconciled_scenes.append(scene)
        if scenes_changed:
            object.__setattr__(self, 'scenes', tuple(reconciled_scenes))
        return self

    @model_validator(mode='after')
    def unique_keys(self):
        known_keys = [asset.key for asset in self.assets]
        unique(known_keys, 'drama asset keys')
        self._reconcile_shots_with_registry()
        all_shots = [shot for scene in self.scenes for shot in scene.shots]
        effective_keys = [effective_shot_key(shot, idx) for idx, shot in enumerate(all_shots, 1)]
        if len(set(effective_keys)) != len(effective_keys):
            raise ValueError(contract_text('storyboard_shot_key_duplicate'))
        return self

    def model_copy(self, *, update: dict[str, Any] | None = None, deep: bool = False) -> Storyboard:
        copied = super().model_copy(update=update, deep=deep)
        if update and ('scenes' in update or 'assets' in update):
            copied._reconcile_shots_with_registry()
        return copied

    @property
    def totalDurationMs(self) -> int:
        return sum(sh.durationMs for sc in self.scenes for sh in sc.shots)

    @property
    def formattedDuration(self) -> str:
        return format_mm_ss(self.totalDurationMs)


class DialogueTimingWarning(Contract):
    shotIndex: PositiveInt = Field(description='One-based shot index across all scenes.')
    sceneIndex: PositiveInt = Field(description='One-based scene index.')
    sceneTitle: str = Field(description='Scene heading containing this shot.')
    shotNumber: str = Field(description='Original shot number label.')
    shotKey: Identifier = Field(description='Effective shot key.')
    speakerKey: str | None = Field(default=None, description='Speaking character key, when known.')
    dialogue: str = Field(description='Spoken dialogue text that exceeds the allotted shot duration.')
    durationMs: PositiveInt = Field(description='Current allotted shot duration in milliseconds.')
    estimatedDurationMs: PositiveInt = Field(
        description='Estimated speaking duration in milliseconds (3.5 CJK chars/s, 2.5 English words/s).'
    )
    recommendedDurationMs: PositiveInt = Field(
        description='Recommended shot duration in milliseconds rounded up to 500 ms.'
    )
    overflowMs: PositiveInt = Field(description='Milliseconds by which estimated speaking duration exceeds durationMs.')


class StoryboardBreakdownMeta(Contract):
    engine: StoryboardBreakdownEngine = Field(
        description='Actual breakdown engine used: llm, rule_fallback, or rule.',
    )
    modelConfigId: UUID | None = Field(
        default=None,
        exclude_if=lambda value: value is None,
        description='Configured language model UUID used or attempted for LLM breakdown.',
    )
    modelName: str | None = Field(
        default=None,
        description='User-visible language model identifier when an LLM was used or attempted.',
    )
    harnessValidated: bool = Field(
        default=True,
        description='Whether deterministic source anchoring, asset closure, and pacing checks passed.',
    )
    repairAttempts: int = Field(
        default=0,
        ge=0,
        description='Number of automatic validation-repair retries executed.',
    )
    notes: tuple[str, ...] = Field(
        default=(),
        description='Human-readable bilingual audit or fallback notes from the breakdown harness.',
    )


class ShotChange(Contract):
    itemId: UUID = Field(description='Placed shot ID in the confirmed storyboard.')
    text: str = Field(pattern=r'\S', description='Full proposed Markdown, including source notes.')
    resolvedRevision: int | None = Field(
        default=None,
        strict=True,
        gt=0,
        description='Current shot revision whose text conflict the user clarified.',
    )


class StoryboardRevision(Contract):
    changes: tuple[ShotChange, ...] = Field(min_length=1, max_length=12, description='Text changes in this review.')


_STORYBOARD_ERROR_STATUS = {
    'storyboard_llm_unconfigured': 409,
}


def storyboard_error(code: str, locale: str | None = None, **fields: object):
    _ = locale
    status = _STORYBOARD_ERROR_STATUS.get(code, 422)
    return ProjectError(contract_text(code, **fields), status, code=code)


def timed(title: str, ms: int) -> str:
    return f'{title} · {ms / 1000:.3f}'.rstrip('0').rstrip('.') + ' s'


def sanitize_shot_key(raw: str, fallback: str) -> str:
    cleaned = re.sub(r'[^A-Za-z0-9_\-\u4e00-\u9fff]+', '_', (raw or '').strip()).strip('_')
    return (cleaned or fallback)[:96]


def effective_shot_key(shot: Shot, global_index: int) -> str:
    fallback = f'{global_index:02d}'
    if shot.shotKey:
        return sanitize_shot_key(shot.shotKey, f'shot_{global_index:03d}')
    cleaned = sanitize_shot_key(shot.number, fallback)
    return f'shot_{global_index:03d}_{cleaned}'[:96]


def static_opening_frame(frame: str | None, prose: str | None = None) -> str:
    """Keep a motion paragraph or an explicit time sequence out of still-image prompts."""
    opening = re.split(
        r'(?:[，。；,.;]\s*|\s+)(?:随后|接着|继而|紧接着|之后|然后|(?:and\s+)?then\b|afterwards?\b)',
        (frame or '').strip(), maxsplit=1, flags=re.I,
    )[0]
    return '' if prose and opening == prose.strip() else opening


def storyboard_clip_bounds_ms(plan: Storyboard) -> tuple[int, int]:
    l1, style = plan.l1Constitution, plan.style
    min_ms = l1.minClipDurationSec * 1000 if l1 else 4000
    max_ms = l1.maxClipDurationSec * 1000 if l1 else 15000
    min_explicit = l1 is not None
    max_explicit = l1 is not None
    if style:
        if 'minClipDurationMs' in style.model_fields_set:
            min_ms = style.minClipDurationMs
            min_explicit = True
        if 'maxClipDurationMs' in style.model_fields_set:
            max_ms = style.maxClipDurationMs
            max_explicit = True
    if not min_explicit and max_explicit and min_ms > max_ms:
        min_ms = max_ms
    elif not max_explicit and min_explicit and min_ms > max_ms:
        max_ms = min_ms
    if min_ms > max_ms:
        raise ValueError(f'minClipDurationMs ({min_ms}) must not exceed maxClipDurationMs ({max_ms})')
    return min_ms, max_ms


def with_derived_timecodes(plan: Storyboard) -> Storyboard:
    """Recompute cascading MM:SS `startTimecode` and dual-track `compileClipDurationMs` across all shots."""
    min_ms, max_ms = storyboard_clip_bounds_ms(plan)
    running_ms = 0
    new_scenes: list[Scene] = []
    for sc_idx, sc in enumerate(plan.scenes, 1):
        sc_id = sc.sceneId or f'{plan.episodeId}-{sc_idx}'
        updated_shots: list[Shot] = []
        for sh in sc.shots:
            tc = format_mm_ss(running_ms)
            clip_ms = compute_compile_clip_duration_ms(
                sh.durationMs, min_clip_ms=min_ms, max_clip_ms=max_ms
            )
            running_ms += sh.durationMs
            updated_shots.append(
                sh.model_copy(
                    update={
                        'sceneId': sh.sceneId or sc_id,
                        'startTimecode': tc,
                        'compileClipDurationMs': clip_ms,
                    }
                )
            )
        new_scenes.append(sc.model_copy(update={'sceneId': sc.sceneId or sc_id, 'shots': tuple(updated_shots)}))
    return plan.model_copy(update={'scenes': tuple(new_scenes)})


def strip_leading_speaker_prefix(raw_line: str, speaker_names: Iterable[str] = ()) -> str:
    """Strip any leading `'Speaker:'` or `'Speaker (tone):'` prefix inside a spoken line or quote."""
    if not raw_line:
        return ''
    cleaned = raw_line.strip().strip('"\'“”')
    candidate_names = sorted({n.strip() for n in speaker_names if n and n.strip()}, key=len, reverse=True)
    for name in candidate_names:
        short_parts = [p.strip() for p in re.split(r'[·・\s]+', name) if len(p.strip()) >= 2]
        for cand in (name, *short_parts):
            cleaned = re.sub(
                rf'^{re.escape(cand)}(?:\s*[（(][^()（）]{{1,40}}[）)])?\s*[:：]\s*',
                '',
                cleaned,
            ).strip().strip('"\'“”')
    m_generic = re.match(
        r'^(?P<head>[A-Za-z\u4e00-\u9fff·・]{1,16})(?:\s*[（(][^()（）]{1,36}[）)])?\s*[:：]\s*(?P<rest>.+)$',
        cleaned,
    )
    if m_generic and not any(ch in m_generic.group('head') for ch in '，,。！？!?'):
        head_low = m_generic.group('head').lower()
        if head_low not in {'注意', '提示', '时间', '地点', 'note', 'time', 'warning'}:
            cleaned = m_generic.group('rest').strip().strip('"\'“”')
    return cleaned


def parse_structured_dialogue_cell(
    raw_cell: str | None,
    *,
    known_char_key_by_name: dict[str, str] | None = None,
) -> ShotDialogueSpec | None:
    """Parse a structured dialogue cell (supporting multiline `Speaker(emotion/续/画外)\\nLine` or `Speaker: Line`)."""
    if not raw_cell:
        return None
    cleaned = raw_cell.strip().strip('"')
    if cleaned.startswith('“') and cleaned.endswith('”') and '\n' not in cleaned:
        cleaned = cleaned[1:-1].strip()
    if not cleaned or cleaned in {'—', '-', '无', '（无）', '(无)', 'None', 'null'}:
        return None

    speaker_label: str | None = None
    modifier_raw = ''
    spoken_line = cleaned

    lines = [ln.strip() for ln in cleaned.replace('\r\n', '\n').split('\n') if ln.strip()]
    if len(lines) >= 2 and not any(ch in lines[0] for ch in '。！？!?，,'):
        first = lines[0]
        m_head = re.match(r'^(?P<sp>[^:：（()）]{1,24}?)\s*(?:[（(](?P<mod>[^()（）]{1,60})[）)])?\s*[:：]?$', first)
        if m_head:
            speaker_label = m_head.group('sp').strip()
            modifier_raw = (m_head.group('mod') or '').strip()
            spoken_line = ' '.join(lines[1:]).strip()
    if speaker_label is None:
        m_cell = _RAW_DIALOGUE_CELL_RE.match(cleaned)
        if m_cell:
            cand_sp = m_cell.group('speaker').strip()
            if len(cand_sp) <= 20 and not any(ch in cand_sp for ch in '。！？!?,，'):
                speaker_label = cand_sp
                modifier_raw = (m_cell.group('mod') or '').strip()
                spoken_line = m_cell.group('body').strip()

    is_cont = '续' in modifier_raw or bool(re.search(r'\bcont\.?\b', modifier_raw, re.IGNORECASE))
    if '画外' in modifier_raw or re.search(r'\b(?:o\.?s\.?|off[-\s]?screen)\b', modifier_raw, re.IGNORECASE):
        delivery: DialogueDeliveryMode = 'off_screen'
    elif (
        '旁白' in modifier_raw
        or '独白' in modifier_raw
        or '内心' in modifier_raw
        or (speaker_label and speaker_label in {'旁白', '画外音', 'Narrator', 'VO', 'V.O.'})
        or re.search(r'\b(?:v\.?o\.?|voiceover)\b', modifier_raw, re.IGNORECASE)
    ):
        delivery = 'voiceover'
    else:
        delivery = 'on_screen'

    tone_parts = [
        tok.strip()
        for tok in re.split(r'[，,、/]+', modifier_raw)
        if tok.strip() and tok.strip() not in {'续', '画外', '画外续', '旁白'}
    ]
    cleaned_tones: list[str] = []
    for tp in tone_parts:
        t_clean = tp.replace('画外续', '').replace('画外', '').strip(' ，,')
        if t_clean and t_clean != '续':
            cleaned_tones.append(t_clean)
    emotion_tone = '，'.join(cleaned_tones) or None

    pure_line = _INLINE_PAREN_RE.sub('', spoken_line).strip().strip('“”"')
    if speaker_label:
        pure_line = strip_leading_speaker_prefix(pure_line, (speaker_label,))
    speaker_ref: str | None = None
    if speaker_label and known_char_key_by_name is not None:
        norm = speaker_label.strip().lower()
        if norm in known_char_key_by_name:
            speaker_ref = ensure_at_prefix(known_char_key_by_name[norm])
        elif not is_collective_ensemble_label(speaker_label) and speaker_label not in {'旁白', '画外音', 'Narrator', 'VO', 'Voiceover'}:
            speaker_ref = f'@unregistered:{speaker_label}'

    return ShotDialogueSpec(
        speakerRef=speaker_ref,
        speakerLabel=speaker_label,
        emotionTone=emotion_tone,
        deliveryMode=delivery,
        isContinuation=is_cont,
        line=pure_line,
        rawCell=raw_cell.strip(),
    )


def extract_dialogue_turns(
    shot: Any,
    assets_by_key: Mapping[str, Any],
    *,
    locale: str = 'zh-CN',
) -> tuple[DialogueTurn, ...]:
    """Extract normalized `DialogueTurn` objects from `shot`, stripping all leading `'Speaker:'` prefixes inside `text`."""
    is_en = locale == 'en-US'
    dspec: ShotDialogueSpec | None = getattr(shot, 'dialogueSpec', None)
    if dspec is None and getattr(shot, 'dialogue', None):
        dspec = parse_structured_dialogue_cell(shot.dialogue)
    if dspec is None or not (dspec.line or '').strip():
        return ()

    all_char_names = [
        str(a.name).strip()
        for a in assets_by_key.values()
        if getattr(a, 'kind', None) == 'character' and getattr(a, 'name', None)
    ]
    char_by_norm_name: dict[str, Any] = {}
    for a in assets_by_key.values():
        if getattr(a, 'kind', None) == 'character' and getattr(a, 'name', None):
            nm = str(a.name).strip()
            char_by_norm_name[nm.lower()] = a
            for sp in re.split(r'[·・\s]+', nm):
                if len(sp.strip()) >= 2:
                    char_by_norm_name.setdefault(sp.strip().lower(), a)

    known_keys = tuple(assets_by_key.keys())
    primary_key = (
        strip_at_prefix(dspec.speakerRef or '', known_keys)
        if dspec.speakerRef
        else strip_at_prefix(getattr(shot, 'speakerKey', None) or '', known_keys)
    )
    if primary_key.startswith('unregistered:'):
        primary_asset = None
        primary_name = primary_key.partition(':')[2].strip()
    else:
        primary_asset = assets_by_key.get(primary_key) if primary_key else None
        primary_name = (
            str(primary_asset.name).strip()
            if primary_asset is not None
            else clean_and_expand_prose(dspec.speakerLabel or '', assets_by_key, locale=locale)
        )
    if not primary_name:
        primary_name = 'Speaker' if is_en else '说话人'

    primary_tone = clean_and_expand_prose(dspec.emotionTone or '', assets_by_key, locale=locale) or None
    expanded_raw = resolve_at_entity_tokens(dspec.line.strip(), assets_by_key, locale=locale)

    raw_segments = (
        [seg.strip() for seg in expanded_raw.split(' / ') if seg.strip()]
        if ' / ' in expanded_raw
        else [expanded_raw]
    )
    turns: list[DialogueTurn] = []
    for seg in raw_segments:
        m_seg = re.match(
            r'^(?P<sp>[A-Za-z0-9_\u4e00-\u9fff·・]{1,20})(?:\s*[（(](?P<mod>[^()（）]{1,36})[）)])?\s*[:：]\s*(?P<txt>.+)$',
            seg,
        )
        if m_seg and len(raw_segments) > 1:
            t_sp_raw = m_seg.group('sp').strip()
            matched_char = char_by_norm_name.get(t_sp_raw.lower())
            t_key = matched_char.key if matched_char is not None else None
            t_name = str(matched_char.name).strip() if matched_char is not None else t_sp_raw
            t_mod = (m_seg.group('mod') or '').strip()
            t_mode: DialogueDeliveryMode = (
                'off_screen'
                if ('画外' in t_mod or 'off-screen' in t_mod.lower())
                else 'voiceover'
                if ('旁白' in t_mod or 'voiceover' in t_mod.lower())
                else dspec.deliveryMode
            )
            t_tone = clean_and_expand_prose(
                re.sub(r'(?:画外续|画外|旁白|续)', '', t_mod).strip(' ，,'),
                assets_by_key,
                locale=locale,
            ) or primary_tone
            pure_txt = strip_leading_speaker_prefix(m_seg.group('txt'), (*all_char_names, t_name, primary_name))
            if pure_txt:
                turns.append(
                    DialogueTurn(
                        speakerKey=t_key,
                        speakerName=t_name,
                        emotionTone=t_tone,
                        deliveryMode=t_mode,
                        offScreen=(t_mode != 'on_screen'),
                        isContinuation=('续' in t_mod or dspec.isContinuation),
                        text=pure_txt,
                    )
                )
        else:
            pure_txt = strip_leading_speaker_prefix(seg, (*all_char_names, primary_name))
            if pure_txt:
                turns.append(
                    DialogueTurn(
                        speakerKey=primary_asset.key if primary_asset is not None else (primary_key or None),
                        speakerName=primary_name,
                        emotionTone=primary_tone,
                        deliveryMode=dspec.deliveryMode,
                        offScreen=(dspec.deliveryMode != 'on_screen'),
                        isContinuation=dspec.isContinuation,
                        text=pure_txt,
                    )
                )
    return tuple(turns)


def extract_pure_spoken_text(dialogue_spec: ShotDialogueSpec | None, fallback_dialogue: str | None) -> str:
    if dialogue_spec is not None and dialogue_spec.line.strip():
        raw = _INLINE_PAREN_RE.sub('', dialogue_spec.line).strip()
        speakers = (dialogue_spec.speakerLabel,) if dialogue_spec.speakerLabel else ()
        return strip_leading_speaker_prefix(raw, speakers)
    if not fallback_dialogue:
        return ''
    parsed = parse_structured_dialogue_cell(fallback_dialogue)
    if parsed is not None and parsed.line.strip():
        return parsed.line.strip()
    return strip_leading_speaker_prefix(_INLINE_PAREN_RE.sub('', fallback_dialogue).strip())


def count_spoken_units(pure_line: str) -> tuple[int, int]:
    """Return `(hanzi_count, english_word_count)` on pure spoken text."""
    if not pure_line:
        return 0, 0
    return len(_HANZI_RE.findall(pure_line)), len(_EN_WORD_RE.findall(pure_line))


def collect_shot_referenced_asset_keys(
    shot: Any,
    *,
    known_asset_keys: Iterable[str] = (),
) -> list[str]:
    """Return ordered distinct L2 asset keys referenced by `shot` (CJK-safe, excluding `@unregistered:*`)."""
    base_known = tuple(known_asset_keys)
    excluded = {
        norm
        for raw in (getattr(shot, 'excludedPropKeys', ()) or ())
        if (norm := strip_at_prefix(raw, base_known))
    }
    known_pool: set[str] = set(base_known) | excluded
    keys: list[str] = []

    def _add(raw: str | None):
        k = strip_at_prefix(raw, known_pool)
        if k and not k.startswith('unregistered:') and k not in keys:
            keys.append(k)
            known_pool.add(k)

    for sref in getattr(shot, 'subjectRefs', ()) or ():
        _add(sref.assetKey)
    for cref in getattr(shot, 'counterpartRefs', ()) or ():
        _add(cref)
    env_ref = getattr(shot, 'environmentRef', None)
    if env_ref is not None:
        _add(env_ref.assetKey)
    for pref in getattr(shot, 'propStateRefs', ()) or ():
        _add(pref.assetKey)
    dlg_spec = getattr(shot, 'dialogueSpec', None)
    if dlg_spec is not None and dlg_spec.speakerRef:
        _add(dlg_spec.speakerRef)
    for ck in getattr(shot, 'characterKeys', ()) or ():
        _add(ck)
    _add(getattr(shot, 'sceneKey', None))
    for pk in getattr(shot, 'propKeys', ()) or ():
        _add(pk)
    _add(getattr(shot, 'speakerKey', None))
    _add(getattr(shot, 'dominantSubjectKey', None))
    for move in getattr(shot, 'propTransitions', ()):
        _add(move.assetKey)
        _add(move.holderRef)
    ftag = getattr(shot, 'foreshadowingTag', None)
    if ftag is not None and getattr(ftag, 'assetKey', None):
        _add(ftag.assetKey)

    for field_txt in (
        getattr(shot, 'firstFrame', None),
        getattr(shot, 'actionAndLanding', None),
        getattr(shot, 'shotProse', None),
        getattr(shot, 'clipSceneBlocking', None),
        getattr(shot, 'blockingPosition', None),
        getattr(shot, 'facingDirection', None),
        getattr(shot, 'lighting', None),
        getattr(shot, 'cameraMove', None),
    ):
        if field_txt:
            for tok in scan_at_entity_keys(field_txt, known_pool):
                _add(tok)
    return [key for key in keys if key not in excluded]


def mentions_character_name(text: str, name: str) -> bool:
    return bool(name and re.search(rf'(?<![A-Za-z0-9_]){re.escape(name)}(?![A-Za-z0-9_])', text, re.IGNORECASE))


def resolve_shot_frame_presence(
    shot: Any,
    participating_char_keys: Iterable[str],
    assets_by_key: Mapping[str, Any],
) -> tuple[tuple[str, ...], tuple[str, ...]]:
    """Partition `participating_char_keys` into `(in_frame_keys, off_frame_keys)` for `shot`."""
    known_keys = tuple(assets_by_key.keys())
    in_frame: list[str] = []
    for sref in getattr(shot, 'subjectRefs', ()) or ():
        k = strip_at_prefix(sref.assetKey, known_keys)
        if k in assets_by_key and getattr(assets_by_key[k], 'kind', None) == 'character' and k not in in_frame:
            in_frame.append(k)
    for cref in getattr(shot, 'counterpartRefs', ()) or ():
        k = strip_at_prefix(cref, known_keys)
        if k in assets_by_key and getattr(assets_by_key[k], 'kind', None) == 'character' and k not in in_frame:
            in_frame.append(k)

    dspec: ShotDialogueSpec | None = getattr(shot, 'dialogueSpec', None)
    off_speaker_key = ''
    if dspec is not None and dspec.deliveryMode in {'off_screen', 'voiceover'} and dspec.speakerRef:
        off_speaker_key = strip_at_prefix(dspec.speakerRef, known_keys)

    ff_raw = (getattr(shot, 'firstFrame', None) or getattr(shot, 'visualPrompt', None) or '').strip()
    frame_keys = {strip_at_prefix(tok, assets_by_key) for tok in scan_at_entity_keys(ff_raw, assets_by_key)}

    def mentioned_in_frame(ck: str) -> bool:
        return ck in frame_keys or mentions_character_name(ff_raw, str(assets_by_key[ck].name))

    if not in_frame:
        cast = {strip_at_prefix(c, known_keys) for c in (getattr(shot, 'characterKeys', ()) or ())}
        for ck in participating_char_keys:
            if getattr(assets_by_key.get(ck), 'kind', None) != 'character':
                continue
            if (ck in cast and ck != off_speaker_key) or mentioned_in_frame(ck):
                in_frame.append(ck)

    if off_speaker_key and off_speaker_key in in_frame:
        explicitly_in_subj = any(strip_at_prefix(sr.assetKey, known_keys) == off_speaker_key for sr in (getattr(shot, 'subjectRefs', ()) or ()))
        if not explicitly_in_subj and not mentioned_in_frame(off_speaker_key):
            in_frame.remove(off_speaker_key)

    off_frame = [
        ck for ck in participating_char_keys
        if ck not in in_frame and ck in assets_by_key and getattr(assets_by_key[ck], 'kind', None) == 'character'
    ]
    return tuple(in_frame), tuple(off_frame)


_STATIC_CAMERA_TERMS = frozenset(
    {'', '固定', '锁机位', '固定机位', '静止', '定机', 'static', 'fixed', 'fixed camera', 'locked', 'lock-off', 'none'}
)
_COMPOUND_CAMERA_RE = re.compile(
    r'(?:推.*(?:摇|移|绕|跟)|拉.*(?:摇|移|绕|升)|跟.*(?:摇|推|绕|切焦|移焦)|环绕.*(?:推|拉|升)|摇.*(?:推|拉|移焦)|'
    r'\b(?:push|dolly|track|pan|tilt|crane|orbit)\b.*\b(?:then|while|and)\b.*\b(?:push|dolly|track|pan|tilt|crane|orbit|rack\s+focus)\b)',
    re.IGNORECASE,
)


def infer_camera_movement_kind(shot: Any) -> CameraMovementKind:
    """Return explicit `shot.cameraMovementKind` or infer `static | single | compound` from `cameraMove`."""
    explicit = getattr(shot, 'cameraMovementKind', None)
    if explicit in {'static', 'single', 'compound'}:
        return explicit
    raw = (getattr(shot, 'cameraMove', None) or '').strip()
    if not raw or raw.rstrip('。.').lower() in _STATIC_CAMERA_TERMS:
        return 'static'
    if _COMPOUND_CAMERA_RE.search(raw) or len([p for p in re.split(r'[，,；;→]+', raw) if p.strip()]) >= 3:
        return 'compound'
    return 'single'


def infer_shot_tension_intensity(shot: Any, segment: L3Segment | None = None) -> int:
    """Return explicit `shot.tensionIntensity` (`1..10`) or derive a sensible baseline from `segmentArchetype` / `L3Segment.function`."""
    explicit = getattr(shot, 'tensionIntensity', None)
    if isinstance(explicit, int) and 1 <= explicit <= 10:
        return explicit
    arch = getattr(shot, 'segmentArchetype', None) or (getattr(segment, 'segmentArchetype', None) if segment is not None else None)
    if arch == 'climax':
        return 9
    if arch == 'suspense':
        return 7
    if arch == 'clash':
        return 6
    if arch == 'establish':
        return 3
    fn = getattr(segment, 'function', None) if segment is not None else None
    if fn in {'反转', '收尾钩', 'reversal', 'cliffhanger'}:
        return 8
    if fn in {'钩子', '升级', 'hook', 'escalation'}:
        return 7
    if fn in {'冲突', 'conflict'}:
        return 6
    if fn in {'铺垫', 'setup'}:
        return 3
    return 6


CHINESE_CHARS_PER_SECOND = 3.5
ENGLISH_WORDS_PER_SECOND = 2.5


def estimate_dialogue_duration_ms(dialogue: str) -> int:
    """Estimate spoken dialogue duration at natural short-drama delivery (3.5 CJK chars/s, 2.5 Latin words/s)."""
    cleaned = (dialogue or '').strip()
    if not cleaned:
        return 0
    cjk_chars = len(_CJK_OR_DIGIT_RE.findall(cleaned))
    latin_words = len(_LATIN_WORD_RE.findall(cleaned))
    if cjk_chars == 0 and latin_words == 0:
        return 0
    seconds = (cjk_chars / CHINESE_CHARS_PER_SECOND) + (latin_words / ENGLISH_WORDS_PER_SECOND)
    return max(1, math.ceil(seconds * 1000))


def extract_shot_dialogue(shot: Shot) -> str:
    """Return explicit shot.dialogue, or infer spoken lines from structured shot text when clearly tagged."""
    if shot.dialogueSpec is not None and shot.dialogueSpec.line.strip():
        return strip_leading_speaker_prefix(
            shot.dialogueSpec.line.strip(),
            (shot.dialogueSpec.speakerLabel,) if shot.dialogueSpec.speakerLabel else (),
        )
    if shot.dialogue is not None:
        return shot.dialogue.strip()
    lines: list[str] = []
    for raw in shot.text.splitlines():
        line = raw.strip()
        if not line or line.startswith(('△', '▲', '【', '[')):
            continue
        tagged = _DIALOGUE_TAG_RE.match(line)
        if tagged:
            body = tagged.group(1).strip().strip('“”"\'')
            if body and body not in {'无', '（无）', '(无)', 'None', 'none', '—', '-'}:
                lines.append(body)
            continue
        if _META_PREFIX_RE.match(line) or re.match(r'^https?://', line, re.IGNORECASE):
            continue
        speaker_match = _SPEAKER_LINE_RE.match(line)
        if speaker_match:
            body = speaker_match.group(2).strip().strip('“”"\'')
            if body:
                lines.append(body)
    return ' '.join(lines).strip()

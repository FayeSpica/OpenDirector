"""Stage 1 · Short-Drama Asset & Visual-State Registry.

Single canonical domain registry for characters, scenes, and props, named visual
states (`@实体名-状态态` / `@Entity-State`), CJK-safe `@ID` resolution, post-expansion
entity mention deduplication, direct aspect-ratio inheritance for anchor specs,
and `@ID@vN` blast-radius tracking.
"""
from __future__ import annotations

from collections.abc import Iterable, Mapping, Sequence
from functools import lru_cache
import math
import re
from typing import Any, Literal
from uuid import UUID

from pydantic import Field, model_serializer, model_validator

from .assets import AssetRef
from .base import Contract, Identifier, digest
from .canvas import CanvasItem
from .generation import VoiceSelection
from .project import ProjectSnapshot

StoryboardMode = Literal['text_only', 'workbench_workflow', 'progressive_workflow']
StoryboardParseMode = Literal['auto', 'llm', 'rule']
StoryboardBreakdownEngine = Literal['llm', 'rule_fallback', 'rule']
DramaLocale = Literal['zh-CN', 'en-US']
DramaAspectRatio = Literal['9:16', '16:9', '1:1', '4:3', '3:4']

ASPECT_DIMENSIONS: dict[str, tuple[int, int]] = {
    '9:16': (1080, 1920),
    '16:9': (1920, 1080),
    '1:1': (1080, 1080),
    '4:3': (1440, 1080),
    '3:4': (1080, 1440),
}

DRAMA_CREATION_COPY: dict[DramaLocale, dict[str, str]] = {
    'zh-CN': {
        'default_drama_title': '短剧分镜',
        'default_scene_title': '第一场',
        'main_scene_name': '主场景',
        'static_camera': '固定',
        'char_consistency_suffix': '{name}，保持五官、发型与服装跨镜头一致。',
        'scene_consistency_suffix': '{name}，环境空间布局、色调与光影连戏一致。',
        'prop_consistency_suffix': '{name}，外观材质与细节跨镜头一致。',
        'overview_no_props': '共 {scenes} 场、{shots} 镜（预计 {seconds} 秒），提取 {chars} 名角色、{scene_assets} 个场景。',
        'overview_with_props': '共 {scenes} 场、{shots} 镜（预计 {seconds} 秒），提取 {chars} 名角色、{scene_assets} 个场景、{props} 件关键道具。',
        'style_summary': '画幅：{ratio} · 风格：{preset}',
        'char_anchor_prompt': '角色定妆：{name}',
        'char_anchor_title': '{name} · 定妆设定图',
        'scene_anchor_prefix': '场景空镜设定（无人纯环境）：{name}',
        'prop_anchor_prefix': '核心道具设定：{name}',
        'scene_tag': '场景：{name}',
        'cast_tag': '出场人物：{names}',
        'cast_sep': '、',
        'clean_frame_suffix': '画面纯净无字幕文字、无水印',
        'first_frame_title': '{number} · 首帧',
        'first_frame_packed_title': '{number} · 首帧 ({count}镜)',
        'video_title': '{number} · 视频',
        'video_packed_title': '{number} · 视频 ({count}镜)',
        'audio_title': '{number} · 配音',
        'sfx_prompt': '环境音/音效：{cue}',
        'framing_prefix': '景别：{value}',
        'visual_prefix': '画面：{value}',
        'dialogue_prefix': '对白：{value}',
        'speaker_sep': '：',
        'sound_prefix': '声音：{value}',
        'default_performer': '人物',
        'fallback_visual': '{actor}在{scene}中的表演画面',
        'visual_track_title': '画面轨',
        'dialogue_track_title': '配音轨',
        'overflow_dialogue_track_title': '配音补充轨',
        'clip_video_suffix': '{number} 视频',
        'clip_frame_suffix': '{number} 首帧',
        'clip_audio_suffix': '{number} 配音',
    },
    'en-US': {
        'default_drama_title': 'Short Drama Storyboard',
        'default_scene_title': 'Scene 1',
        'main_scene_name': 'Main Location',
        'static_camera': 'Static',
        'char_consistency_suffix': '{name}, consistent facial features, hairstyle, and wardrobe across shots.',
        'scene_consistency_suffix': '{name}, consistent spatial layout, color palette, and lighting continuity.',
        'prop_consistency_suffix': '{name}, consistent material texture and physical details across shots.',
        'overview_no_props': '{scenes} scene(s), {shots} shot(s) (~{seconds}s); {chars} character(s) and {scene_assets} location(s).',
        'overview_with_props': '{scenes} scene(s), {shots} shot(s) (~{seconds}s); {chars} character(s), {scene_assets} location(s), and {props} key prop(s).',
        'style_summary': 'Aspect Ratio: {ratio} · Style: {preset}',
        'char_anchor_prompt': 'Character turnaround sheet: {name}',
        'char_anchor_title': '{name} · Character Sheet',
        'scene_anchor_prefix': 'Establishing empty location (no people): {name}',
        'prop_anchor_prefix': 'Key prop reference: {name}',
        'scene_tag': 'Location: {name}',
        'cast_tag': 'Characters: {names}',
        'cast_sep': ', ',
        'clean_frame_suffix': 'Clean cinematic frame without subtitles, text overlays, or watermarks',
        'first_frame_title': '{number} · First Frame',
        'first_frame_packed_title': '{number} · First Frame ({count} shots)',
        'video_title': '{number} · Video',
        'video_packed_title': '{number} · Video ({count} shots)',
        'audio_title': '{number} · Dialogue',
        'sfx_prompt': 'Ambience / SFX: {cue}',
        'framing_prefix': 'Framing: {value}',
        'visual_prefix': 'Visual: {value}',
        'dialogue_prefix': 'Dialogue: {value}',
        'speaker_sep': ': ',
        'sound_prefix': 'Sound: {value}',
        'default_performer': 'Performer',
        'fallback_visual': '{actor} performing in {scene}',
        'visual_track_title': 'Visual Track',
        'dialogue_track_title': 'Dialogue Track',
        'overflow_dialogue_track_title': 'Dialogue Overflow Track',
        'clip_video_suffix': '{number} Video',
        'clip_frame_suffix': '{number} First Frame',
        'clip_audio_suffix': '{number} Dialogue',
    },
}

BANNED_VAGUE_STYLE_WORDS: tuple[str, ...] = (
    '高级感',
    '大片感',
    '氛围感拉满',
    '电影感拉满',
    '极致质感',
    '史诗感',
)

CLEAN_ROOM_PROMPT_META_WORDS: tuple[str, ...] = (
    '3s钩子',
    '冲突升级',
    '项目宪法',
    '节奏骨架',
    '叙事结构',
    '情绪顶点',
    '观看意图',
    '降级方案',
    '节拍表',
    '收尾钩',
    '知情差',
    '正反打',
    '观众以为',
    '观众先知',
    '观众晚知',
    '为了强化',
    '为了凸显',
    '营造悲伤',
    '营造紧张',
    '营造氛围',
    '钩子',
    '铺垫',
    '反转',
    '伏笔埋设',
    '伏笔回收',
    '情绪曲线',
    '张力强度',
    '视觉母题极性',
    'tensionIntensity',
    'segmentArchetype',
    'foreshadowingTag',
    'visualMotifPolarity',
    'cameraMovementKind',
    'L1',
)

_CLEAN_ROOM_META_REPLACEMENTS: tuple[tuple[str, str], ...] = (
    ('3s钩子', '开场动作'),
    ('冲突升级', '对峙推进'),
    ('项目宪法', '画面规范'),
    ('节奏骨架', '动作节奏'),
    ('叙事结构', '场面调度'),
    ('情绪顶点', '动作高点'),
    ('观看意图', '画面重心'),
    ('降级方案', '备选构图'),
    ('节拍表', '动作序列'),
    ('收尾钩', '结尾定格'),
    ('知情差', '视线错位'),
    ('正反打', '双人交替构图'),
    ('观众以为', '画面初态呈现'),
    ('观众先知', '前景可见细节'),
    ('观众晚知', '局部遮挡构图'),
    ('为了强化', '突出'),
    ('为了凸显', '聚焦'),
    ('营造悲伤', '低色温静谧光影'),
    ('营造紧张', '局促近景与冷硬侧光'),
    ('营造氛围', '环境实景光影'),
    ('伏笔埋设', '日常动作细节'),
    ('伏笔回收', '关键动作落点'),
    ('情绪曲线', '动作推进'),
    ('张力强度', '动作力度'),
    ('视觉母题极性', '画面材质对比'),
    ('tensionIntensity', ''),
    ('segmentArchetype', ''),
    ('foreshadowingTag', ''),
    ('visualMotifPolarity', ''),
    ('cameraMovementKind', ''),
    ('钩子', '抓眼细节'),
    ('铺垫', '起始状态'),
    ('反转', '神态突变'),
    ('L1', ''),
)

_CLEAN_ROOM_VAGUE_MOTION_RE = re.compile(
    r'(?P<pre>^|[，。；：、\s(（])(?P<adv>缓|急|微|慢)?(?P<verb>推镜头|拉镜头|移动镜头|运镜移动)(?=$|[，。；：、\s)）])'
)

STYLE_PHOTOGRAPHIC_TERMS: dict[str, tuple[str, ...]] = {
    'none': ('符合剧本的光影', '清晰主体层次', '连贯动作'),
    'custom': ('符合剧本的光影', '清晰主体层次', '连贯动作'),
    'urban-realistic': ('35mm浅景深', '冷暖双色温实景光', '真实肤质毛孔肌理', '低饱和高反差'),
    'cinematic-realistic': ('35mm浅景深', '冷暖双色温实景光', '真实肤质毛孔肌理', '低饱和高反差'),
    'ancient-film': ('柔雾侧逆体积光', '丝绸木石自然肌理', '烛火暖金与青灰暗部对比', '古典对称纵深构图'),
    'animation': ('动画造型', '清晰轮廓', '统一色彩'),
    'anime-2d': ('清晰赛璐璐线稿', '明暗二分色块硬光', '发丝轮廓逆光高光', '高透视剧场背景'),
    'period-nostalgic': ('暖金胶片微颗粒', '钨丝灯柔和高光晕染', '旧木器与织物做旧肌理', '50mm自然透视'),
    'suspense-noir': ('低调侧逆硬光', '冷青暗部配局部暖点光源', '潮湿反光材质高光', '紧凑压迫近景构图'),
    'cinematic-noir': ('低调侧逆硬光', '冷青暗部配局部暖点光源', '潮湿反光材质高光', '紧凑压迫近景构图'),
}

STYLE_PHOTOGRAPHIC_TERMS_EN: dict[str, tuple[str, ...]] = {
    'none': ('script-faithful lighting', 'clear subject depth', 'natural motion continuity'),
    'custom': ('script-faithful lighting', 'clear subject depth', 'natural motion continuity'),
    'urban-realistic': ('35mm shallow DOF', 'warm-cool practical contrast', 'natural skin texture', 'desaturated crisp contrast'),
    'cinematic-realistic': ('35mm shallow DOF', 'warm-cool practical contrast', 'natural skin texture', 'desaturated crisp contrast'),
    'ancient-film': ('volumetric backlight mist', 'raw silk & timber grain', 'candlelight vs cool shadow', 'deep axial framing'),
    'animation': ('animated forms', 'clear silhouettes', 'consistent colors'),
    'anime-2d': ('clean cel linework', 'two-tone cel shadow', 'rim-lit hair highlights', 'painterly depth planes'),
    'period-nostalgic': ('35mm warm film grain', 'soft tungsten halation', 'aged wood & fabric patina', '50mm natural perspective'),
    'suspense-noir': ('low-key chiaroscuro', 'cyan shadow vs warm practicals', 'wet specular reflections', 'tight claustrophobic framing'),
    'cinematic-noir': ('low-key chiaroscuro', 'cyan shadow vs warm practicals', 'wet specular reflections', 'tight claustrophobic framing'),
}

_PURE_CJK_RE = re.compile(r'[\u4e00-\u9fff\u3400-\u4dbf\u3040-\u30ff]')
_LATIN_WORD_RE = re.compile(
    r"[A-Za-z\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u00FF]+(?:['’][A-Za-z\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u00FF]+)*"
)
_SHOT_ID_PARTS_RE = re.compile(
    r'^(?P<ep>\d+)-(?P<sc>\d+)-(?P<num>\d+)(?P<patch>[a-zA-Z][a-zA-Z0-9]*)?$'
)
_SEG_ID_PARTS_RE = re.compile(
    r'^(?P<ep>\d+)-(?P<sc>\d+)-seg(?P<num>\d+)(?P<patch>[a-zA-Z][a-zA-Z0-9]*)?$'
)
_ASCII_AT_ID_RE = re.compile(
    r'@(?:unregistered:[^\s,，。；;：:、()（）【】\[\]"\'“”‘’]+|[A-Za-z][A-Za-z0-9_]*(?:-[A-Za-z0-9_]+)*(?:@[vV]\d+)?)'
)
_RANGE_SELECTOR_STATE_KEY_RE = re.compile(
    r'^(?:\d+-\d+(?:-\d+[a-zA-Z0-9]*)?(?:\+|\.\.\d+-\d+(?:-\d+[a-zA-Z0-9]*)?)?)$'
)
_INTERNAL_ENTITY_BASE_RE = re.compile(r'^(?:char|scene|prop)_\d+$', re.IGNORECASE)
_COMPOUND_DUP_ENTITY_KEY_RE = re.compile(
    r'^(?:char|scene|prop)_\d+_(?P<inner>(?:char|scene|prop)_\d+)(?:_(?P<state>[A-Za-z0-9\u4e00-\u9fff-]+))?$',
    re.IGNORECASE,
)
_ENTITY_REV_SUFFIX_RE = re.compile(r'@[vV]?(?P<rev>\d+)$')
_ENTITY_REV_TOKEN_RE = re.compile(r'@[vV]?(?P<rev>\d+)(?=$|[:\-])')
_DEFAULT_STATE_SUFFIX_RE = re.compile(r'-(?:常态|默认|default|normal)$', re.IGNORECASE)
_CJK_STATE_TAIL_RE = re.compile(r'^(?P<base>[A-Za-z][A-Za-z0-9_-]*?)-(?P<st>[\u4e00-\u9fff]{1,8}态)$')
_FUTURE_STATE_SPOILER_CLAUSE_RE = re.compile(
    r'^(?:'
    r'后段|后期|随后|稍后|之后|后续|最后|末尾|终段|临近结尾|片尾|次日|不久后|接下来|'
    r'[^\s，,；;。]{0,8}(?:钟声后|摔倒后|被摘下后|丢弃后|打翻后|启动后|爆发后|变身后)|'
    r'(?:later|afterwards?|subsequently|eventually|in\s+the\s+second\s+half|towards?\s+the\s+end|'
    r'after\s+(?:falling|midnight|removing|dropping))\b'
    r')',
    re.IGNORECASE,
)
_FUTURE_STATE_MODAL_RE = re.compile(
    r'(?:可转(?:为|成)?|将会|稍后会|后段将|\bwill\s+(?:later|eventually|turn|become)\b)',
    re.IGNORECASE,
)
_NON_DIEGETIC_MUSIC_INLINE_RE = re.compile(
    r'(?:(?:压在|盖过|伴随|配合|融入|配以|衬托在)?\s*(?:背景)?(?:音乐|配乐|BGM)(?:上|中|里|骤停|渐强|渐弱|起|停|淡出|淡入|铺底|声)?|'
    r'(?:background\s+music|musical\s+score|soundtrack|\bBGM\b)\s*(?:swells?|drops?|stops?|fades?|cuts?|plays?)?)',
    re.IGNORECASE,
)
_BURNED_IN_TEXT_CLAUSE_RE = re.compile(
    r'(?:'
    r'(?:时间|人物|片头|片尾|集数)?字幕条?(?:贴出|打出|浮现|显示|弹出)(?:身份|姓名)?\s*[：:]\s*[^；;。！？]*|'
    r'\b(?:captions?|subtitles?|title card|lower third)(?:\s+(?:appears?|reads?))?\s*:\s*[^.;!?]*|'
    r'(?:画面(?:左侧|右侧|居中|中央|上方|下方|底部|顶部|左下|右下|左上|右上)?)?'
    r'(?:弹出|压上|浮现|叠入|叠加|打出|出现|显示)[^，,；;。]*?(?:字幕条?|花字|角标|文字条|标题卡)|'
    r'(?:时间|人物|片头|片尾|集数)?(?:字幕条?|花字|角标)(?:贴出(?:身份|姓名)?|定格|弹出|浮现|淡出|淡入|显现|停留|音效[^，,；;。]*)|'
    r'(?:画面)?(?:底部|下方|顶部|上方)?字幕条?留白|字幕音效[^，,；;。]*|'
    r'\b(?:blank|reserved?) (?:space|area) for (?:the )?(?:subtitles?|captions?)\b|'
    r'\b(?:burned[- ]in\s+subtitles?|subtitles?\s+(?:pop|appear|freeze|fade)|'
    r'title\s+card\s+(?:pops?|appears?|fades?)|text\s+overlay\s+(?:pops?|appears?|freezes?)|lower\s+third)\b[^,.;]*'
    r')',
    re.IGNORECASE,
)


_SCENE_PREFIX_STRIP_RE = re.compile(
    r'^(?:'
    r'(?:第\s*[0-9一二三四五六七八九十百]+\s*场|场(?:次)?\s*[0-9一二三四五六七八九十百]+(?:-[0-9]+)?|Scene\s+\d+(?:-\d+)?|\d+-\d+)'
    r'(?:\s*[-·—:：、]\s*|\s+)'
    r')+'
    r'(?:(?:内/外|外/内|内外|内景|外景|内|外|日景|夜景|日|夜|晨|昏|清晨|傍晚|深夜|黄昏|'
    r'INT\.?/?EXT\.?|EXT\.?/?INT\.?|INT\.?|EXT\.?|DAY|NIGHT)(?:\s*[-·—:：、]\s*|\s+))*',
    re.IGNORECASE,
)
_STATE_FILLER_PREFIX_RE = re.compile(
    r'^(?:身穿|穿着|身着|戴着|佩戴|手握|手持|拿着|抱着|处于|呈现|已被|已经|已|被|wearing|dressed\s+in|holding)\s*',
    re.IGNORECASE,
)
_DOUBLE_PLURAL_STUTTER_RE = re.compile(r'([\u4e00-\u9fff]{1,8}们)\s*们')


def clean_visual_entity_name(raw_name: str | None, *, kind: str = 'scene') -> str:
    """Return pure visual entity name stripped of screenplay scene-number/INT-EXT prefixes (e.g. `场 1-1 内 夜 大厅` -> `大厅`)."""
    cleaned = (raw_name or '').strip()
    if not cleaned:
        return ''
    if kind == 'scene':
        stripped = _SCENE_PREFIX_STRIP_RE.sub('', cleaned).strip(' -·—:：、')
        if stripped:
            return stripped
    return cleaned


def _compact_appearance_tag(raw_desc: str | None, *, locale: str = 'zh-CN', fallback: str = '') -> str:
    """Derive a concise concrete visual state tag from a visual description."""
    is_en = locale == 'en-US'
    raw = (raw_desc or '').strip()
    if not raw:
        return fallback
    first_clause = re.split(r'[；;。，,、]+', raw)[0].strip()
    first_clause = _STATE_FILLER_PREFIX_RE.sub('', first_clause).strip()
    if not first_clause:
        return fallback
    if is_en:
        words = [w for w in re.findall(r'[A-Za-z0-9]+', first_clause) if len(w) >= 2][:3]
        return '-'.join(words).lower() if words else fallback
    cjk_only = re.sub(r'[^\u4e00-\u9fff0-9A-Za-z]+', '', first_clause)
    if not cjk_only:
        return fallback
    if len(cjk_only) > 9:
        cjk_only = cjk_only[:8]
    cjk_only = cjk_only.rstrip('与和及的地得在把被向到中了于而但且或并对从将')
    if not cjk_only:
        return fallback
    if not cjk_only.endswith(('态', '场景')):
        cjk_only = f'{cjk_only}态'
    return cjk_only


def _range_selector_start_order(raw_key: str | None) -> tuple[int, int, int, str] | None:
    k = (raw_key or '').partition('..')[0].strip().removesuffix('+')
    scene = re.fullmatch(r'(\d+)-(\d+)', k)
    if scene:
        return (int(scene[1]), int(scene[2]), 0, '')
    return shot_order_tuple(k)


def resolve_state_effective_shot_map(plan: Any) -> dict[tuple[str, str], tuple[int, int, int, str]]:
    """Resolve causal `effectiveFromShotOrder` for every `(assetKey, stateKey)` across `plan`.

    Strict precedence:
    1) Explicit `asset.stateEffectiveShots[stateKey]` -> `shot_order_tuple`
    2) Shot/scene range key (`1-1-10+`, `1-2-03..1-2-09`, `1-2`)
    3) Earliest chronological shot in `plan.scenes` that explicitly binds `(assetKey, stateKey)`
    """
    eff_map: dict[tuple[str, str], tuple[int, int, int, str]] = {}
    assets = tuple(getattr(plan, 'assets', ()) or ())
    known_keys = tuple(a.key for a in assets if getattr(a, 'key', None))

    for asset in assets:
        akey = getattr(asset, 'key', '')
        if not akey:
            continue
        explicit_map = getattr(asset, 'stateEffectiveShots', None) or {}
        for sk, eff_sid in explicit_map.items():
            if not sk or sk.strip().lower() in _DEFAULT_STATE_KEYS:
                continue
            ord_t = _range_selector_start_order(eff_sid)
            if ord_t is not None:
                eff_map[(akey, sk.strip())] = ord_t

        kind = getattr(asset, 'kind', 'character')
        smap = (
            getattr(asset, 'stateOutfits', None)
            if kind == 'character'
            else getattr(asset, 'timeStates', None)
            if kind == 'scene'
            else getattr(asset, 'stateVariants', None)
        ) or {}
        for sk in smap:
            sk_s = str(sk).strip()
            if not sk_s or sk_s.lower() in _DEFAULT_STATE_KEYS or (akey, sk_s) in eff_map:
                continue
            ord_t = _range_selector_start_order(sk_s)
            if ord_t is not None:
                eff_map[(akey, sk_s)] = ord_t

    global_idx = 0
    for sc_idx, sc in enumerate(getattr(plan, 'scenes', ()) or (), 1):
        for sh_idx, sh in enumerate(getattr(sc, 'shots', ()) or (), 1):
            global_idx += 1
            sh_ord = shot_order_tuple(getattr(sh, 'number', ''), getattr(sc, 'sceneId', None)) or (1, sc_idx, sh_idx, '')
            refs: list[tuple[str, str | None]] = []
            for sr in getattr(sh, 'subjectRefs', ()) or ():
                ak, pst, _ = parse_entity_token(getattr(sr, 'assetKey', ''), known_keys=known_keys)
                refs.append((ak, getattr(sr, 'stateKey', None) or pst))
            env_r = getattr(sh, 'environmentRef', None)
            if env_r is not None:
                ak, pst, _ = parse_entity_token(getattr(env_r, 'assetKey', ''), known_keys=known_keys)
                refs.append((ak, getattr(env_r, 'stateKey', None) or pst))
            for pr in getattr(sh, 'propStateRefs', ()) or ():
                ak, pst, _ = parse_entity_token(getattr(pr, 'assetKey', ''), known_keys=known_keys)
                refs.append((ak, getattr(pr, 'stateKey', None) or pst))
            for ak, sk in refs:
                if not ak or not sk:
                    continue
                sk_s = sk.strip()
                if not sk_s or sk_s.lower() in _DEFAULT_STATE_KEYS:
                    continue
                pair = (ak, sk_s)
                if pair not in eff_map:
                    eff_map[pair] = sh_ord
    return eff_map


def normalize_drama_locale(locale: str | None) -> DramaLocale | None:
    if not locale:
        return None
    lower = locale.strip().lower()
    if lower.startswith('en'):
        return 'en-US'
    if lower.startswith('zh'):
        return 'zh-CN'
    return None


def infer_drama_locale(*samples: str | None, fallback: str | None = None) -> DramaLocale:
    combined = ' '.join(s for s in samples if s)
    cjk_count = len(_PURE_CJK_RE.findall(combined))
    latin_words = len(_LATIN_WORD_RE.findall(combined))
    if cjk_count > 0 and cjk_count * 2 >= latin_words:
        return 'zh-CN'
    if latin_words >= 3 and cjk_count == 0:
        return 'en-US'
    explicit = normalize_drama_locale(fallback)
    if explicit is not None:
        return explicit
    return 'en-US' if (latin_words > 0 and cjk_count == 0) else 'zh-CN'


def sanitize_clean_room_prompt(text: str) -> str:
    """Enforce clean-room generative prompt hygiene: zero directorial meta-jargon and zero naked camera-move verbs."""
    if not text:
        return ''
    cleaned = text

    def _rewrite_vague_motion(match: re.Match[str]) -> str:
        pre = match.group('pre')
        adv = match.group('adv') or '平稳'
        verb = match.group('verb')
        if verb == '推镜头':
            return f'{pre}机位由起幅{adv}推进至人物面部落幅'
        if verb == '拉镜头':
            return f'{pre}机位由局部起幅{adv}后拉至环境全景落幅'
        return f'{pre}机位随人物动线{adv}平移至落幅停稳'

    cleaned = _CLEAN_ROOM_VAGUE_MOTION_RE.sub(_rewrite_vague_motion, cleaned)
    for forbidden, safe in _CLEAN_ROOM_META_REPLACEMENTS:
        if forbidden in cleaned:
            cleaned = cleaned.replace(forbidden, safe)
    cleaned = re.sub(r'[ \t]{2,}', ' ', cleaned)
    cleaned = re.sub(r'\n{3,}', '\n\n', cleaned)
    return cleaned.strip()


def _clean_parsed_state(raw_state: str | None) -> str | None:
    if not raw_state:
        return None
    trimmed = _DEFAULT_STATE_SUFFIX_RE.sub('', raw_state.strip()).strip()
    if not trimmed or trimmed.lower() in _DEFAULT_STATE_KEYS:
        return None
    return trimmed


def parse_entity_token(
    raw_token: str | None,
    known_keys: Iterable[str] = (),
) -> tuple[str, str | None, int | None]:
    """Canonical structural parser for all entity mention forms:
    `@id`, `@id:state`, `@id@rev`, `@id@vN:state`, `@id@vN-state`, `@id-状态态`, and compound `prop_XX_prop_YY_<state>`.

    Returns `(canonical_asset_key, state_key, revision)`.
    """
    if not isinstance(raw_token, str):
        return '', None, None
    cleaned = raw_token.strip()
    while cleaned.startswith('@'):
        cleaned = cleaned[1:]
    if not cleaned:
        return '', None, None
    if cleaned.startswith('unregistered:'):
        return cleaned, None, None

    known_set = {k.strip() for k in known_keys if isinstance(k, str) and k.strip()}
    if cleaned in known_set:
        return cleaned, None, None

    state_key: str | None = None
    revision: int | None = None
    work = cleaned

    while True:
        m_rev = _ENTITY_REV_TOKEN_RE.search(work)
        if not m_rev:
            break
        if revision is None:
            revision = int(m_rev.group('rev'))
        work = f'{work[: m_rev.start()]}{work[m_rev.end() :]}'

    if ':' in work:
        base_part, _, st_part = work.partition(':')
        work = base_part.strip()
        state_key = _clean_parsed_state(st_part)

    if work in known_set:
        return work, state_key, revision

    m_rev_base = _ENTITY_REV_SUFFIX_RE.search(work)
    if m_rev_base:
        if revision is None:
            revision = int(m_rev_base.group('rev'))
        work = work[: m_rev_base.start()]

    if work in known_set:
        return work, state_key, revision

    if '-' in work:
        if known_set:
            for k in sorted(known_set, key=len, reverse=True):
                if work.startswith(f'{k}-'):
                    tail_st = _clean_parsed_state(work[len(k) + 1 :])
                    return k, (state_key or tail_st), revision
        base_h, _, tail_h = work.partition('-')
        if _INTERNAL_ENTITY_BASE_RE.match(base_h) and tail_h:
            return base_h, (state_key or _clean_parsed_state(tail_h)), revision
        m_cjk = _CJK_STATE_TAIL_RE.match(work)
        if m_cjk:
            return m_cjk.group('base'), (state_key or _clean_parsed_state(m_cjk.group('st'))), revision

    m_compound2 = _COMPOUND_DUP_ENTITY_KEY_RE.match(work)
    if m_compound2:
        inner_key = m_compound2.group('inner')
        inner_state = _clean_parsed_state(m_compound2.group('state'))
        if not known_set or inner_key in known_set or work not in known_set:
            return inner_key, (state_key or inner_state), revision

    return work, state_key, revision


def strip_at_prefix(raw_key: str | None, known_keys: Iterable[str] = ()) -> str:
    canonical_key, _, _ = parse_entity_token(raw_key, known_keys=known_keys)
    return canonical_key


def sanitize_visual_state_snapshot(text: str | None, *, locale: str = 'zh-CN') -> str:
    """Keep ONLY instantaneous visual appearance for a single state, stripping future-timeline spoiler clauses."""
    if not text:
        return ''
    cleaned = text.strip()
    if not cleaned:
        return ''
    major_parts = [p.strip() for p in re.split(r'[；;。]+', cleaned) if p.strip()]
    kept_major: list[str] = []
    for part in major_parts:
        if _FUTURE_STATE_SPOILER_CLAUSE_RE.match(part) or _FUTURE_STATE_MODAL_RE.search(part):
            continue
        sub_parts = [sp.strip() for sp in re.split(r'[，,]+', part) if sp.strip()]
        kept_sub = [
            sp
            for sp in sub_parts
            if not _FUTURE_STATE_SPOILER_CLAUSE_RE.match(sp) and not _FUTURE_STATE_MODAL_RE.search(sp)
        ]
        if kept_sub:
            joiner = ', ' if locale == 'en-US' else '，'
            kept_major.append(joiner.join(kept_sub))
    major_sep = '; ' if locale == 'en-US' else '；'
    return major_sep.join(kept_major).strip(' ，,；;。.')


def strip_burned_in_text_prose(text: str | None, *, locale: str = 'zh-CN') -> str:
    """Strip visual/action clauses instructing burned-in subtitles, title cards, or corner overlays."""
    if not text:
        return ''
    cleaned = _BURNED_IN_TEXT_CLAUSE_RE.sub('', text)
    cleaned = re.sub(r'[，,；;、]{2,}', '，' if locale != 'en-US' else ', ', cleaned)
    cleaned = re.sub(r'^[\s，,；;。.:：、]+', '', cleaned)
    cleaned = re.sub(r'[\s，,；;、]+([。.!?！？])', r'\1', cleaned)
    cleaned = re.sub(r'[ \t]{2,}', ' ', cleaned)
    return cleaned.strip(' ，,；;、')


def strip_non_diegetic_audio_and_subtitle_clauses(text: str | None, *, locale: str = 'zh-CN') -> str:
    """Strip non-diegetic music/BGM and burned-in subtitle/card mentions from diegetic audio cues."""
    if not text:
        return ''
    raw_clauses = [c.strip() for c in re.split(r'[，,；;。]+', text) if c.strip()]
    kept: list[str] = []
    for clause in raw_clauses:
        c = _BURNED_IN_TEXT_CLAUSE_RE.sub('', clause).strip(' ，,；;、')
        if not c:
            continue
        c = _NON_DIEGETIC_MUSIC_INLINE_RE.sub('', c).strip(' ，,；;、的在')
        if not c or c in {'下', '上', '中', '里', '时', '后', '前', '骤停', '渐强', '渐弱', '淡出', '淡入', '轻响'}:
            continue
        kept.append(c)
    sep = ', ' if locale == 'en-US' else '，'
    return sep.join(kept).strip(' ，,；;。.')


def ensure_at_prefix(raw_key: str | None) -> str:
    if not raw_key:
        return ''
    cleaned = raw_key.strip()
    return cleaned if cleaned.startswith('@') else f'@{cleaned}'


def format_mm_ss(duration_ms: int) -> str:
    """Format milliseconds as `MM:SS` (e.g. `149000` -> `'02:29'`)."""
    total_seconds = max(0, int(round(duration_ms / 1000.0)))
    minutes, seconds = divmod(total_seconds, 60)
    return f'{minutes:02d}:{seconds:02d}'


def compute_compile_clip_duration_ms(
    edit_duration_ms: int,
    *,
    min_clip_ms: int = 4000,
    max_clip_ms: int = 15000,
    supported_durations_sec: tuple[float, ...] | list[float] = (),
) -> int:
    """Clamp editing duration upward to the video model's legal clip duration range."""
    if min_clip_ms > max_clip_ms:
        raise ValueError(f'min_clip_ms ({min_clip_ms}) must not exceed max_clip_ms ({max_clip_ms})')
    clamped_ms = max(min_clip_ms, min(max_clip_ms, int(math.ceil(edit_duration_ms / 1000.0) * 1000)))
    if supported_durations_sec:
        legal_tiers_ms = sorted(
            {
                tier_ms
                for d in supported_durations_sec
                if float(d) > 0
                and min_clip_ms <= (tier_ms := int(round(float(d) * 1000))) <= max_clip_ms
            }
        )
        if not legal_tiers_ms:
            raise ValueError(
                f'No supported clip duration tier falls within [{min_clip_ms}, {max_clip_ms}] ms'
            )
        ge = [t for t in legal_tiers_ms if t >= max(edit_duration_ms, min_clip_ms)]
        return ge[0] if ge else legal_tiers_ms[-1]
    return clamped_ms


def _next_alpha_suffix(existing: set[str], base: str) -> str:
    for code in range(ord('a'), ord('z') + 1):
        cand = f'{base}{chr(code)}'
        if cand not in existing:
            return cand
    idx = 1
    while f'{base}z{idx}' in existing:
        idx += 1
    return f'{base}z{idx}'


def next_patch_shot_id(
    existing_shot_ids: list[str] | tuple[str, ...],
    after_shot_id: str | None,
    scene_id: str,
) -> str:
    """Generate a non-destructive patch shot ID (`1-1-06a`, `1-1-06b`) without renumbering existing shots."""
    used = {s.strip() for s in existing_shot_ids if s and s.strip()}
    if not after_shot_id or not after_shot_id.strip():
        base = f'{scene_id}-00'
        return _next_alpha_suffix(used, base)
    anchor = after_shot_id.strip()
    m = _SHOT_ID_PARTS_RE.match(anchor)
    if m:
        ep = m.group('ep')
        sc = m.group('sc')
        num = m.group('num')
        patch = m.group('patch') or ''
        stem = f'{ep}-{sc}-{num}'
        if not patch:
            return _next_alpha_suffix(used, stem)
        idx = 1
        while f'{anchor}{idx}' in used:
            idx += 1
        return f'{anchor}{idx}'
    return _next_alpha_suffix(used, anchor)


def next_patch_segment_id(
    existing_seg_ids: list[str] | tuple[str, ...],
    after_seg_id: str | None,
    scene_id: str,
) -> str:
    """Generate a non-destructive patch segment ID (`1-1-seg1a`, `1-1-seg1b`) when IDs are frozen."""
    used = {s.strip() for s in existing_seg_ids if s and s.strip()}
    if not after_seg_id or not after_seg_id.strip():
        return _next_alpha_suffix(used, f'{scene_id}-seg0')
    anchor = after_seg_id.strip()
    m = _SEG_ID_PARTS_RE.match(anchor)
    if m and not m.group('patch'):
        return _next_alpha_suffix(used, anchor)
    idx = 1
    while f'{anchor}{idx}' in used:
        idx += 1
    return f'{anchor}{idx}'


def shot_order_tuple(shot_id: str, scene_id: str | None = None) -> tuple[int, int, int, str] | None:
    label = (shot_id or '').strip()
    if scene_id and '-' not in label:
        label = f'{scene_id}-{label}'
    m = _SHOT_ID_PARTS_RE.match(label)
    if not m:
        return None
    ep = int(m.group('ep'))
    sc = int(m.group('sc'))
    num = int(m.group('num'))
    patch = m.group('patch') or ''
    return (ep, sc, num, patch)


def resolve_anchor_aspect_ratio(target_ratio: str, image_rules: dict | None) -> str | None:
    """Adapt an image/anchor spec directly to the storyboard's target `aspectRatio` (no 16:9 turnaround mismatch)."""
    if image_rules is None:
        return target_ratio
    outputs = image_rules.get('imageOutputs') or ()
    if not outputs or any(item.get('aspectRatio') == target_ratio for item in outputs):
        return target_ratio
    if any(item.get('aspectRatio') == 'auto' for item in outputs):
        return None
    tw, th = map(int, target_ratio.split(':'))
    target = tw / th
    numeric_ratios = [
        item['aspectRatio']
        for item in outputs
        if isinstance(item.get('aspectRatio'), str) and ':' in item['aspectRatio']
    ]
    if not numeric_ratios:
        return target_ratio

    def _dist(ratio: str) -> float:
        w, h = map(int, ratio.split(':'))
        return abs(math.log((w / h) / target))

    return min(numeric_ratios, key=_dist)


def build_cjk_safe_at_token_pattern(known_keys: Iterable[str] = ()) -> re.Pattern[str]:
    """Build a CJK-safe `@ID` regex supporting `@id`, `@id:state`, `@id@rev`, `@id@rev:state`, and `@id-状态态`
    without ever greedily swallowing trailing CJK prose.
    """
    sorted_known = sorted({k.strip() for k in known_keys if k and k.strip()}, key=len, reverse=True)
    state_suffix = (
        r'(?:@[vV]?\d+)?'
        r'(?:'
        r':[A-Za-z0-9_]+(?:-[A-Za-z0-9_]+|-[\u4e00-\u9fff]{1,6}态)?'
        r'|:[\u4e00-\u9fff]{1,6}态'
        r'|-[\u4e00-\u9fff]{1,6}态'
        r'|-[A-Za-z][A-Za-z0-9_]*'
        r')?'
        r'(?:@[vV]?\d+)?'
    )
    branches = [r'unregistered:[^\s,，。；;：:、()（）【】\[\]"\'“”‘’]+']
    if sorted_known:
        branches.extend(rf'{re.escape(k)}(?![A-Za-z0-9_]){state_suffix}' for k in sorted_known)
    branches.append(rf'(?:char|scene|prop)_[A-Za-z0-9_]+{state_suffix}')
    branches.append(
        rf'[A-Za-z][A-Za-z0-9_]*(?:-[A-Za-z0-9_]+)*{state_suffix}'
    )
    return re.compile(r'@{1,2}(?:%s)' % '|'.join(branches))


def scan_at_entity_keys(text: str | None, known_keys: Iterable[str] = ()) -> list[str]:
    """Extract referenced `@ID` tokens from prose without swallowing trailing CJK characters."""
    if not text:
        return []
    pattern = build_cjk_safe_at_token_pattern(known_keys)
    found: list[str] = []
    for match in pattern.finditer(text):
        raw = match.group(0)
        if raw not in found:
            found.append(raw)
    return found


def resolve_at_entity_tokens(
    text: str | None,
    assets_by_key: Mapping[str, Any],
    *,
    locale: str = 'zh-CN',
    fallback_unknown: bool = True,
) -> str:
    """Resolve all `@ID` / `@ID:state` / `@ID@rev` / `@ID-状态态` / `@unregistered:Name` tokens cleanly
    even when adjacent to CJK characters. When `fallback_unknown=False`, tokens outside `assets_by_key`
    are preserved verbatim instead of falling back to generic nouns.
    """
    if not text:
        return ''
    is_en = locale == 'en-US'
    known_keys = tuple(assets_by_key.keys())
    pattern = build_cjk_safe_at_token_pattern(known_keys)

    def _repl(match: re.Match[str]) -> str:
        raw = match.group(0)
        key, _, _ = parse_entity_token(raw, known_keys=known_keys)
        if key.startswith('unregistered:'):
            return key.partition(':')[2].strip()
        asset = assets_by_key.get(key)
        if asset is not None:
            raw_nm = str(getattr(asset, 'name', '') or key).strip()
            return clean_visual_entity_name(raw_nm, kind=str(getattr(asset, 'kind', 'character')))
        if not fallback_unknown:
            return raw
        lower = key.lower()
        if lower.startswith('char_'):
            return 'character' if is_en else '人物'
        if lower.startswith('scene_'):
            return 'location' if is_en else '现场'
        if lower.startswith('prop_'):
            return 'object' if is_en else '物品'
        return raw

    return pattern.sub(_repl, text)


def dedupe_expanded_entity_mentions(text: str | None, assets: Iterable[Any]) -> str:
    """Eliminate immediate duplicate name/alias/head-noun stutters produced when `@ID` was written next to an entity label."""
    if not text:
        return ''
    cleaned = text
    asset_list = [a for a in assets if getattr(a, 'name', None)]
    asset_list.sort(key=lambda a: len(str(a.name).strip()), reverse=True)

    for asset in asset_list:
        full_name = str(asset.name).strip()
        if not full_name:
            continue
        esc_full = re.escape(full_name)

        is_cjk_name = bool(_PURE_CJK_RE.search(full_name))
        tail_guard = '' if is_cjk_name else r'(?![A-Za-z0-9])'

        cleaned = re.sub(
            rf'(?<!@){esc_full}(?:\s+|[·・,，、]\s*){esc_full}{tail_guard}',
            full_name,
            cleaned,
        )
        if len(full_name) >= 2 and is_cjk_name:
            cleaned = re.sub(rf'(?<!@){esc_full}{esc_full}', full_name, cleaned)

        short_parts = [
            p.strip()
            for p in re.split(r'[·・\s]+', full_name)
            if len(p.strip()) >= 2 and p.strip() != full_name
        ]
        for sp in short_parts:
            esc_sp = re.escape(sp)
            cleaned = re.sub(
                rf'(?<!@){esc_full}(?:\s+|[·・,，、]\s*)?{esc_sp}{tail_guard}',
                full_name,
                cleaned,
            )
            cleaned = re.sub(
                rf'(?<!@)(?<![A-Za-z0-9·・]){esc_sp}(?:\s+|[·・,，、]\s*){esc_full}{tail_guard}',
                full_name,
                cleaned,
            )

        if _PURE_CJK_RE.search(full_name) and len(full_name) >= 3:
            max_suf = min(6, len(full_name) - 1)
            for suf_len in range(max_suf, 1, -1):
                suffix = full_name[-suf_len:]
                if not _PURE_CJK_RE.search(suffix):
                    continue
                esc_suf = re.escape(suffix)
                cleaned = re.sub(
                    rf'(?<!@){esc_full}\s+{esc_suf}',
                    full_name,
                    cleaned,
                )
            if len(full_name) >= 4:
                max_pre = min(6, len(full_name) - 1)
                for pre_len in range(max_pre, 2, -1):
                    prefix = full_name[:pre_len]
                    if not _PURE_CJK_RE.search(prefix):
                        continue
                    esc_pre = re.escape(prefix)
                    cleaned = re.sub(
                        rf'(?<!@){esc_full}\s+{esc_pre}',
                        full_name,
                        cleaned,
                    )
        elif ' ' in full_name:
            tail_word = full_name.rsplit(' ', 1)[-1].strip()
            if len(tail_word) >= 3:
                esc_tail = re.escape(tail_word)
                cleaned = re.sub(
                    rf'(?<!@)\b{esc_full}\s+{esc_tail}\b',
                    full_name,
                    cleaned,
                    flags=re.IGNORECASE,
                )

        if full_name.endswith('们'):
            cleaned = re.sub(rf'(?<!@){esc_full}\s*们', full_name, cleaned)

    cleaned = _DOUBLE_PLURAL_STUTTER_RE.sub(r'\1', cleaned)
    return re.sub(r'[ \t]{2,}', ' ', cleaned).strip()


def clean_and_expand_prose(
    text: str | None,
    assets_by_key: Mapping[str, Any],
    *,
    locale: str = 'zh-CN',
) -> str:
    """Resolve `@ID` tokens, deduplicate entity stutters, and enforce clean-room prompt hygiene in one deterministic pass."""
    if not text:
        return ''
    expanded = resolve_at_entity_tokens(text, assets_by_key, locale=locale)
    deduped = dedupe_expanded_entity_mentions(expanded, assets_by_key.values())
    cleaned = sanitize_clean_room_prompt(deduped)
    if locale != 'en-US':
        cleaned = re.sub(r'(?<=[\u4e00-\u9fff])\s+(?=[\u4e00-\u9fff])', '', cleaned)
    return cleaned


class L1Constitution(Contract):
    """Project-level constitution capped strictly at <= 300 characters."""

    aspectRatio: DramaAspectRatio = Field(
        default='9:16', description='Global aspect ratio constraint.'
    )
    minClipDurationSec: int = Field(
        default=4, ge=1, le=30, description='Minimum video model clip duration in seconds.'
    )
    maxClipDurationSec: int = Field(
        default=15, ge=2, le=60, description='Maximum video model clip duration in seconds.'
    )
    maxReferenceImages: int | None = Field(
        default=None, ge=0, exclude_if=lambda value: value is None,
        description='Reference image limit per clip, or unset when unknown.',
    )
    targetEpisodeDurationSec: int = Field(
        default=90, ge=0, le=3600, description='Target episode duration in seconds (0 = natural unlimited duration).'
    )
    visualToneTerms: tuple[str, ...] = Field(
        default=(), description='3 to 5 concrete photographic visual tone keywords.'
    )
    narrativeArc: str = Field(
        default='按剧本顺序与节奏呈现叙事节拍',
        max_length=120,
        description='Episode narrative arc blueprint.',
    )
    positiveNorms: str = Field(
        default='保持所选画风与主体连续性，画面无烧录字幕、水印或标志',
        max_length=160,
        description='Positive photographic norms without negative prompt bloat.',
    )
    visualMotifPolarity: str | None = Field(
        default=None,
        max_length=240,
        exclude_if=lambda value: value is None,
        description='Director-only filmable material/color/geometry contrast progression (excluded from video prompts).',
    )
    compiledText: str = Field(
        default='', max_length=300, description='Compiled 4-clause constitution text (<= 300 chars).'
    )

    @model_validator(mode='after')
    def ensure_compiled_under_limit(self):
        min_set = 'minClipDurationSec' in self.model_fields_set
        max_set = 'maxClipDurationSec' in self.model_fields_set
        if self.minClipDurationSec > self.maxClipDurationSec:
            if max_set and not min_set:
                object.__setattr__(self, 'minClipDurationSec', self.maxClipDurationSec)
            elif min_set and not max_set:
                object.__setattr__(self, 'maxClipDurationSec', self.minClipDurationSec)
            else:
                raise ValueError('minClipDurationSec must not exceed maxClipDurationSec')
        if not self.compiledText.strip():
            built = format_l1_constitution_text(
                aspect_ratio=self.aspectRatio,
                min_clip_sec=self.minClipDurationSec,
                max_clip_sec=self.maxClipDurationSec,
                max_reference_images=self.maxReferenceImages,
                target_ep_sec=self.targetEpisodeDurationSec,
                tone_terms=self.visualToneTerms,
                narrative_arc=self.narrativeArc,
                positive_norms=self.positiveNorms,
            )
            object.__setattr__(self, 'compiledText', built[:300])
        elif len(self.compiledText) > 300:
            object.__setattr__(self, 'compiledText', self.compiledText[:300])
        return self


def format_l1_constitution_text(
    *,
    aspect_ratio: str = '9:16',
    min_clip_sec: int = 4,
    max_clip_sec: int = 15,
    max_reference_images: int | None = None,
    target_ep_sec: int = 90,
    tone_terms: tuple[str, ...] = (),
    narrative_arc: str = '',
    positive_norms: str = '',
    locale: str = 'zh-CN',
) -> str:
    clean_terms = [
        t.strip()
        for t in tone_terms
        if t.strip() and not any(bad in t for bad in BANNED_VAGUE_STYLE_WORDS)
    ][:5]
    if locale == 'en-US':
        terms_str = ', '.join(clean_terms or STYLE_PHOTOGRAPHIC_TERMS_EN['none'])
        arc = narrative_arc.strip() or 'Follow the source sequence and pacing'
        norms = positive_norms.strip() or 'Keep the selected style and subject continuity without burned-in text or logos'
        target_label_en = 'natural' if target_ep_sec <= 0 else format_mm_ss(target_ep_sec * 1000)
        refs = f', up to {max_reference_images} reference images' if max_reference_images is not None else ''
        txt = (
            f'1) Bounds: {aspect_ratio}, model clip {min_clip_sec}-{max_clip_sec}s{refs}, target {target_label_en}.\n'
            f'2) Tone: {terms_str}.\n'
            f'3) Structure: {arc}.\n'
            f'4) Norms: {norms}.'
        )
        return txt[:300]

    terms_str = '、'.join(clean_terms or STYLE_PHOTOGRAPHIC_TERMS['none'])
    arc = narrative_arc.strip() or '按剧本顺序与节奏呈现叙事节拍'
    norms = positive_norms.strip() or '保持所选画风与主体连续性，画面无烧录字幕、水印或标志'
    target_label_zh = '自然时长' if target_ep_sec <= 0 else format_mm_ss(target_ep_sec * 1000)
    refs = f'，参考图最多{max_reference_images}张' if max_reference_images is not None else ''
    txt = (
        f'1) 硬约束：画幅{aspect_ratio}，模型单镜{min_clip_sec}-{max_clip_sec}s{refs}，目标集长{target_label_zh}。\n'
        f'2) 视觉基调：{terms_str}。\n'
        f'3) 叙事结构：{arc}。\n'
        f'4) 正向规范：{norms}。'
    )
    return txt[:300]


def build_l1_constitution(
    *,
    aspect_ratio: DramaAspectRatio = '9:16',
    style_preset: str = 'none',
    style_prompt: str = '',
    target_episode_duration_sec: int = 90,
    min_clip_sec: int = 4,
    max_clip_sec: int = 15,
    max_reference_images: int | None = None,
    locale: str = 'zh-CN',
) -> L1Constitution:
    preset_map = STYLE_PHOTOGRAPHIC_TERMS_EN if locale == 'en-US' else STYLE_PHOTOGRAPHIC_TERMS
    base_terms = list(preset_map.get(style_preset, preset_map['none']))
    if style_prompt.strip():
        for raw_tok in re.split(r'[，,；;、。.\n]+', style_prompt):
            tok = raw_tok.strip()
            if 2 <= len(tok) <= 18 and not any(bad in tok for bad in BANNED_VAGUE_STYLE_WORDS):
                if tok not in base_terms:
                    base_terms.insert(0, tok)
                if len(base_terms) >= 5:
                    break
    selected_terms = tuple(base_terms[:4])
    compiled = format_l1_constitution_text(
        aspect_ratio=aspect_ratio,
        min_clip_sec=min_clip_sec,
        max_clip_sec=max_clip_sec,
        max_reference_images=max_reference_images,
        target_ep_sec=target_episode_duration_sec,
        tone_terms=selected_terms,
        locale=locale,
    )
    return L1Constitution(
        aspectRatio=aspect_ratio,
        minClipDurationSec=min_clip_sec,
        maxClipDurationSec=max_clip_sec,
        maxReferenceImages=max_reference_images,
        targetEpisodeDurationSec=target_episode_duration_sec,
        visualToneTerms=selected_terms,
        narrativeArc=(
            'Follow the source sequence and pacing'
            if locale == 'en-US'
            else '按剧本顺序与节奏呈现叙事节拍'
        ),
        positiveNorms=(
            'Keep the selected style and subject continuity without burned-in text or logos'
            if locale == 'en-US'
            else '保持所选画风与主体连续性，画面无烧录字幕、水印或标志'
        ),
        compiledText=compiled,
    )


class DramaStyleSpec(Contract):
    aspectRatio: DramaAspectRatio = Field(
        default='9:16',
        description='Global output aspect ratio for anchors, first frames, and videos.',
    )
    stylePreset: Identifier = Field(
        default='cinematic-realistic',
        description='Selected visual style preset identifier.',
    )
    stylePrompt: str = Field(
        default='',
        max_length=2000,
        description='Shared visual style prompt prefix injected into asset, image, and video drafts.',
    )
    imageModelConfigId: UUID | None = Field(
        default=None,
        description='Optional default image model configuration ID.',
    )
    videoModelConfigId: UUID | None = Field(
        default=None,
        description='Optional default video model configuration ID.',
    )
    speechModelConfigId: UUID | None = Field(
        default=None,
        description='Optional default speech synthesis model configuration ID.',
    )
    progressivePlacement: bool = Field(
        default=False,
        exclude_if=lambda value: not value,
        description='When true, places progressive capability-packed clip drafts without redundant text cards.',
    )
    minClipDurationMs: int = Field(
        default=4000,
        ge=1000,
        le=30000,
        description='Minimum video model clip duration in milliseconds for compileClipDurationMs clamping.',
    )
    maxClipDurationMs: int = Field(
        default=15000,
        ge=2000,
        le=60000,
        description='Maximum video model clip duration in milliseconds.',
    )
    maxReferenceImages: int | None = Field(
        default=None, ge=0, exclude_if=lambda value: value is None,
        description='Reference image limit per clip, or unset when unknown.',
    )
    targetEpisodeDurationSec: int | None = Field(
        default=None,
        ge=0,
        le=3600,
        exclude_if=lambda value: value is None,
        description='Optional target episode runtime in seconds (0 means natural unlimited duration).',
    )

    @model_validator(mode='after')
    def validate_clip_duration_bounds(self):
        min_set = 'minClipDurationMs' in self.model_fields_set
        max_set = 'maxClipDurationMs' in self.model_fields_set
        if self.minClipDurationMs > self.maxClipDurationMs:
            if max_set and not min_set:
                object.__setattr__(self, 'minClipDurationMs', self.maxClipDurationMs)
            elif min_set and not max_set:
                object.__setattr__(self, 'maxClipDurationMs', self.minClipDurationMs)
            else:
                raise ValueError('minClipDurationMs must not exceed maxClipDurationMs')
        return self

    @model_serializer(mode='wrap')
    def _serialize_explicit_clip_bounds(self, handler):
        data = handler(self)
        if 'minClipDurationMs' not in self.model_fields_set:
            data.pop('minClipDurationMs', None)
        if 'maxClipDurationMs' not in self.model_fields_set:
            data.pop('maxClipDurationMs', None)
        return data

    def model_copy(self, *, update: Mapping[str, Any] | None = None, deep: bool = False):
        copied = super().model_copy(update=update, deep=deep)
        if update:
            if 'minClipDurationMs' not in copied.model_fields_set:
                object.__setattr__(copied, 'minClipDurationMs', 4000)
            if 'maxClipDurationMs' not in copied.model_fields_set:
                object.__setattr__(copied, 'maxClipDurationMs', 15000)
            copied.validate_clip_duration_bounds()
        return copied


class DramaAssetSpec(Contract):
    key: Identifier = Field(description='Stable drama-scoped asset key referenced by shots.')
    kind: Literal['character', 'scene', 'prop'] = Field(description='Drama asset category.')
    name: str = Field(min_length=1, max_length=255, pattern=r'\S', description='User-visible asset name.')
    description: str = Field(
        default='',
        max_length=10000,
        description='Visual consistency anchor description for appearance, wardrobe, or environment.',
    )
    existingSubjectItemId: UUID | None = Field(
        default=None,
        description='Optional existing subject canvas item ID to reuse.',
    )
    existingAsset: AssetRef | None = Field(
        default=None,
        description='Optional existing uploaded reference asset.',
    )
    preset: Literal['three-view', 'four-view', 'none'] = Field(
        default='three-view',
        description='Image turnaround preset used when creating a character or prop anchor draft.',
    )
    defaultVoiceName: str | None = Field(
        default=None,
        max_length=200,
        description='Optional default TTS voice identifier bound to a character subject.',
    )
    defaultVoiceSelection: VoiceSelection | None = Field(
        default=None,
        exclude_if=lambda value: value is None,
        description='Optional connection-scoped library voice selection preserving voice library identity.',
    )
    voicePrompt: str | None = Field(
        default=None,
        max_length=500,
        exclude_if=lambda value: value is None,
        description='Optional character voice timbre and delivery profile suggested by director breakdown.',
    )
    anchor: str = Field(
        default='',
        max_length=5000,
        exclude_if=lambda value: not value,
        description='Permanent L2 physical visual anchor without abstract personality traits.',
    )
    baseOutfit: str = Field(
        default='',
        max_length=2000,
        exclude_if=lambda value: not value,
        description='Default character wardrobe material and color.',
    )
    stateOutfits: dict[str, str] = Field(
        default_factory=dict,
        exclude_if=lambda value: not value,
        description='Scene/shot-range wardrobe state map (e.g. 1-2-03+: bare hands).',
    )
    externalizedTraits: tuple[str, ...] = Field(
        default=(),
        exclude_if=lambda value: not value,
        description='2-3 shootable externalized micro-behaviors.',
    )
    voiceProfile: str | None = Field(
        default=None,
        max_length=500,
        exclude_if=lambda value: value is None,
        description='L2 character vocal timbre and delivery profile.',
    )
    spatialTopology: str = Field(
        default='',
        max_length=2000,
        exclude_if=lambda value: not value,
        description='Fixed spatial topology of doors, windows, stairs, and furniture to prevent layout drift.',
    )
    timeStates: dict[str, str] = Field(
        default_factory=dict,
        exclude_if=lambda value: not value,
        description='Day/night/weather/lighting state variants for a scene.',
    )
    ownerRef: str | None = Field(
        default=None,
        max_length=120,
        exclude_if=lambda value: value is None,
        description='Optional @char_id owner reference for a key prop.',
    )
    appearingScenes: tuple[str, ...] = Field(
        default=(),
        exclude_if=lambda value: not value,
        description='Scene IDs where this key prop appears.',
    )
    stateVariants: dict[str, str] = Field(
        default_factory=dict,
        exclude_if=lambda value: not value,
        description='Shot-range state variants for a key prop.',
    )
    isPlotCritical: bool = Field(
        default=False,
        exclude_if=lambda value: not value,
        description='True when explicitly declared as a plot-critical, clue, or tracked prop.',
    )
    isEnsemble: bool = Field(
        default=False,
        exclude_if=lambda value: not value,
        description='True for recurring foreground group/ensemble visual roles requiring an ensemble anchor card.',
    )
    baseStateLabel: str = Field(
        default='',
        max_length=80,
        exclude_if=lambda value: not value,
        description='Concrete visible appearance label for the base state.',
    )
    stateEffectiveShots: dict[str, str] = Field(
        default_factory=dict,
        exclude_if=lambda value: not value,
        description='Causal shot ID where each non-base visual state first takes effect (状态变化即事件).',
    )
    visualForbidden: str = Field(
        default='',
        max_length=2000,
        exclude_if=lambda value: not value,
        description='Visual anti-drift taboo rules (kept in registry metadata, never dumped as negative prompt walls).',
    )
    revision: int = Field(
        default=1,
        ge=1,
        exclude_if=lambda value: value == 1,
        description='L2 asset revision aligned with SubjectDocument.revision.',
    )

    @model_validator(mode='before')
    @classmethod
    def normalize_state_inputs(cls, value: Any) -> Any:
        """Store all event selectors in stateEffectiveShots, including inline LLM state entries."""
        if not isinstance(value, dict):
            return value
        data = dict(value)
        if 'isEnsemble' in data or 'is_ensemble' in data:
            raw = data.pop('is_ensemble', None)
            data['isEnsemble'] = str(data.get('isEnsemble', raw)).strip().casefold() == 'true'
        alias = data.pop('effectiveFromShot', None)
        starts = dict(alias) if isinstance(alias, dict) else {}
        for field in ('stateOutfits', 'timeStates', 'stateVariants'):
            states = data.get(field)
            if not isinstance(states, dict):
                continue
            descriptions = {}
            for key, entry in states.items():
                if isinstance(alias, str) and str(key).lower() not in _DEFAULT_STATE_KEYS:
                    starts[key] = alias
                if isinstance(entry, dict):
                    if entry.get('effectiveFromShot'):
                        starts[key] = entry['effectiveFromShot']
                    entry = entry.get('description') or entry.get('appearance') or entry.get('label') or entry.get('text')
                descriptions[key] = entry
            data[field] = descriptions
        if starts and isinstance(data.get('stateEffectiveShots', {}), dict):
            data['stateEffectiveShots'] = {**starts, **data.get('stateEffectiveShots', {})}
        return data


class ShotAssetStateRef(Contract):
    """Structured @ID reference with optional named visual-state lookup key."""

    assetKey: str = Field(
        min_length=1, max_length=120, description='Asset reference such as @char_01 or char_01.'
    )
    stateKey: str | None = Field(
        default=None,
        max_length=120,
        exclude_if=lambda value: value is None,
        description='Optional stateOutfits / timeStates / stateVariants lookup key.',
    )


class StaleAssetRef(Contract):
    assetKey: str = Field(description='L2 asset key.')
    assetName: str = Field(description='User-visible L2 asset name.')
    pinnedRev: int = Field(description='Revision pinned on the shot.')
    currentRev: int = Field(description='Current authoritative L2 / Subject revision.')


class StaleShotImpact(Contract):
    shotId: str = Field(description='Affected shot number.')
    shotKey: str = Field(description='Effective shot key.')
    sceneId: str | None = Field(default=None, description='Parent scene ID.')
    staleRefs: tuple[StaleAssetRef, ...] = Field(default=(), description='Outdated @ID@vN asset bindings.')


class StoryboardBlastRadius(Contract):
    """Deterministic @ID@vN stale reference blast-radius report."""

    staleShotCount: int = Field(default=0, ge=0, description='Total shots with outdated asset revisions.')
    affectedAssetKeys: tuple[str, ...] = Field(default=(), description='Distinct modified L2 asset keys.')
    staleShots: tuple[StaleShotImpact, ...] = Field(default=(), description='Detailed per-shot stale bindings.')


def resolve_state_for_shot(
    state_map: dict[str, str] | None,
    *,
    shot_id: str | None,
    scene_id: str | None,
    explicit_key: str | None = None,
    asset_key: str | None = None,
    effective_map: Mapping[tuple[str, str], tuple[int, int, int, str]] | None = None,
    max_effective_order: tuple[int, int, int, str] | None = None,
) -> tuple[str | None, str | None]:
    """Resolve `stateOutfits` / `timeStates` / `stateVariants` strictly respecting causal `effectiveFromShotOrder <= target_ord`."""
    if not state_map:
        return None, None
    sid = (shot_id or '').strip()
    scid = (scene_id or '').strip()
    target_ord = max_effective_order or shot_order_tuple(sid, scid) or _range_selector_start_order(scid)

    def _active_from(key: str) -> tuple[int, int, int, str] | None:
        return effective_map.get((asset_key, key)) if effective_map and asset_key else None

    def _is_causally_active(key: str) -> bool:
        if target_ord is None:
            return key in (sid, scid) or (_active_from(key) is None and _range_selector_start_order(key) is None)
        effective = _active_from(key)
        if effective is not None and effective > target_ord:
            return False
        lo = _range_selector_start_order(key)
        if lo is None:
            return True
        if lo > target_ord:
            return False
        if key.endswith('+'):
            return True
        if '..' in key:
            hi = _range_selector_start_order(key.partition('..')[2])
            return hi is not None and (target_ord <= hi if hi[2] else target_ord[:2] <= hi[:2])
        return target_ord == lo if lo[2] or lo[3] else target_ord[:2] == lo[:2]

    for key in (explicit_key, sid):
        if key and key in state_map and _is_causally_active(key):
            return key, state_map[key]

    best: tuple[tuple[int, int, int, str], str] | None = None
    for key in state_map:
        if key.lower() in _DEFAULT_STATE_KEYS or not _is_causally_active(key):
            continue
        start = _active_from(key) or _range_selector_start_order(key)
        if start is not None and (best is None or start >= best[0]):
            best = (start, key)
    if best is not None:
        return best[1], state_map[best[1]]
    if scid and scid in state_map and _is_causally_active(scid):
        return scid, state_map[scid]

    for fallback_k in ('initial', 'default', 'base', '常态', '初始', '完好初态'):
        if fallback_k in state_map:
            return fallback_k, state_map[fallback_k]
    return None, None


_DEFAULT_STATE_KEYS = frozenset({'initial', 'default', 'base', '常态', '初始', '默认', 'normal', '基础场景', '完好初态'})


def _format_en_state_slug(raw_label: str, entity_name: str, *, max_chars: int = 44) -> str:
    """Build a clean, word-boundary-safe hyphenated English state slug without duplicating `entity_name` or slicing mid-word."""
    txt = (raw_label or '').strip()
    if not txt:
        return ''
    ent_clean = re.sub(r'[^A-Za-z0-9]+', ' ', (entity_name or '').strip()).strip()
    if ent_clean:
        ent_pat = r'\s*[-_:,/ ]*\s*'.join(re.escape(w) for w in ent_clean.split())
        stripped = re.sub(rf'^{ent_pat}(?:[\s\-_:,/]+|$)', '', txt, flags=re.IGNORECASE).strip(' -_:,/')
        if stripped:
            txt = stripped
    slug = re.sub(r'[\s,:：/_]+', '-', txt)
    slug = re.sub(r'-{2,}', '-', slug).strip('-')
    if len(slug) <= max_chars:
        return slug
    head = slug[: max_chars + 1]
    cut = head.rfind('-')
    if cut >= 6:
        slug = head[:cut].strip('-')
    else:
        slug = slug[:max_chars].strip('-')
    parts = slug.split('-')
    while len(parts) > 1 and parts[-1].lower() in {'a', 'an', 'the', 'of', 'in', 'on', 'at', 'to', 'with', 'from', 'for', 'by', 'and', 'or', 'under', 'over'}:
        parts.pop()
    return '-'.join(parts)


def resolve_entity_state_tag(
    asset: Any,
    *,
    shot_id: str | None,
    scene_id: str | None,
    explicit_key: str | None = None,
    effective_map: Mapping[tuple[str, str], tuple[int, int, int, str]] | None = None,
    max_effective_order: tuple[int, int, int, str] | None = None,
    assets_by_key: Mapping[str, Any] | None = None,
    locale: str = 'zh-CN',
) -> tuple[str, str, bool]:
    """Return `(state_tagged_ref, concise_state_delta, is_non_default)` using concrete visual appearance tags
    and strict causal gating (`effectiveFromShotOrder <= target_ord`).
    """
    is_en = locale == 'en-US'
    assets_map = assets_by_key or {asset.key: asset}
    kind = getattr(asset, 'kind', 'character')
    raw_entity_name = str(getattr(asset, 'name', '') or asset.key).strip()
    entity_name = clean_visual_entity_name(raw_entity_name, kind=kind) or raw_entity_name
    state_map = (
        getattr(asset, 'stateOutfits', None)
        if kind == 'character'
        else getattr(asset, 'timeStates', None)
        if kind == 'scene'
        else getattr(asset, 'stateVariants', None)
    )
    if effective_map is None:
        effective_map = {
            (asset.key, key): order
            for key, selector in (getattr(asset, 'stateEffectiveShots', None) or {}).items()
            if (order := _range_selector_start_order(selector)) is not None
        }
    resolved_key, resolved_val = resolve_state_for_shot(
        state_map,
        shot_id=shot_id,
        scene_id=scene_id,
        explicit_key=explicit_key,
        asset_key=getattr(asset, 'key', None),
        effective_map=effective_map,
        max_effective_order=max_effective_order,
    )
    raw_clean_val = clean_and_expand_prose(resolved_val, assets_map, locale=locale) if resolved_val else ''
    clean_val = sanitize_visual_state_snapshot(raw_clean_val, locale=locale)
    is_default = (not resolved_key) or (resolved_key.strip().lower() in _DEFAULT_STATE_KEYS)

    if (
        not is_default
        and not explicit_key
        and resolved_key
        and re.fullmatch(r'\d+-1', resolved_key.strip())
        and kind == 'character'
    ):
        base_outfit_norm = (getattr(asset, 'baseOutfit', '') or '').strip()
        if base_outfit_norm and clean_val and (
            base_outfit_norm[:6] in clean_val or clean_val[:6] in base_outfit_norm
        ):
            is_default = True

    explicit_base_lbl = (getattr(asset, 'baseStateLabel', '') or '').strip()
    if is_default:
        if explicit_base_lbl:
            if not is_en and _PURE_CJK_RE.search(explicit_base_lbl):
                scene_suffixes = ('态', '场景', '现场', '大厅', '室内', '外景', '空间')
                state_label = (
                    explicit_base_lbl
                    if explicit_base_lbl.endswith(scene_suffixes if kind == 'scene' else ('态', '场景'))
                    else f'{explicit_base_lbl}态'
                )
            elif is_en and not _PURE_CJK_RE.search(explicit_base_lbl):
                state_label = _format_en_state_slug(explicit_base_lbl, entity_name, max_chars=44)
            else:
                state_label = ''
        else:
            state_label = ''

        if not state_label:
            if kind == 'scene':
                state_label = 'base-set' if is_en else '基础场景'
            elif kind == 'character':
                outfit_src = clean_and_expand_prose(getattr(asset, 'baseOutfit', '') or '', assets_map, locale=locale)
                state_label = _compact_appearance_tag(
                    outfit_src,
                    locale=locale,
                    fallback=('default' if is_en else '常态'),
                )
            else:
                state_label = (
                    ('intact-base' if is_en else '完好初态')
                    if state_map
                    else ('base-prop' if is_en else '初态')
                )
    else:
        raw_k = (resolved_key or '').strip()
        default_alt_label = (
            ('alt-wardrobe' if is_en else '换装态')
            if kind == 'character'
            else ('alt-lighting' if is_en else '时状态')
            if kind == 'scene'
            else ('alt-state' if is_en else '变状态')
        )
        if _RANGE_SELECTOR_STATE_KEY_RE.match(raw_k):
            state_label = _compact_appearance_tag(clean_val, locale=locale, fallback=default_alt_label)
        else:
            has_cjk = bool(_PURE_CJK_RE.search(raw_k))
            if not is_en:
                compact_k = re.sub(r'[\s:：/]+', '-', raw_k)[:20].strip('-')
                if has_cjk:
                    state_label = compact_k if compact_k.endswith(('态', '场景')) else f'{compact_k}态'
                else:
                    state_label = _compact_appearance_tag(clean_val, locale=locale, fallback=default_alt_label)
            else:
                if has_cjk:
                    state_label = _compact_appearance_tag(clean_val, locale=locale, fallback=default_alt_label)
                else:
                    state_label = _format_en_state_slug(raw_k, entity_name, max_chars=44) or default_alt_label

    return f'@{entity_name}-{state_label}', clean_val, (not is_default and bool(clean_val))


def concise_entity_disambiguation(
    asset: Any,
    assets_by_key: Mapping[str, Any],
    *,
    locale: str = 'zh-CN',
    max_chars: int = 56,
) -> str:
    """Build a short positive visual disambiguation phrase ONLY for entities without an attached reference image."""
    raw = (
        getattr(asset, 'anchor', '')
        or getattr(asset, 'baseOutfit', '')
        or getattr(asset, 'description', '')
        or ''
    ).strip()
    if not raw:
        return ''
    cleaned = clean_and_expand_prose(raw, assets_by_key, locale=locale)
    entity_name = str(getattr(asset, 'name', '') or '').strip()
    if entity_name and cleaned.startswith(entity_name):
        cleaned = cleaned[len(entity_name) :].lstrip(' ，,：:、；;-')
    cleaned = re.sub(r'[，,；;\s]*保持五官.*$', '', cleaned)
    cleaned = re.sub(r'[，,；;\s]*外观材质与细节跨镜头一致.*$', '', cleaned)
    cleaned = re.sub(r'[，,;\s]*consistent (?:facial|material|spatial).*$', '', cleaned, flags=re.IGNORECASE)
    if len(cleaned) <= max_chars:
        return cleaned.strip(' 。.;；，,')
    clauses = [c.strip() for c in re.split(r'[，,；;。]+', cleaned) if c.strip()]
    acc: list[str] = []
    cur_len = 0
    sep = ', ' if locale == 'en-US' else '，'
    for cl in clauses:
        add_len = len(cl) + (len(sep) if acc else 0)
        if acc and cur_len + add_len > max_chars:
            break
        acc.append(cl[:max_chars])
        cur_len += add_len
        if cur_len >= max_chars:
            break
    return sep.join(acc).strip(' 。.;；，,')


_COLLECTIVE_ENSEMBLE_MARKERS: frozenset[str] = frozenset(
    {
        '群众',
        '群演',
        '群像',
        '众人',
        '人群',
        '围观群众',
        'crowd',
        'extras',
        'ensemble',
        'passersby',
        'bystanders',
    }
)


def is_collective_ensemble_label(name: str | None) -> bool:
    """Return True strictly for collective plural/slash-merged ensemble labels (zero occupation-noun blacklists)."""
    cleaned = re.sub(r'[（(【\[][^()（）【\[\]】]*[）)】\]]', '', (name or '')).strip()
    if not cleaned:
        return True
    if '/' in cleaned or '／' in cleaned:
        return True
    lower = cleaned.casefold()
    if lower in _COLLECTIVE_ENSEMBLE_MARKERS:
        return True
    if len(cleaned) >= 2 and (cleaned.endswith('们') or cleaned.endswith('群像') or cleaned.endswith('人群')):
        return True
    return False


is_minor_or_extra_character_name = is_collective_ensemble_label


@lru_cache(maxsize=64)
def _visible_names(registry: tuple[tuple[str, str, str], ...]):
    """Prefer complete names. A prop suffix must identify just one card across all kinds."""
    names: dict[str, str | None] = {}
    for key, name, kind in registry:
        if name:
            names[name] = key if name not in names else None
        if kind != 'prop':
            continue
        for start in range(1, len(name) - 1):
            tail = name[start:]
            if re.fullmatch(r'[\u3400-\u9fff]+', tail) or (name[start - 1].isspace() and len(tail) >= 3):
                if not any(tail in other for k, other, _ in registry if k != key):
                    names[tail] = key
    pattern = '|'.join(map(re.escape, sorted(names, key=len, reverse=True)))
    return re.compile(rf'(?<![a-z0-9_])@?(?:{pattern})(?![a-z0-9_])', re.I), names


def visible_asset_mentions(text: str, assets: Mapping[str, Any]):
    """Yield non-overlapping display-name spans in visual prose, never quoted speech."""
    if not assets or not text:
        return
    pattern, names = _visible_names(tuple((k, a.name.strip().casefold(), a.kind) for k, a in assets.items()))
    visible = re.sub(r'“[^”]*”|「[^」]*」|"[^"]*"', lambda m: ' ' * len(m[0]), text)
    for match in pattern.finditer(visible):
        key = names.get(match[0].removeprefix('@').casefold())
        if key and (assets[key].kind == 'prop' or (assets[key].kind == 'character' and match[0].startswith('@'))):
            yield key, match


def visible_shot_assets(shot: Any, assets: Mapping[str, Any]) -> set[str]:
    text = '\n'.join(filter(None, (shot.clipSceneBlocking, shot.firstFrame or shot.visualPrompt,
                                  shot.shotProse, shot.actionAndLanding or shot.motionPrompt, shot.blockingPosition)))
    known = tuple(assets.keys())
    excluded = {
        norm
        for raw in (getattr(shot, 'excludedPropKeys', ()) or ())
        if (norm := strip_at_prefix(raw, known))
    }
    return {key for key, _ in visible_asset_mentions(text, assets)}.difference(excluded)


_PROP_PROSE_FIELDS = (
    'firstFrame', 'actionAndLanding', 'visualPrompt', 'motionPrompt', 'text',
    'shotProse', 'clipSceneBlocking', 'clipAudioDirection', 'blockingPosition', 'facingDirection',
    'soundAndEdit', 'soundCue', 'cameraMove', 'lighting',
)


def count_prop_shot_references(
    prop: Any,
    scenes: Iterable[Any],
) -> tuple[int, bool]:
    """Return `(distinct_shot_count, linked_to_foreshadowing)` for `prop` across `scenes`."""
    pkey = str(getattr(prop, 'key', '') or '').strip()
    known_prop = (pkey,) if pkey else ()
    pname = str(getattr(prop, 'name', '') or '').strip()
    distinct_shots = 0
    has_foreshadow = False
    for sc in scenes or ():
        for sh in getattr(sc, 'shots', ()) or ():
            ftag = getattr(sh, 'foreshadowingTag', None)
            ftag_asset = (
                strip_at_prefix(getattr(ftag, 'assetKey', None) or '', known_prop)
                if ftag is not None
                else ''
            )
            referenced = bool(pkey and ftag_asset == pkey)
            if not referenced and pkey and any(
                strip_at_prefix(pk, known_prop) == pkey for pk in (getattr(sh, 'propKeys', ()) or ())
            ):
                referenced = True
            if not referenced and pkey:
                for pref in getattr(sh, 'propStateRefs', ()) or ():
                    if strip_at_prefix(getattr(pref, 'assetKey', ''), known_prop) == pkey:
                        referenced = True
                        break
            if not referenced:
                dlg_spec = getattr(sh, 'dialogueSpec', None)
                fields = (
                    *(getattr(sh, field, None) for field in _PROP_PROSE_FIELDS),
                    getattr(sh, 'dialogue', None) or '',
                    getattr(dlg_spec, 'line', '') if dlg_spec is not None else '',
                )
                joined = ' '.join(f for f in fields if f)
                if pkey and any(strip_at_prefix(tok, known_prop) == pkey for tok in scan_at_entity_keys(joined, known_prop)):
                    referenced = True
                elif pname and len(pname) >= 2 and pname in joined:
                    referenced = True
            if referenced:
                distinct_shots += 1
                if ftag is not None:
                    sh_pkeys = tuple(getattr(sh, 'propKeys', ()) or ())
                    if (ftag_asset and ftag_asset == pkey) or (not ftag_asset and len(sh_pkeys) <= 1):
                        has_foreshadow = True
    return distinct_shots, has_foreshadow


def should_admit_prop_to_registry(
    prop: Any,
    scenes: Iterable[Any],
) -> bool:
    """Zero-vocabulary structural prop admission rule:
    admit iff explicitly plot-critical, stateful, user-bound, referenced across >= 2 shots, or linked to foreshadowing.
    """
    if getattr(prop, 'kind', '') != 'prop':
        return True
    if bool(getattr(prop, 'isPlotCritical', False)):
        return True
    if bool(getattr(prop, 'stateVariants', None)):
        return True
    if getattr(prop, 'existingAsset', None) is not None or getattr(prop, 'existingSubjectItemId', None) is not None:
        return True
    scenes = tuple(scenes)
    if any(strip_at_prefix(move.assetKey, (prop.key,)) == prop.key for scene in scenes for shot in scene.shots
           for move in getattr(shot, 'propTransitions', ())):
        return True
    shot_count, has_foreshadow = count_prop_shot_references(prop, scenes)
    return bool(shot_count >= 2 or has_foreshadow)


def filter_structural_registry_props(
    assets: Sequence[DramaAssetSpec],
    scenes: Sequence[Any],
) -> tuple[tuple[DramaAssetSpec, ...], tuple[Any, ...]]:
    """Prune single-use non-critical non-stateful non-foreshadowing props structurally without any noun blacklist."""
    scenes_tuple = tuple(scenes)
    registry = {asset.key: asset for asset in assets}
    known_keys = tuple(registry.keys())
    visible_counts: dict[str, int] = {}
    for scene in scenes_tuple:
        for shot in scene.shots:
            mentioned = visible_shot_assets(shot, registry)
            mentioned.update(strip_at_prefix(k, known_keys) for k in shot.propKeys)
            mentioned.update(strip_at_prefix(ref.assetKey, known_keys) for ref in shot.propStateRefs)
            for key in mentioned:
                visible_counts[key] = visible_counts.get(key, 0) + 1
    dropped_by_key: dict[str, DramaAssetSpec] = {
        a.key: a
        for a in assets
        if a.kind == 'prop' and visible_counts.get(a.key, 0) < 2 and not should_admit_prop_to_registry(a, scenes_tuple)
    }
    if not dropped_by_key:
        return tuple(assets), scenes_tuple

    kept_assets = tuple(a for a in assets if a.key not in dropped_by_key)
    cleaned_scenes: list[Any] = []
    for sc in scenes_tuple:
        cleaned_shots: list[Any] = []
        for sh in getattr(sc, 'shots', ()) or ():
            old_pkeys = tuple(getattr(sh, 'propKeys', ()) or ())
            old_prefs = tuple(getattr(sh, 'propStateRefs', ()) or ())
            old_pinned = dict(getattr(sh, 'pinnedAssetRevisions', {}) or {})
            updates: dict[str, Any] = {}
            new_pkeys = tuple(pk for pk in old_pkeys if strip_at_prefix(pk, known_keys) not in dropped_by_key)
            if new_pkeys != old_pkeys:
                updates['propKeys'] = new_pkeys
            new_prefs = tuple(
                pr for pr in old_prefs if strip_at_prefix(getattr(pr, 'assetKey', ''), known_keys) not in dropped_by_key
            )
            if new_prefs != old_prefs:
                updates['propStateRefs'] = new_prefs
            if any(strip_at_prefix(k, known_keys) in dropped_by_key for k in old_pinned):
                updates['pinnedAssetRevisions'] = {
                    k: v for k, v in old_pinned.items() if strip_at_prefix(k, known_keys) not in dropped_by_key
                }
            for fname in _PROP_PROSE_FIELDS:
                fval = getattr(sh, fname, None)
                if isinstance(fval, str) and '@' in fval:
                    resolved_f = resolve_at_entity_tokens(fval, dropped_by_key, fallback_unknown=False)
                    if resolved_f != fval:
                        updates[fname] = resolved_f
            cleaned_shots.append(sh.model_copy(update=updates) if updates else sh)
        cleaned_scenes.append(sc.model_copy(update={'shots': tuple(cleaned_shots)}))
    return kept_assets, tuple(cleaned_scenes)


def select_core_canvas_anchor_keys(
    plan: Any,
    *,
    max_characters: int = 5,
    max_scenes: int = 3,
    max_total: int = 9,
) -> set[str]:
    """Select the core character, active foreground ensemble, and primary scene L2 keys that materialize as canvas anchor nodes.

    Recurring foreground ensemble roles (`isEnsemble=True` or visibly acting across shots) are admitted as first-class
    visual anchors (`引用是唯一锚，群演同理`) so their uniforms/silhouettes never drift across clips.
    """
    assets = tuple(getattr(plan, 'assets', ()) or ())
    if not assets:
        return set()
    known_keys = tuple(a.key for a in assets if getattr(a, 'key', None))

    spoken_counts: dict[str, int] = {}
    subject_counts: dict[str, int] = {}
    appear_counts: dict[str, int] = {}
    scene_counts: dict[str, int] = {}

    for sc in getattr(plan, 'scenes', ()) or ():
        for sh in getattr(sc, 'shots', ()) or ():
            sp_key = strip_at_prefix(getattr(sh, 'speakerKey', None), known_keys)
            dspec = getattr(sh, 'dialogueSpec', None)
            sp_ref = strip_at_prefix(getattr(dspec, 'speakerRef', None), known_keys) if dspec is not None else ''
            has_line = bool(
                (getattr(dspec, 'line', None) and str(dspec.line).strip())
                or (getattr(sh, 'dialogue', None) and str(sh.dialogue).strip())
            )
            if has_line:
                eff_sp = sp_key or sp_ref
                if eff_sp:
                    spoken_counts[eff_sp] = spoken_counts.get(eff_sp, 0) + 1

            for sr in getattr(sh, 'subjectRefs', ()) or ():
                rk = strip_at_prefix(getattr(sr, 'assetKey', ''), known_keys)
                if rk:
                    subject_counts[rk] = subject_counts.get(rk, 0) + 1

            seen_chars_in_shot: set[str] = set()
            for ck in getattr(sh, 'characterKeys', ()) or ():
                clean_ck = strip_at_prefix(ck, known_keys)
                if clean_ck and clean_ck not in seen_chars_in_shot:
                    seen_chars_in_shot.add(clean_ck)
                    appear_counts[clean_ck] = appear_counts.get(clean_ck, 0) + 1

            sc_key = strip_at_prefix(getattr(sh, 'sceneKey', None), known_keys)
            env_ref = getattr(sh, 'environmentRef', None)
            if not sc_key and env_ref is not None:
                sc_key = strip_at_prefix(getattr(env_ref, 'assetKey', None), known_keys)
            if sc_key:
                scene_counts[sc_key] = scene_counts.get(sc_key, 0) + 1

    char_assets = [a for a in assets if getattr(a, 'kind', None) == 'character']
    scene_assets = [a for a in assets if getattr(a, 'kind', None) == 'scene']

    def _is_active_ensemble(asset_obj: Any) -> bool:
        akey = getattr(asset_obj, 'key', '')
        return bool(
            getattr(asset_obj, 'isEnsemble', False)
            or subject_counts.get(akey, 0) >= 1
            or appear_counts.get(akey, 0) >= 2
        )

    eligible_chars = [
        a
        for a in char_assets
        if (
            getattr(a, 'existingAsset', None) is not None
            or getattr(a, 'existingSubjectItemId', None) is not None
            or not is_minor_or_extra_character_name(getattr(a, 'name', ''))
            or _is_active_ensemble(a)
        )
    ]
    if not eligible_chars and char_assets:
        eligible_chars = char_assets[:1]

    def _char_score(idx_and_asset: tuple[int, Any]) -> tuple[int, int]:
        idx, a = idx_and_asset
        has_user_binding = (
            getattr(a, 'existingAsset', None) is not None
            or getattr(a, 'existingSubjectItemId', None) is not None
        )
        weight = (
            (10_000 if has_user_binding else 0)
            + spoken_counts.get(a.key, 0) * 5
            + subject_counts.get(a.key, 0) * 2
            + appear_counts.get(a.key, 0)
            + (3 if getattr(a, 'isEnsemble', False) else 0)
        )
        return (weight, -idx)

    ranked_chars = sorted(enumerate(eligible_chars), key=_char_score, reverse=True)
    explicit_bound_count = sum(
        1
        for a in eligible_chars
        if getattr(a, 'existingAsset', None) is not None or getattr(a, 'existingSubjectItemId', None) is not None
    )
    eff_char_cap = min(6, max(max_characters, explicit_bound_count))
    selected_char_keys: list[str] = []
    for _, ch in ranked_chars:
        if len(selected_char_keys) >= eff_char_cap:
            break
        has_binding = (
            getattr(ch, 'existingAsset', None) is not None
            or getattr(ch, 'existingSubjectItemId', None) is not None
        )
        if (
            not has_binding
            and not _is_active_ensemble(ch)
            and len(selected_char_keys) >= 3
            and spoken_counts.get(ch.key, 0) == 0
            and subject_counts.get(ch.key, 0) <= 1
        ):
            continue
        selected_char_keys.append(ch.key)

    def _scene_score(idx_and_asset: tuple[int, Any]) -> tuple[int, int]:
        idx, a = idx_and_asset
        has_binding = getattr(a, 'existingAsset', None) is not None
        weight = (10_000 if has_binding else 0) + scene_counts.get(a.key, 0)
        return (weight, -idx)

    ranked_scenes = sorted(enumerate(scene_assets), key=_scene_score, reverse=True)
    eff_scene_cap = max(1, min(max_scenes, max_total - len(selected_char_keys)))
    selected_scene_keys = [sc.key for _, sc in ranked_scenes[:eff_scene_cap]]

    return set(selected_char_keys) | set(selected_scene_keys)


def drama_plan_tag(plan: Contract) -> str:
    return 'drama-plan:' + digest(plan, exclude={'idsFrozen', 'l1Constitution'})


def _plan_asset_items(plan: Contract, snapshot: ProjectSnapshot | None) -> list[tuple[str, CanvasItem]]:
    if snapshot is None or not snapshot.canvasItems:
        return []
    plan_tag = drama_plan_tag(plan)
    items = []
    workflows = set()
    for item in snapshot.canvasItems:
        if not item.visible or plan_tag not in item.tags:
            continue
        workflow = next((tag for tag in item.tags if tag.startswith('drama:')), None)
        key = next((tag.partition(':')[2] for tag in item.tags if tag.startswith('drama-asset:')), None)
        if workflow and key:
            workflows.add(workflow)
            if len(workflows) > 1:
                return []
            items.append((key, item))
    return items


def resolve_live_l2_revisions(plan: Any, snapshot: ProjectSnapshot | None = None) -> dict[str, int]:
    """Resolve authoritative revision per L2 asset key, syncing with `SubjectDocument.revision` when available."""
    revs: dict[str, int] = {}
    items_by_id = {it.id: it for it in snapshot.canvasItems} if snapshot is not None else {}
    docs_by_id = {doc.id: doc for doc in snapshot.editorDocuments} if snapshot is not None else {}

    subject_rev_by_asset_tag: dict[str, int] = {}
    for akey, it in _plan_asset_items(plan, snapshot):
        if it.kind == 'subject' and getattr(it.binding, 'role', None) == 'editor':
            doc_id = it.binding.objectRef.id
        else:
            doc_tag = next((tag for tag in it.tags if tag.startswith('drama-subject-doc:')), None)
            if not doc_tag:
                continue
            try:
                doc_id = UUID(doc_tag.partition(':')[2])
            except ValueError:
                continue
        doc = docs_by_id.get(doc_id)
        if doc is not None and doc.kind == 'subject':
            subject_rev_by_asset_tag[akey] = max(subject_rev_by_asset_tag.get(akey, 1), doc.revision)

    for asset in getattr(plan, 'assets', ()) or ():
        cur_rev = max(1, int(getattr(asset, 'revision', 1) or 1))
        subj_item_id = getattr(asset, 'existingSubjectItemId', None)
        if subj_item_id is not None and subj_item_id in items_by_id:
            s_item = items_by_id[subj_item_id]
            if getattr(s_item.binding, 'role', None) == 'editor':
                s_doc = docs_by_id.get(s_item.binding.objectRef.id)
                if s_doc is not None:
                    cur_rev = max(cur_rev, int(s_doc.revision))
        if subj_item_id is None and asset.key in subject_rev_by_asset_tag:
            cur_rev = max(cur_rev, subject_rev_by_asset_tag[asset.key])
        revs[asset.key] = cur_rev
    return revs


def compute_storyboard_blast_radius(
    plan: Any,
    snapshot: ProjectSnapshot | None = None,
) -> StoryboardBlastRadius:
    """Compare each shot's `pinnedAssetRevisions` against current L2 / project `SubjectDocument.revision`."""
    live_revs = resolve_live_l2_revisions(plan, snapshot)
    asset_name_by_key = {a.key: a.name for a in (getattr(plan, 'assets', ()) or ())}
    known_keys = tuple(asset_name_by_key.keys())
    stale_shots: list[StaleShotImpact] = []
    affected_keys: list[str] = []

    global_idx = 0
    for sc_idx, scene in enumerate(getattr(plan, 'scenes', ()) or (), 1):
        sc_id = getattr(scene, 'sceneId', None) or f'1-{sc_idx}'
        for shot in scene.shots:
            global_idx += 1
            pinned: dict[str, int] = dict(getattr(shot, 'pinnedAssetRevisions', None) or {})
            if not pinned:
                continue
            shot_stale: list[StaleAssetRef] = []
            for akey, pin_rev in pinned.items():
                clean_k = strip_at_prefix(akey, known_keys)
                cur_rev = live_revs.get(clean_k)
                if cur_rev is not None and int(pin_rev) != int(cur_rev):
                    shot_stale.append(
                        StaleAssetRef(
                            assetKey=clean_k,
                            assetName=asset_name_by_key.get(clean_k, clean_k),
                            pinnedRev=int(pin_rev),
                            currentRev=int(cur_rev),
                        )
                    )
                    if clean_k not in affected_keys:
                        affected_keys.append(clean_k)
            if shot_stale:
                s_key = getattr(shot, 'shotKey', None) or shot.number or f'shot_{global_idx:03d}'
                stale_shots.append(
                    StaleShotImpact(
                        shotId=shot.number,
                        shotKey=s_key,
                        sceneId=getattr(shot, 'sceneId', None) or sc_id,
                        staleRefs=tuple(shot_stale),
                    )
                )

    return StoryboardBlastRadius(
        staleShotCount=len(stale_shots),
        affectedAssetKeys=tuple(affected_keys),
        staleShots=tuple(stale_shots),
    )


class MissingAnchorItem(Contract):
    """Pre-generation missing reference anchor record for an entity appearing in packed clips."""

    assetKey: str = Field(description='Canonical Stage 1 asset key.')
    assetName: str = Field(description='User-visible entity name.')
    kind: Literal['character', 'scene', 'prop'] = Field(description='Entity category.')
    clipLabels: tuple[str, ...] = Field(default=(), description='Packed clip labels referencing this entity.')
    shotNumbers: tuple[str, ...] = Field(default=(), description='Sub-shot numbers referencing this entity.')
    reason: Literal['unplaced_anchor', 'unrendered_anchor'] = Field(
        description='Whether the anchor node is unplaced or still awaits generated/uploaded media.'
    )


class AnchorReconciliationReport(Contract):
    """Pre-generation reconciliation checklist across all packed clips."""

    ready: bool = Field(default=True, description='True when every required core anchor has ready reference media.')
    totalReferencedEntities: int = Field(default=0, ge=0, description='Total distinct referenced entities across clips.')
    readyAnchorKeys: tuple[str, ...] = Field(default=(), description='Entity keys with ready reference media.')
    missingAnchors: tuple[MissingAnchorItem, ...] = Field(
        default=(),
        description='Entities missing placed or rendered reference anchor media.',
    )


def reconcile_clip_anchors(
    plan: Any,
    clips: Iterable[Any],
    *,
    snapshot: ProjectSnapshot | None = None,
    placed_anchor_item_by_key: Mapping[str, UUID] | None = None,
    include_props: bool = False,
) -> AnchorReconciliationReport:
    """Check planned image references, optionally including props outside the image budget."""
    assets_by_key = {a.key: a for a in (getattr(plan, 'assets', ()) or ())}

    items_by_id = {it.id: it for it in snapshot.canvasItems if it.visible} if snapshot is not None else {}
    docs_by_id = {doc.id: doc for doc in snapshot.editorDocuments} if snapshot is not None else {}
    specs_by_id = {sp.id: sp for sp in snapshot.generationSpecs} if snapshot is not None else {}

    assets_by_id = {a.id: a for a in snapshot.assets} if snapshot is not None else {}
    discovered_anchor_items: dict[str, CanvasItem] = {}
    if placed_anchor_item_by_key is None:
        for akey, it in _plan_asset_items(plan, snapshot):
            role = next((tg.partition(':')[2] for tg in it.tags if tg.startswith('drama-role:')), '')
            if role in {'subject', 'character-anchor', 'scene', 'prop'}:
                discovered_anchor_items[akey] = it

    def _has_ready_anchor_media(akey: str) -> tuple[bool, Literal['unplaced_anchor', 'unrendered_anchor']]:
        asset = assets_by_key.get(akey)
        if asset is None:
            return False, 'unplaced_anchor'
        ref = getattr(asset, 'existingAsset', None)
        if ref is not None:
            media = assets_by_id.get(ref.assetId)
            if snapshot is not None and (media is None or media.kind != ref.kind or media.fingerprint != ref.fingerprint
                                         or media.revision < ref.revision):
                return False, 'unplaced_anchor'
            return True, 'unrendered_anchor'
        subj_id = getattr(asset, 'existingSubjectItemId', None)
        if subj_id is not None and subj_id in items_by_id:
            s_it = items_by_id[subj_id]
            if getattr(s_it.binding, 'role', None) == 'editor':
                s_doc = docs_by_id.get(s_it.binding.objectRef.id)
                if s_doc is not None and getattr(s_doc.data, 'main', None) is not None:
                    return True, 'unrendered_anchor'

        if placed_anchor_item_by_key is not None and akey in placed_anchor_item_by_key:
            target_item = items_by_id.get(placed_anchor_item_by_key[akey])
            if target_item is None:
                return False, 'unrendered_anchor'
        else:
            target_item = items_by_id.get(subj_id) if subj_id is not None else discovered_anchor_items.get(akey)
        if target_item is None:
            return False, 'unplaced_anchor'

        b_role = getattr(target_item.binding, 'role', None)
        if b_role == 'material' or getattr(target_item.binding, 'materialOverride', None) is not None:
            return True, 'unrendered_anchor'
        if b_role == 'editor':
            doc = docs_by_id.get(target_item.binding.objectRef.id)
            if doc is not None and doc.kind == 'subject' and getattr(doc.data, 'main', None) is not None:
                return True, 'unrendered_anchor'
            return False, 'unrendered_anchor'
        if b_role == 'generation':
            sp = specs_by_id.get(target_item.binding.objectRef.id)
            if sp is not None and sp.currentResultId is not None:
                return True, 'unrendered_anchor'
            return False, 'unrendered_anchor'
        return False, 'unrendered_anchor'

    clip_usage: dict[str, tuple[list[str], list[str]]] = {}
    for cp in clips:
        cp_keys = list(getattr(cp, 'participatingEntityKeys', ()) or ())
        attached = set(getattr(cp, 'attachedReferenceKeys', cp_keys))
        cp_label = str(getattr(cp, 'clipLabel', '') or getattr(cp, 'clipKey', ''))
        cp_shots = [str(n) for n in (getattr(cp, 'subShotNumbers', ()) or ())]
        for k in cp_keys:
            asset = assets_by_key.get(k)
            if asset is None:
                continue
            if k not in attached and not (include_props and asset.kind == 'prop'):
                continue
            c_labels, s_nums = clip_usage.setdefault(k, ([], []))
            if cp_label and cp_label not in c_labels:
                c_labels.append(cp_label)
            for sn in cp_shots:
                if sn not in s_nums:
                    s_nums.append(sn)

    ready_keys: list[str] = []
    missing_items: list[MissingAnchorItem] = []
    for k, (c_labels, s_nums) in clip_usage.items():
        asset = assets_by_key[k]
        is_ready, reason = _has_ready_anchor_media(k)
        if is_ready:
            ready_keys.append(k)
        else:
            missing_items.append(
                MissingAnchorItem(
                    assetKey=k,
                    assetName=asset.name,
                    kind=asset.kind,
                    clipLabels=tuple(c_labels),
                    shotNumbers=tuple(s_nums),
                    reason=reason,
                )
            )

    return AnchorReconciliationReport(
        ready=(len(missing_items) == 0),
        totalReferencedEntities=len(clip_usage),
        readyAnchorKeys=tuple(ready_keys),
        missingAnchors=tuple(missing_items),
    )

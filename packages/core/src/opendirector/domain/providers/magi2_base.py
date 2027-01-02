"""MAGI-2 Base on vLLM-Omni. Sizes are trained buckets, not rounded ratios."""
import json

from opendirector.domain.projects import ProjectError

PROFILE = 'magi2-base'
SIZES = {
    '540P': {'16:9': '896x512', '9:16': '512x896', '4:3': '832x624', '3:4': '624x832', '1:1': '720x720', '21:9': '1120x480'},
    '720P': {'16:9': '1280x720', '9:16': '720x1280', '4:3': '1120x832', '3:4': '832x1120', '1:1': '960x960', '21:9': '1472x640'},
}


def invalid():
    return ProjectError('请检查 MAGI-2 Base 的输出规格和参考分组。', 422, code='magi2_base_options')


def capabilities():
    return dict(outputs=[dict(resolution=r, durations=list(range(1, 31))) for r in SIZES],
                defaultResolution='720P', defaultDuration=10, dimensionStep=16)


def output_size(resolution, ratio):
    try:
        return SIZES[resolution][ratio or '16:9']
    except KeyError:
        raise invalid() from None


def parse_conditions(raw):
    try:
        options = json.loads((raw or '').strip() or '{}')
    except (ValueError, RecursionError):
        raise invalid() from None
    if not isinstance(options, dict) or options.keys() - {'first_frame', 'reference_groups'}:
        raise invalid()
    if not isinstance(options.get('reference_groups', []), list):
        raise invalid()
    return options

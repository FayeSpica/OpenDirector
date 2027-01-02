"""Build the same ordered multipart plan for preflight and submission."""
import json

from opendirector.domain.projects import ProjectError
from opendirector.domain.providers.magi2_base import invalid, parse_conditions
from opendirector.domain.references import project_content
from opendirector.domain.rule_facts import MAGI_LIMITS


def reference_fields(result):
    fields = {}
    for kind in ('image', 'video', 'audio'):
        items = [{kind + '_url': uri} for uri in result[kind + 's']]
        if items:
            value = json.dumps(items, separators=(',', ':'))
            if len(value.encode()) > 1024**2:
                raise ProjectError('超过 12 个参考文件时，每类参考编码后不得超过 1 MiB。请压缩素材或减少文件数。',
                                   413, code='magi2_reference_size')
            fields[kind + '_reference'] = value
    return fields


def prepare(task, result, text_context):
    params = task.get('parameters', {})
    options = parse_conditions(params.get('conditions'))
    uploads = result['uploads']
    files, order, ids, durations = [], [], {}, {}
    silent_videos = set()
    counts = dict(image=0, video=0, audio=0)
    for upload in uploads:
        kind = upload['kind']
        files.append(('input_references', (upload['name'], upload['data'], upload['mime'])))
        slot = (kind, counts[kind])
        if kind == 'video' and upload.get('hasAudio') is False:
            silent_videos.add(slot[1])
        ids[slot] = upload['assetId']
        durations[slot] = upload.get('durationMs')
        order.append(slot)
        counts[kind] += 1
    locked = task.get('videoMode') == 'first_frame' and counts['image']
    first = options.pop('first_frame', 0 if locked else False)
    remaining = set(order)
    labels = {}
    if first is not False:
        if type(first) != int or ('image', first) not in remaining:
            raise invalid()
        remaining.remove(('image', first))
        labels[ids['image', first]] = ''
    elif locked:
        raise invalid()
    groups = options.pop('reference_groups', [{k: i} for k, i in order if (k, i) in remaining])
    if counts['image'] - int(first is not False) > MAGI_LIMITS['images'] or counts['video'] > MAGI_LIMITS['videos'] or sum(
            isinstance(group, dict) and set(group) == {'audio'} for group in groups) > MAGI_LIMITS['audios']:
        raise invalid()
    totals = {'video': 0, 'audio': 0}
    for number, group in enumerate(groups, 1):
        if not isinstance(group, dict) or set(group) not in ({'image'}, {'video'}, {'audio'}, {'video', 'audio'}):
            raise invalid()
        if group.get('audio') == 'track' and type(group.get('video')) is int and group['video'] in silent_videos:
            raise ProjectError('参考视频没有音轨，请移除 track 或使用外部音频。', 422, code='magi2_silent_track')
        for kind, index in group.items():
            if kind == 'audio' and index == 'track' and 'video' in group:
                continue
            if type(index) != int or (kind, index) not in remaining:
                raise invalid()
            if kind == 'video' or (kind == 'audio' and 'video' not in group):
                duration = durations[kind, index]
                if not duration or not MAGI_LIMITS['minSeconds'] * 1000 <= duration <= MAGI_LIMITS['clipSeconds'] * 1000:
                    raise invalid()
                totals[kind] += duration
                if totals[kind] > MAGI_LIMITS['totalSeconds'] * 1000:
                    raise invalid()
            remaining.remove((kind, index))
            labels[ids[kind, index]] = f'ref_{number}'
    if remaining:
        raise invalid()
    if len(order) > 12:
        result['magiFields'] = reference_fields(result)
        files = []
    extra = {}
    if order:
        extra['first_frame'] = first
    if groups:
        extra['reference_groups'] = groups
    content = task.get('promptContent')
    prompt = project_content(content, reference_labels=labels)[0] if content is not None else task['prompt']
    result.update(prompt=prompt + ''.join(text_context), magiFiles=files, magiExtra=extra)

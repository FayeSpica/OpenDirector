"""Build the same ordered multipart plan for preflight and submission."""
import json
import math

from opendirector.domain.projects import ProjectError
from opendirector.domain.providers.magi2_base import SIZES, invalid
from opendirector.domain.references import project_content


def shape(value, depth=0):
    if type(value) in (int, float) and 0 <= value <= 1:
        return ()
    if depth >= 3 or not isinstance(value, list) or not value:
        raise invalid()
    children = {shape(item, depth + 1) for item in value}
    if len(children) != 1:
        raise invalid()
    return (len(value), *children.pop())


def masks(options, params, sources, files):
    extra = {}
    video = 'video_noise_mask' in options
    audio = 'audio_noise_mask' in options
    if (video and 'video' not in sources or audio and not sources or sources and not (video or audio)
            or 'audio' in sources and not audio):
        raise invalid()
    if audio and 'audio' not in sources and sources['video'].get('hasAudio') is False:
        raise invalid()
    if not video and not audio:
        if 'edit_region' in options or 'edit_feather_px' in options:
            raise invalid()
        return extra
    fps = params['fps']
    tail = int(fps == 25)
    latents = 1 + math.ceil((params['duration'] * fps - 1 - tail) / 4)
    frames = 1 + tail + 4 * (latents - 1)
    width, height = map(int, params['size'].split('x'))
    if 'edit_region' in options:
        region = options.pop('edit_region')
        if not video or not isinstance(region, list) or len(region) != 4 or any(type(n) != int for n in region):
            raise invalid()
        x, y, w, h = region
        if min(x, y) < 0 or min(w, h) < 1 or x+w > width or y+h > height:
            raise invalid()
        bucket = next(sizes for sizes in SIZES.values() if params['size'] in sizes.values())
        sizes = [tuple(map(int, size.split('x'))) for size in bucket.values()]
        width, height = min(sizes, key=lambda size: abs(math.log(w / h) - math.log(size[0] / size[1])))
        extra['edit_region'] = region
    if 'edit_feather_px' in options:
        feather = options.pop('edit_feather_px')
        if not video or type(feather) != int or feather < 0:
            raise invalid()
        extra['edit_feather_px'] = feather
    for key in ('video_noise_mask', 'audio_noise_mask'):
        if key not in options:
            continue
        value = options.pop(key)
        if key == 'audio_noise_mask':
            if shape(value) not in ((), (math.ceil(frames / fps * 44100 / 1024),)):
                raise invalid()
        else:
            noise = value
            if isinstance(value, dict):
                if set(value) != {'noise', 'alpha'} or len(shape(value['alpha'])) < 2:
                    raise invalid()
                noise = value['noise']
            dims = shape(noise)
            if len(dims) == 1 and dims[0] != latents * (width // 16) * (height // 16):
                raise invalid()
        data = json.dumps(value, separators=(',', ':')).encode()
        if len(data) > 8 * 1024**2:
            raise invalid()
        files.append((key, (key + '.json', data, 'application/json')))
    return extra


def reference_fields(result, sources):
    fields = {}
    for kind in ('image', 'video', 'audio'):
        items = [{kind + '_url': uri}
                 for upload, uri in zip((u for u in result['uploads'] if u['kind'] == kind),
                                        result[kind + 's'], strict=True)
                 if upload is not sources.get(kind)]
        if items:
            value = json.dumps(items, separators=(',', ':'))
            if len(value.encode()) > 1024**2:
                raise ProjectError('超过 12 个参考文件时，每类参考编码后不得超过 1 MiB。请压缩素材或减少文件数。',
                                   413, code='magi2_reference_size')
            fields[kind + '_reference'] = value
    return fields


def prepare(task, result, text_context):
    params = task.get('parameters', {})
    try:
        options = json.loads(params.get('conditions', '{}'))
    except (ValueError, RecursionError):
        raise invalid() from None
    if not isinstance(options, dict):
        raise invalid()
    uploads = result['uploads']
    sources = {}
    for kind in ('video', 'audio'):
        key = 'source_' + kind
        if key in options:
            index = options.pop(key)
            items = [u for u in uploads if u['kind'] == kind]
            if type(index) != int or not 0 <= index < len(items):
                raise invalid()
            sources[kind] = items[index]
    files, order, ids, durations = [], [], {}, {}
    silent_videos = set()
    counts = dict(image=0, video=0, audio=0)
    for upload in uploads:
        kind = upload['kind']
        source = upload is sources.get(kind)
        files.append(('source_' + kind if source else 'input_references',
                      (upload['name'], upload['data'], upload['mime'])))
        if not source:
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
        if type(first) != int or ('image', first) not in remaining or 'video_noise_mask' in options:
            raise invalid()
        remaining.remove(('image', first))
        labels[ids['image', first]] = ''
    elif locked:
        raise invalid()
    groups = options.pop('reference_groups', [{k: i} for k, i in order if (k, i) in remaining])
    if not isinstance(groups, list):
        raise invalid()
    if counts['image'] - int(first is not False) > 50 or counts['video'] > 10 or sum(
            isinstance(group, dict) and set(group) == {'audio'} for group in groups) > 10:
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
                if not duration or not 2000 <= duration <= 30000:
                    raise invalid()
                totals[kind] += duration
                if totals[kind] > 60000:
                    raise invalid()
            remaining.remove((kind, index))
            labels[ids[kind, index]] = f'ref_{number}'
    if remaining:
        raise invalid()
    if len(order) > 12:
        result['magiFields'] = reference_fields(result, sources)
        files = [part for part in files if part[0] != 'input_references']
    extra = masks(options, params, sources, files)
    if options:
        raise invalid()
    if order:
        extra['first_frame'] = first
    if groups:
        extra['reference_groups'] = groups
    for source in sources.values():
        labels[source['assetId']] = ''
    content = task.get('promptContent')
    prompt = project_content(content, reference_labels=labels)[0] if content is not None else task['prompt']
    result.update(prompt=prompt + ''.join(text_context), magiFiles=files, magiExtra=extra)

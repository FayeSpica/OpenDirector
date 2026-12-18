"""Check source coverage and guide dependencies before building a replacement batch."""
import argparse
from graphlib import TopologicalSorter
import json
from pathlib import Path


def interval(pair, limit, label):
    if (not isinstance(pair, list) or len(pair) != 2 or not all(type(v) is int for v in pair)
            or not 0 <= pair[0] < pair[1] <= limit):
        raise ValueError(f'{label} needs a nonempty integer range within [0, {limit}).')
    return tuple(pair)


def ranges(entries, total, label):
    result = []
    for pair in entries:
        start, end = interval(pair, total, label)
        if result and start < result[-1][1]:
            raise ValueError(f'{label} overlaps or is out of order at frame {start}.')
        if result and start == result[-1][1]:
            start = result.pop()[0]
        result.append((start, end))
    return result


def validate_plan(plan):
    if not isinstance(plan, dict) or type(plan.get('totalFrames')) is not int or plan['totalFrames'] <= 0:
        raise ValueError('totalFrames must be a positive integer.')
    total = plan['totalFrames']
    for key in ('segments', 'timeline', 'sourceOnly'):
        if not isinstance(plan.get(key), list):
            raise ValueError(f'{key} must be a list.')
    windows = {}
    for row in plan['segments']:
        if not isinstance(row, dict) or not isinstance(row.get('id'), str) or not row['id'].strip():
            raise ValueError('Each segment needs a nonempty string id.')
        key = row['id']
        if key in windows:
            raise ValueError(f'Duplicate segment {key}.')
        start, end = interval(row.get('source'), total, key)
        raw = row.get('rawFrames')
        if type(raw) is not int or raw < end - start:
            raise ValueError(f'{key} rawFrames must cover its source.')
        reverse = row.get('reverseLimit', end - start)
        if type(reverse) is not int or reverse != end - start:
            raise ValueError(f'{key} reverseLimit must exclude padding and cover its source.')
        windows[key] = (start, end, raw)

    graph = TopologicalSorter()
    for row in plan['segments']:
        key = row['id']
        graph.add(key)
        if 'guide' not in row:
            continue
        guide = row['guide']
        donor = guide.get('segment') if isinstance(guide, dict) else None
        if not isinstance(donor, str) or donor not in windows:
            raise ValueError(f'{key} requires an existing guide segment.')
        frames = guide.get('frames')
        limit = min(360, windows[donor][2])
        if (not isinstance(frames, list) or len(frames) != 2 or frames[0] == frames[1]
                or not all(type(f) is int and 0 <= f < limit for f in frames)):
            raise ValueError(f'{key} needs two distinct guide frames in {donor} within [0, {limit}).')
        graph.add(key, donor)
    graph.prepare()

    cursor = 0
    copied = []
    used = set()
    for index, row in enumerate(plan['timeline']):
        if not isinstance(row, dict):
            raise ValueError(f'timeline[{index}] must be an object.')
        start, end = interval(row.get('source'), total, f'timeline[{index}]')
        if start != cursor:
            raise ValueError(f'timeline[{index}] starts at {start}, expected {cursor}.')
        cursor = end
        if row.get('owner') == 'source':
            if 'segment' in row or 'keep' in row:
                raise ValueError('Source intervals cannot select generated frames.')
            copied.append(row['source'])
            continue
        key = row.get('segment')
        if row.get('owner') != 'generated' or not isinstance(key, str) or key not in windows:
            raise ValueError(f'timeline[{index}] needs a source or a known generated segment.')
        left, right, raw = windows[key]
        keep = interval(row.get('keep'), raw, f'{key} keep')
        if not left <= start < end <= right or keep != (start - left, end - left):
            raise ValueError(f'{key} keep must map to source [{start}, {end}) in playback order.')
        used.add(key)
    if cursor != total:
        raise ValueError(f'Timeline ends at {cursor}, expected {total}.')
    if ranges(copied, total, 'timeline') != ranges(plan['sourceOnly'], total, 'sourceOnly'):
        raise ValueError('Original footage must match sourceOnly exactly.')
    if not windows or used != windows.keys():
        raise ValueError('Use at least one generated segment and retain frames from each segment.')
    return total, len(plan['timeline'])


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('plan', type=Path)
    args = parser.parse_args()
    try:
        frames, count = validate_plan(json.loads(args.plan.read_text(encoding='utf-8')))
    except (OSError, ValueError) as error:
        parser.error(str(error))
    print(json.dumps(dict(totalFrames=frames, intervals=count)))

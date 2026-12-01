"""Check H3 character replacement prompt structure or exact wording against an approved baseline."""

import argparse
import json
import re
from itertools import zip_longest
from pathlib import Path


SHOT = re.compile(r"\[(?:Shot\s+|镜头\s*)(\d+)\]", re.IGNORECASE)
SUBJECT = r"<Subject ([1-9][0-9]*)>"
VISIBLE = re.compile(rf"{SUBJECT} as {SUBJECT}")
SHOT_BODY = re.compile(r"Visible: (.+)\. Out of frame: (.+)\.")
TIMECODE = re.compile(r"(?<!\d)(?:\d{1,2}:)?\d{1,2}:[0-5]\d(?:[.,]\d+)?(?!\d)")


HEADERS = (
    "subject_definitions:", "summary:", "retention_analysis:",
    "detailed_description:", "overall_soundscape:", "non_diegetic_music:",
)
SUBJECT_PREFIX = re.compile(r"<Subject ([1-9][0-9]*)>: (\S.*)")
VIDEO_PREFIX = re.compile(r"<Video 1>: (\S.*)")


def structure_errors(prompt: str):
    lines = [line for line in prompt.splitlines() if line.strip()]
    positions = [i for i, line in enumerate(lines) if line.strip() in HEADERS]
    if tuple(lines[i] for i in positions) != HEADERS or positions[0] != 0:
        yield "keep the six exact section headers in order"
        return

    sections = {lines[start]: lines[start + 1:end]
                for start, end in zip(positions, positions[1:] + [len(lines)])}
    for header, body in sections.items():
        if not body:
            yield f"{header} needs content"

    subject_counts = []
    for header in ("subject_definitions:", "retention_analysis:"):
        body = sections[header]
        if not body:
            continue
        rows = [SUBJECT_PREFIX.fullmatch(line) for line in body[:-1]]
        if (not rows or any(not row or int(row[1]) != i for i, row in enumerate(rows, 1))
                or not VIDEO_PREFIX.fullmatch(body[-1])):
            yield f"{header} requires consecutive <Subject N>: rows followed by exactly one <Video 1>: row"
        subject_counts.append(len(rows))
    if len(subject_counts) == 2 and len(set(subject_counts)) != 1:
        yield "use the same subject rows in subject_definitions: and retention_analysis:"


def errors(prompt: str):
    yield from structure_errors(prompt)
    definitions = prompt.partition("subject_definitions:")[2].partition("summary:")[0]
    count = len([line for line in definitions.splitlines() if SUBJECT_PREFIX.fullmatch(line)])
    targets = count // 2
    sources = set(range(targets + 1, count + 1))
    summary = prompt.partition("summary:")[2].partition("retention_analysis:")[0]
    if not targets or count % 2 or any(
        f"Replace <Subject {targets + i}> with <Subject {i}>." not in summary
        or f"<Subject {i}>: The target identity from <Picture {i}>, with " not in definitions
        for i in range(1, targets + 1)
    ):
        yield "define separate portrait and source subjects and map each source to its target"
    expected_shot = 1
    seen = set()
    lines = prompt.splitlines()
    for number, line in enumerate(lines, 1):
        if TIMECODE.search(line):
            yield f"line {number}: move timecodes to the segment plan"
        markers = list(SHOT.finditer(line))
        if not markers:
            continue
        marker = markers[0]
        if int(marker.group(1)) != expected_shot:
            yield f"line {number}: expected [Shot {expected_shot}], found {marker.group(0)}"
        expected_shot += 1
        body = SHOT_BODY.fullmatch(line[marker.end():].strip())
        if len(markers) != 1 or line[:marker.start()].strip() or not body:
            yield f"line {number}: state who is visible and who is out of frame"
            continue
        visible = [] if body[1] == "none" else [VISIBLE.fullmatch(part) for part in body[1].split(", ")]
        offscreen = [] if body[2] == "none" else [re.fullmatch(SUBJECT, part) for part in body[2].split(", ")]
        if (any(not pair or int(pair[1]) != targets + int(pair[2]) or not 1 <= int(pair[2]) <= targets
                for pair in visible) or any(not row for row in offscreen)):
            yield f"line {number}: use defined source subjects and their assigned target identities"
            continue
        shown = [int(pair[1]) for pair in visible]
        listed = shown + [int(row[1]) for row in offscreen]
        if len(listed) != len(sources) or set(listed) != sources:
            yield f"line {number}: list each source subject exactly once as visible or out of frame"
        seen.update(shown)
        visual = lines[number] if number < len(lines) else ""
        if (not re.match(r"Source framing: .+\. Source background: .+\.", visual)
                or any(f"Keep <Subject {source}> as <Subject {source - targets}>" not in visual
                       for source in shown)):
            yield f"line {number}: specify source framing, background and each visible identity's appearance"
    if expected_shot == 1 or seen != sources:
        yield "shot visibility must cover every bound source subject"


def read_prompts(path: Path) -> dict[str, str]:
    content = path.read_text(encoding="utf-8-sig")
    if path.suffix.lower() != ".json":
        return {"prompt": content}
    prompts = json.loads(content)
    if not isinstance(prompts, dict) or not prompts or not all(isinstance(p, str) for p in prompts.values()):
        raise ValueError(f"{path}: expected a nonempty object of segment IDs and prompt strings")
    return prompts


def baseline_errors(actual: dict[str, str], expected: dict[str, str]):
    for segment in sorted(expected.keys() - actual.keys()):
        yield f"{segment}: missing segment"
    for segment in sorted(actual.keys() - expected.keys()):
        yield f"{segment}: unexpected segment"
    for segment in sorted(actual.keys() & expected.keys()):
        actual_lines = actual[segment].split("\n")
        expected_lines = expected[segment].split("\n")
        for number, (found, approved) in enumerate(zip_longest(actual_lines, expected_lines), 1):
            if found != approved:
                yield f"{segment}: line {number} differs\n  expected {approved!r}\n  found    {found!r}"
                break


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("prompts", type=Path, help="A prompt text file or a .json map of segment IDs to prompt strings")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--template-only", action="store_true", help="Check the fixed headers and subject rows only")
    mode.add_argument("--expected", type=Path, help="Require exact wording from an independently approved text or JSON baseline")
    args = parser.parse_args()
    try:
        prompts = read_prompts(args.prompts)
        if args.expected:
            problems = list(baseline_errors(prompts, read_prompts(args.expected)))
        else:
            check = structure_errors if args.template_only else errors
            problems = [f"{segment}: {issue}" for segment, prompt in prompts.items() for issue in check(prompt)]
    except (OSError, ValueError) as error:
        parser.error(str(error))
    if problems:
        parser.exit(1, "\n".join(problems) + "\n")
    print(f"PASS: {len(prompts)} prompt(s)")


if __name__ == "__main__":
    main()

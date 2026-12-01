"""Score aligned face tracks in two or more video outputs."""
import argparse
import csv
from collections import Counter, defaultdict
import hashlib
import json
from pathlib import Path

import cv2
import numpy as np


def fingerprint(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def frames(path):
    reader = cv2.VideoCapture(str(path))
    try:
        if not reader.isOpened():
            raise ValueError(f"Cannot open {path}")
        while True:
            ok, frame = reader.read()
            if not ok:
                break
            yield frame
    finally:
        reader.release()


def stats(rows):
    scored = [row for row in rows if row["target"] is not None]
    scores = [row["target"] for row in scored]
    margins = [row["margin"] for row in scored if row["margin"] is not None]
    return {
        "scored": len(scored),
        "expected": len(rows),
        "coverage": len(scored) / len(rows) if rows else None,
        "median": float(np.median(scores)) if scores else None,
        "p10": float(np.percentile(scores, 10)) if scores else None,
        "margin_p10": float(np.percentile(margins, 10)) if margins else None,
        "swap_rate": sum(value < 0 for value in margins) / len(margins) if margins else None,
        "ties": margins.count(0),
    }


def run(args):
    manifest = json.loads(args.manifest.read_text())
    base = args.manifest.parent
    detector = cv2.FaceDetectorYN.create(str(args.detector), "", (320, 320), args.confidence)
    recognizer = cv2.FaceRecognizerSF.create(str(args.recognizer), "")

    def detect(image):
        detector.setInputSize((image.shape[1], image.shape[0]))
        _, faces = detector.detect(image)
        return [] if faces is None else [face for face in faces if min(face[2:4]) >= args.min_face]

    def embedding(image, face):
        feature = recognizer.feature(recognizer.alignCrop(image, face)).ravel()
        return feature / np.linalg.norm(feature)

    paths = {key: base / value for key, value in manifest["portraits"].items()}
    portraits = {}
    for key, path in paths.items():
        image = cv2.imread(str(path))
        if image is None or len(found := detect(image)) != 1:
            raise ValueError(f"Reference {key} must contain exactly one detectable face")
        portraits[key] = embedding(image, found[0])

    tracks = manifest["tracks"]
    if not tracks or set(tracks.values()) - portraits.keys():
        raise ValueError("Every track must map to a supplied portrait")
    step = args.stride
    source = base / manifest["source"]
    source_length = sum(1 for _ in frames(source))
    samples = {}
    for shot in manifest["shots"]:
        start, end = shot["source"]
        if not 0 <= start < end <= source_length:
            raise ValueError(f"Invalid source interval {start}, {end}")
        for number in (*range(start, end, step), end - 1):
            for track, box in shot["tracks"].items():
                if track not in tracks or len(box) != 4 or not (0 <= box[0] < box[2] <= 1 and 0 <= box[1] < box[3] <= 1):
                    raise ValueError(f"Invalid ROI for {track}")
                samples[number, track] = (shot, box)

    rows = []
    output_reports = {}
    for label, output in manifest["outputs"].items():
        path = base / output["file"]
        keep = output["keep"]
        if keep < 1:
            raise ValueError(f"Invalid retained frame count for {label}")
        checks = defaultdict(list)
        unexpected = []
        no_face = set()
        for start, end in manifest["no_face"]:
            if not 0 <= start < end <= min(keep, source_length):
                raise ValueError(f"Invalid no-face interval {start}, {end}")
            no_face.update(range(start, end))
        cut_errors = {key: output["cuts"][key] - value for key, value in manifest["cuts"].items()}
        output_reports[label] = {
            "sha256": fingerprint(path),
            "unexpected_face_frames": unexpected,
            "cut_delta_frames": cut_errors,
            "cut_delta_ms": {key: value * 1000 / manifest["fps"] for key, value in cut_errors.items()},
        }
        for (number, track), (shot, box) in sorted(samples.items()):
            start = shot["source"][0]
            shot_start, shot_end = shot["outputs"][label]
            if not 0 <= shot_start < shot_end <= keep:
                raise ValueError(f"Invalid output shot interval for {label}: {shot_start}, {shot_end}")
            offset = shot_start + number - start
            row = dict(output=label, track=track, source_frame=number, output_frame=None,
                       target=None, other=None, margin=None, reason="no_corresponding_frame")
            rows.append(row)
            if offset < shot_end:
                row["output_frame"] = offset
                checks[offset].append((row, track, box))

        decoded = 0
        for offset, image in enumerate(frames(path)):
            if offset >= keep:
                break
            decoded += 1
            if offset not in checks and offset not in no_face:
                continue
            faces = detect(image)
            if offset in no_face and faces:
                unexpected.append(offset)
            for row, track, box in checks[offset]:
                height, width = image.shape[:2]
                matches = [face for face in faces
                           if box[0] <= (face[0] + face[2] / 2) / width < box[2]
                           and box[1] <= (face[1] + face[3] / 2) / height < box[3]]
                if len(matches) != 1:
                    row["reason"] = "ambiguous" if matches else "no_face"
                    continue
                row["reason"] = ""
                feature = embedding(image, matches[0])
                scores = {name: float(np.clip(feature @ ref, -1, 1)) for name, ref in portraits.items()}
                target = tracks[track]
                row["target"] = scores.pop(target)
                if scores:
                    row["other"] = max(scores.values())
                    row["margin"] = row["target"] - row["other"]

        if decoded != keep:
            raise ValueError(f"{label} contains only {decoded} of {keep} retained frames")

    scored_counts = Counter((row["source_frame"], row["track"])
                            for row in rows if row["target"] is not None)
    paired = {key for key, count in scored_counts.items() if count == len(output_reports)}
    for label, report in output_reports.items():
        report["tracks"] = {}
        for track in tracks:
            selected = [row for row in rows if row["output"] == label and row["track"] == track]
            report["tracks"][track] = {
                "all": stats(selected),
                "paired": stats([r for r in selected if (r["source_frame"], track) in paired]),
            }
    args.output.mkdir(parents=True, exist_ok=True)
    with (args.output / "frames.csv").open("w", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=["output", "track", "source_frame", "output_frame",
                                                     "target", "other", "margin", "reason"])
        writer.writeheader()
        writer.writerows(rows)
    report = {"opencv": cv2.__version__, "confidence": args.confidence, "min_face": args.min_face,
              "stride": step, "source_sha256": fingerprint(source),
              "manifest_sha256": fingerprint(args.manifest),
              "detector_sha256": fingerprint(args.detector), "recognizer_sha256": fingerprint(args.recognizer),
              "portraits": {key: fingerprint(path) for key, path in paths.items()}, "outputs": output_reports}
    (args.output / "summary.json").write_text(json.dumps(report, indent=2) + "\n")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest", type=Path)
    parser.add_argument("--detector", type=Path, required=True, help="YuNet ONNX weights")
    parser.add_argument("--recognizer", type=Path, required=True, help="SFace ONNX weights")
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--confidence", type=float, default=0.8)
    parser.add_argument("--min-face", type=int, default=24)
    parser.add_argument("--stride", type=int, default=1)
    args = parser.parse_args()
    if args.stride < 1 or args.min_face < 1 or not 0 < args.confidence <= 1:
        parser.error("Stride and minimum face size must be positive, and confidence must be in (0, 1]")
    run(args)


if __name__ == "__main__":
    main()

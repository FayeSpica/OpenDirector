# Face identity benchmark

Score existing video outputs with OpenCV YuNet and SFace. Install `opencv-python-headless==4.13.0.92` in a separate Python environment. Get the ONNX files from the OpenCV Zoo [YuNet](https://github.com/opencv/opencv_zoo/tree/main/models/face_detection_yunet) and [SFace](https://github.com/opencv/opencv_zoo/tree/main/models/face_recognition_sface) directories.

```sh
python scripts/bench_face_identity.py case.json --detector yunet.onnx --recognizer sface.onnx --output report
```

Example `case.json` for a 103-frame excerpt. All input paths are relative to the manifest. Use source and outputs with the same frame rate.

```json
{
  "fps": 24,
  "source": "source.mp4",
  "portraits": {"A": "portrait-a.png", "B": "portrait-b.png"},
  "tracks": {"T1": "A", "T2": "B"},
  "no_face": [[0, 6]],
  "cuts": {"two-shot": 6},
  "shots": [{
    "source": [6, 103],
    "tracks": {"T1": [0, 0, 0.5, 1], "T2": [0.5, 0, 1, 1]},
    "outputs": {"baseline": [9, 103], "candidate": [5, 103]}
  }],
  "outputs": {
    "baseline": {"file": "baseline.mp4", "keep": 103, "cuts": {"two-shot": 9}},
    "candidate": {"file": "candidate.mp4", "keep": 103, "cuts": {"two-shot": 5}}
  }
}
```

Annotate half-open frame intervals and normalized `[x0, y0, x1, y1]` face regions. The regions assign detections to source tracks independently of identity scores. Split an interval when track positions change or a person leaves view. Source and output intervals align at their first frame. Missing corresponding frames count against coverage. The tool assumes constant timing within each interval. Supply short intervals or frame-level annotations when timing or positions change.

`frames.csv` records scores, margins, and missing-frame reasons. `summary.json` reports full and paired distributions, coverage, swap rate, unexpected face frame numbers, cut offsets, and input/model fingerprints. Review ambiguous frames and face detections in empty shots visually. This benchmark measures facial identity and does not evaluate clothing, action, or background. Compare only scores from the same model and settings.

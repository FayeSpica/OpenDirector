# Replacement completeness benchmark

Use the calling Agent’s image-reading capability to judge each required part on aligned source, portrait, and generated images. Prepare the source and output crops around the annotated person. Include the full area under evaluation, such as the ears and neck when checking hair or an eyewear chain. Reference portraits should show only the target, and each A/B variant should use the same source frames, track IDs, and part requirements.

```sh
python scripts/bench_replacement_coverage.py --rubric
python scripts/bench_replacement_coverage.py case.json --output report.json
```

Read the rubric, inspect the three images with the Agent’s image tool, and fill in a verdict and visible evidence for every requested part. The CLI validates and aggregates the judgments locally. Example scored manifest:

```json
{
  "samples": [{
    "variant": "candidate",
    "track": "T2",
    "frame": 45,
    "source": "source-45-t2.png",
    "portrait": "portrait-b.png",
    "output": "candidate-44-t2.png",
    "parts": {
      "hair": "Match the target hair, including behind the ears.",
      "eyewear": "Match the target glasses and remove the source chain."
    },
    "findings": {
      "hair": {"verdict": "source_residual", "score": 4.0, "evidence": "A brown strand remains behind the ear."},
      "eyewear": {"verdict": "uncertain", "score": null, "evidence": "The ear and arm of the glasses are partly hidden."}
    }
  }]
}
```

Paths are relative to the manifest. Frame numbers refer to the source. Annotate only expected tracks and the parts in scope for each sample. A shot that needs temporal alignment can use different source and output frame numbers in the image filenames. Use the same sample grid when comparing variants.

Each part receives a verdict, a score from 0.0 to 10.0, and visible evidence. Use one decimal place for assessable parts and JSON `null` for uncertain parts. The report keeps residual counts and half-open intervals of consecutive observed source frames. A visually plausible accessory residual can pass at 6.0 or above when removal was not explicitly required. Score visible breaks in appearance coherence below 6.0, such as a distinct source lock below a target short hairstyle or a floating or intersecting accessory. An explicit requirement takes priority over these examples.

## Acceptance decision

Freeze the sampling grid before comparing variants. Add a top-level `expected` list with each required `track`, `frame`, and `parts` mapping. Use the same grid for every variant. The lowest observed part score across the grid sets the overall score.

- `unusable` if any observed part scores below **6.0**.
- `usable` if every required part on the declared sampling grid is assessed and scores **6.0 or higher**.
- `needs_review` if the observed scores pass but the grid is absent or a judgment is missing or uncertain. The reported score describes the assessed parts.

A score of 6.0 means a minor visible defect is still acceptable. A score of 5.9 means the defect makes that part unacceptable. Run with `--rubric` for the full scoring anchors.

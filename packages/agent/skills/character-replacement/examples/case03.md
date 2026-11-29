# Case03 · H3 Agentic Continuation

> Use the prepared Case03 assets to replace the five assigned performers. Start from B, continue backward into A and forward through C → D → E. Deliver an editable timeline and MP4 in A → B → C → D → E order.
>
> **Historical baseline notice:** Case03 reproduces an approved legacy ComfyUI baseline verbatim, so it intentionally retains legacy prompts (`case03_prompts.json`), tail-frame padding (A/B/C), and windows longer than six seconds (C/D/E). **Do not imitate those exceptions for new footage.** Validate Case03 with `validate_frame_plan.py case03-frame-plan.json` (without `--enforce-window-limit`) and `check_prompt.py saved-prompts.json --expected case03_prompts.json`.

The [segment plan](case03-segment-plan.md) records the source windows, portrait order, guides and cuts. The five steps use the [original Case03 prompts](case03_prompts.json) with seed 0. The plan covers all 648 source frames at 24 FPS.

Use the builder below to create the group in the current project. The old canvas archive is a historical reference.

## Prepare the Pipeline

Use a FastH3 Omni configuration with `inputRules.profile: fasth3-omni` and `inputRules.videoCapabilities.timelineGuides: true`. Check it with `opendirector model list --kind video`. Normalize the complete Case03 source to 648 frames at 24 FPS CFR and prepare the [five model inputs](case03-segment-plan.md#source-windows-and-identity-mapping). Reverse audio and video together for A and B before padding. Register the master, five clips, five portraits and delivery audio in the project.

| Portrait | Source performer | Steps |
| --- | --- | --- |
| `<Picture 1>` | Center performer originally in a pale suit | A, B, C, D, E |
| `<Picture 2>` | Right foreground | B, C |
| `<Picture 3>` | Left background | B, C |
| `<Picture 4>` | Left foreground | B, C |
| `<Picture 5>` | Right background | B, C |

Each request uses its own prepared clip as `<Video 1>`. The images follow the order above. A continuation guide takes two frames from the specified upstream result in that execution.

Set `CASE03_DIR` to the skill’s `examples` directory. The builder outputs the canvas batch, assembly command and review text. The default is 480P (832 × 480). Use `--resolution 768P` for 1344 × 768.

```sh
opendirector project show | python3 "$CASE03_DIR/case03_canvas.py" \
  --model "$MODEL_CONFIG_ID" --master "$MASTER_ASSET_ID" \
  --source-a "$SOURCE_A_ID" --source-b "$SOURCE_B_ID" \
  --source-c "$SOURCE_C_ID" --source-d "$SOURCE_D_ID" --source-e "$SOURCE_E_ID" \
  --portrait "$PORTRAIT_1_ID" --portrait "$PORTRAIT_2_ID" --portrait "$PORTRAIT_3_ID" \
  --portrait "$PORTRAIT_4_ID" --portrait "$PORTRAIT_5_ID" \
  --soundtrack "$SOUNDTRACK_ID" --assembly-file case03.assembly.json --plan-file case03.plan.md > case03.batch.json &&
opendirector creation batch --file case03.batch.json &&
opendirector group configure-assembly --file case03.assembly.json
```

Save `case03.plan.md` as a readable text node in the group. Follow the [execution guide](../workflow.md#3-execute-and-review) to preview the group Pipeline. Check that B is its guide-exempt anchor, the four guide dependencies match, and assembly is the terminal step. Use the returned `pipelineExecutionId` to track execution. Expect five timeline clips and a 648-frame MP4 at 24 FPS with the delivery audio.

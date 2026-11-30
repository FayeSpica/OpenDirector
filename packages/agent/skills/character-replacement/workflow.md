# OpenDirector canvas workflow

For `generation-spec update --file`, read the current spec and copy it under `payload.spec`, changing only the intended fields. Preserve `currentResultId` after a take was adopted, along with `kind`, `purpose`, and `projectId` and provide its current version in `expectedVersions`. Use a new operation ID after correcting an invalid payload.

If a native agent login shell resolves a different OpenDirector CLI, use the turn-local `./.opendirector-bin/opendirector` when present (on Windows, `.opendirector-bin/opendirector.cmd`). This launcher uses the same Python environment as the serving OpenDirector instance.

## 1. Select the project and model

Use the current project and reuse its existing source video and portrait nodes. Read `opendirector project show` and `opendirector model list --kind video`. Use `opendirector model show <configuration-id>` for one configuration and CLI `--help-field payload` for command schemas. Check `pipeline.plan`, `pipeline.start` and `pipeline.execution.get` in `opendirector capabilities`.

Before preparing clips, test whether the Agent can inspect a portrait. For a project asset, run `opendirector query asset.preview --object-id <portrait-asset-id>` and open `preview.path` with the image-reading tool. If the Agent cannot inspect it, ask for an image-capable Agent model and pause.

Check `inputRules` for reference mode, input limits, duration, resolution and audio. If switching to a compatible model requires approval, ask before editing the canvas.

Use `videoMode: reference` for Ref2VA. For guide continuation, choose `fasth3-omni` with `inputRules.videoCapabilities.timelineGuides: true`.

Check model availability once before planning. If the declaration is `unknown` because the protocol is unavailable, use the compatible configuration's `inputRules` and continue through the normal group preflight. Report a concrete rejection from preflight or submission. Use [a guided job](#source-video-continuation-with-timeline-guides) to verify guide delivery. When reproducing a take, check the deployment, character-swap adapter settings, resolution and seed. For FastH3 head replacement, select 768P when the model supports it and the user leaves resolution open. Check the effective resolution in the generation receipt before comparing identity or cut timing across runs.

## 2. Build the canvas

Follow the [segment plan](video-segment.md). If an original is only in the project library, get its asset ID and revision from `project show` and download the original bytes to a new path with the matching extension:

```sh
opendirector asset download --id "$SOURCE_ASSET_ID" --revision "$SOURCE_ASSET_REVISION" --output source.mp4 &&
ffprobe -v error -show_streams -of json source.mp4
```

The command also downloads portraits and needs no editing lease. In Agent Shell, keep downloads and inspection files in the execution directory. In a terminal, pass `--project` before `asset` when selecting a project.

In Agent Shell, register a prepared clip or an [eligible portrait derivative](prompt-writing.md#resolve-the-replacement-scope) with `opendirector asset import <file> --kind <video-or-image>`. Add `--source-item-id` and `--source-asset-id` for a derivative of an existing canvas node. Show the registered asset as a material node and bind it to the planned video or portrait slot. Each segment's prepared source clip is `<Video 1>`. Record each applied import receipt and use its asset ID and fingerprint when building the graph. If a retry creates duplicate rows, reuse a verified asset with the same fingerprint and source provenance. Continue building the graph with that asset and leave cleanup for a separate operation.

Before importing a source clip, run `ffprobe -v error -show_streams -of json <clip>` to check [embedded source audio](video-segment.md#keep-source-audio-in-reference-clips). Verify sync near cuts and speech, and bind the checked clip version as `<Video 1>`. Add a separate audio reference only for a different sound source. Keep `generateAudio: true` (the FastH3 adapter rejects `generateAudio: false`); the timeline controls delivery audio.

Use `canvas create-generation --file` for pinned references, explicit output settings and H3 guidance. For a pinned reference to a canvas item, set `source` to the full `AssetRef` object and `sourceVersion` to the canvas item version. Edit an existing spec with `generation-spec update`, passing the full spec and its current revision.

Build the draft group with these required invariants:

- **Group & specs.** Put the generation nodes and timeline in an unlocked, visible top-level group. Give each segment its own generation spec with `videoMode: reference`, an explicit integer `parameters.seed` (omit unsupported sampling fields), and one pinned source video.
- **References & H3 guides.** Pin every appearance reference and preserve its order. Clear `materialOverride` and wait for any unfinished jobs on those specs before publishing. Save empty `parameters.h3Segment: {}` only on the explicit `guideExemptItemId` of a saved assembly that sets `requireTimelineGuides: true`. An independent step in a group without that assembly omits `h3Segment`, including when downstream steps use its output as a guide. Save `{guideReferenceId, sourceFrames}` on continuations. Read specs back before publication; if video reference count exceeds the limit, verify `h3Segment` and the single pinned source video first.
- **Timeline & delivery audio.** Give each group its own visible timeline (created via `creation.batch` with `editor.create` and `canvas.show`) and an unused `outputItemId`. Set timeline width/height to the model's effective output size for the chosen resolution and aspect ratio, and set timeline FPS to the normalized source FPS. Inspect the schema with `opendirector editor save --help-field payload.document@timeline`. Start with one empty `visual` track, no overlays, and one `audio` track containing a single clip from timeline zero (`inPoint: 0`, `outPoint` = `frameCount / fps`, `speed: 1`, `volume: 1`, unmuted) bound to the exact delivery soundtrack asset version. Set the editor `inputConnections` entry's `sourceId` to the audio canvas node ID and `slotId` to the audio clip ID with the same asset version. Verify the audio asset duration covers `outPoint`.

### Verify saved connections

Read `project show` after building the canvas. Each clip cut from a project video node needs a visible material node and an asset whose `provenance.sourceItemId` identifies the original. Each planned portrait, source clip or guide link needs an active reference to the intended generation spec (`source.id` for `follow_current`, `sourceVersion.id` for `pinned`). Check the resolved guide when the donor result is ready.

If links appear missing, check saved references and visible endpoints first, then the **Show connections** control. If the run stops before publication, report the last saved step and the missing nodes or references.

### Save the visible plan and check the Pipeline

When building the canvas in one batch, create each group before its children. For child positions planned on the full canvas, set `payload.positionSpace: "canvas"` alongside `payload.item` on `canvas.show` (or on the `canvas.createGeneration` payload). For positions planned from the group’s top-left corner, set `positionSpace: "parent"`. When reparenting without moving the card, use `canvas.update` with `parentId` and `preserveCanvasPosition: true`. Check the returned `canvasPlacements` before generation and correct any unintended overflow or overlap.

Save the plan as a readable text node in the same group before making a model call. Use `asset.writeText` and `canvas.show` with the returned text AssetRef, or the equivalent canvas actions. Give the node enough space to read the source ranges, person-to-portrait assignments, first input frame, guide source and frame pair, keep windows and original-audio policy. Read back both the text and the saved generation specs and references.

- Check frame ownership and prepared window geometry with `validate_frame_plan.py frame-plan.json --enforce-window-limit --inspection shot-inspection.json --normalized-source "$NORMALIZED_SOURCE"`. Use consecutive real source frames, synchronized embedded audio, and the required `17k+5` alignment and six-second cap. Inspect both sides of cuts and the actual first input frame, including reversed clips.
- Follow each person across cuts and position changes. Compare the saved prompt's `[Shot N]` mapping, ordered portrait bindings, and visible occluder against the inspected clip. Render structured inputs with `build_head_prompts.py` and compare the saved text. Keep these structured inputs in the planning evidence.
- For automatic assembly, save `group.configureAssembly` with the current group version, timeline and output item IDs, and ordered generated clips with `inFrame` and `outFrame`. Include `reverse` and `frameLimit` for a reversed prefix. For a guided chain, set `requireTimelineGuides: true` and designate its single anchor with `guideExemptItemId`. The assembler accepts generated clips only and this recipe supports one guide-exempt anchor. For source-only ranges or mixed independent anchors and guided chains, keep the complete edit plan and assemble verified segments in the editable timeline. Do not attach an incomplete automatic assembly recipe.
- For automatic assembly, validate the saved group recipe with `validate_frame_plan.py frame-plan.json --project-snapshot saved-project.json --pipeline-group-id "$GROUP_ID"`. For a mixed timeline, stage the source-only cuts first. Multiple clips can reuse the same pinned asset with different trim ranges. Keep at most one assembly input connection per source canvas item, and bind the other trims directly to the asset. Confirm every out point fits the imported asset duration and use `--timeline-id "$TIMELINE_ID" --preflight` with the saved snapshot.
- Read `pipeline.plan` with the intended scope and cache policy. Check that the planned generation node IDs and guide dependencies match the saved canvas, that the assembly step appears only when intended, and that `issues` is empty. Stop after saving the plan or prompts if that was the request. Wait when the user requested approval before generation.

## 3. Execute and review

For a whole-film request, preview and start one group-scoped execution containing all planned generation nodes. Review opening candidates from that execution. Selection scope is for a user-requested partial run or an explicit donor approval requirement. Use the same group scope in preview and start:

```sh
opendirector query pipeline.plan --file pipeline-plan.json
opendirector --operation-id "$START_ID" pipeline start --file pipeline-start.json
opendirector query pipeline.execution.get --object-id "$EXECUTION_ID"
```

`pipeline-plan.json` contains `{"scope":{"kind":"group","groupId":"GROUP_UUID"},"cachePolicy":"reuse"}`. Put that object under `payload` in `pipeline-start.json`. Read `pipelineExecutionId` from the receipt, retain the operation ID if the response is lost, and query the same execution after a refresh. Never start another paid job while its acceptance is unresolved. Use `pipeline pause` and `pipeline resume` with that execution ID. Use `pipeline retry` only for confirmed failed or skipped work, after checking whether the saved inputs are still appropriate.

If donor approval is required, use separate selection-scoped executions (`{"kind":"selection","itemIds":[...]}`) in dependency order. Approve each donor before starting dependents, and verify that their saved guide references resolve to its adopted result. A group Pipeline can automatically start dependents and adopt generated results. For a comparison whose results must stay unadopted, submit a candidate using the normal generation command and keep it out of assembly until explicitly adopted.

### Review and retry a take

Fetch each candidate using the completed job receipt's asset ID and revision. Use a new filename that includes the job or asset ID. Before visual review or assembly, check the downloaded SHA-256 against the receipt's asset fingerprint. If it differs, download the same asset again and verify it before drawing a conclusion.


Compare the raw result and retained range with the matching source interval at the same speed. Inspect identities, original action and speech attribution, cut boundaries, occlusion and donor frames. Record the first failing source frame, job ID and the requested correction.

For a prompt or speaker-binding correction, edit the same segment spec while the previous execution is settled. Keep the original seed, references and sampling settings. Preview a new group Pipeline with `reuse`; verify that the changed step and its dependents will run and that eligible unrelated steps are cached. Cache eligibility is not proof that the deployment still uses the same weights or settings. Verify the deployment separately before reusing results across model changes. For a same-input resample, use `force_from_node` with the target item, or `from_node` scope when assembly will be handled separately.

### Source-video continuation with timeline guides

Use a `fasth3-omni` deployment with `timelineGuides: true`. Set `parameters.h3Segment` from the saved step:

| Segment | Saved setting |
| --- | --- |
| Standalone Ref2VA step | Omit `h3Segment` entirely. A step with no guide fields qualifies for the anchor exemption only when a saved assembly declares `requireTimelineGuides: true` and names that item in `guideExemptItemId`. |
| Declared anchor | Explicitly save `h3Segment: {}` with no guide fields. |
| Continuation | Set `guideReferenceId` to an active `follow_current` reference from `step.upstreamItemId`. Set `sourceFrames` to the same ordered indices as `step.sourceFrames`. |

The backend extracts and uploads the two guide frames to slots `0` and `21` in that order. At a split inside a continuous shot, the donor must cover both source instants corresponding to downstream input frames `0` and `21`; match them in generation order and trim the overlap once in assembly. For a reversed prefix of length `N`, restored index `i` before trimming maps to raw index `N - 1 - i`.

After submission, resolve the frozen `inputSnapshot.spec.parameters.h3Segment.guideReferenceId` in `inputSnapshot.references` to check the guide asset version and ordered `sourceFrames`. For deployment validation, use the remote task ID to confirm provider receipt of both guide images at slots `0` and `21`, and inspect the decoded output at those positions and the retained join separately.

## 4. Assemble and hand off

When the Pipeline and its assembly step succeed, read the saved assembly output item and its bound asset. When assembling a mixed timeline, insert the exact source-only ranges, then trim and order verified adopted generation results. Before saving a changed timeline, verify that each retained `inputConnections.slotId` names a clip in the new document and that the two asset references match exactly. Keep the clip ID for a retained connection when that clip still uses the same asset. Confirm all generated clips belong to succeeded or explicitly cached steps in the current Pipeline. Read the completed timeline with `opendirector project show > saved-project.json`, fill `asset` and any needed `assetInFrame` in `frame-plan.json`, download the published output asset, and validate:

```sh
python3 "$SKILL_DIR/scripts/validate_frame_plan.py" frame-plan.json --inspection shot-inspection.json \
  --project-snapshot saved-project.json --timeline-id "$TIMELINE_ITEM_ID" --output "$RENDER_FILE"
```

Inspect the decoded first and last retained frames and both sides of every clip join and planned cut (including cuts inside generated clips). Record remaining offsets or failed intervals. Hand off the verified output node, its measured frame count, FPS and delivery audio.

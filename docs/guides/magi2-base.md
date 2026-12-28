# Self-hosted MAGI-2 Base

[中文](magi2-base.zh-CN.md)

Add a self-hosted video connection using vLLM-Omni. Choose **MAGI-2 Base (open weights, mixed references)**, enter the service /v1 URL and the ID returned by /v1/models. Leave custom outputs off to use the native sizes. Select the adapter explicitly with `videoAdapter: "magi2_base"`. A model path alone does not select it.

## Generate a clip

1. Add a video node. Enter plain text or a structured JSON caption. For text alone leave the node unconnected.
2. In reference mode connect the inputs in order. Try “The person in ref_1 walks into the courtyard in ref_2.” Ordinary images never lock the opening by default. Use the first-frame slot for a single locked image. There is no hard last-frame lock.
3. Set resolution, aspect, duration, frame rate, steps and seed. Defaults are 720P, 16:9, 10 seconds, 25 fps and 16 steps. Choose 1–30 whole seconds, 25 or 12.5 fps and a positive integer step count. An empty seed draws a value at acceptance. Use 0–2147483647, for example 42 for regression tests. Each request returns one video with sound. Use the actual decoded duration for editing.

| Resolution | 16:9 | 9:16 | 4:3 | 3:4 | 1:1 | 21:9 |
| --- | --- | --- | --- | --- | --- | --- |
| 540P | 896×512 | 512×896 | 832×624 | 624×832 | 720×720 | 1120×480 |
| 720P | 1280×720 | 720×1280 | 1120×832 | 832×1120 | 960×960 | 1472×640 |

## Optimize a draft

Select **Optimize prompt** on the video node or ask the assistant to use `magi2-base-prompt-optimization`. The selected chat model receives the draft and supported reference material. The skill uses the configured duration, distinguishes a locked opening from ordinary references and keeps dialogue and sound cues tied to the action. For example, ask it to keep the person in ref_1 facing the door in ref_2 for a single 30-second take.

The canvas rejects a rewrite that drops, adds or reorders inline markers or literal group labels. Review the rewritten draft before generating. Optimization does not submit a video job. This OpenDirector skill uses the [public caption structure](https://github.com/SandAI-org/MAGI-2#prompt-enhancement) as guidance and also handles grouped references. Normal generation sends your prompt unchanged.

## Mixed references and local edits

Expand **Mixed references and local edits (JSON)** in reference mode. Agents use the same parameters, for example `{"videoMode":"reference","seed":42,"magi2":{"fps":25,"steps":16,"conditions":"{\"first_frame\":0}"}}`. The optional conditions string contains one JSON object.

| Intent | Conditions |
| --- | --- |
| Lock image zero and use image one as ref_1 | `{"first_frame":0,"reference_groups":[{"image":1}]}` |
| Video without sound | `{"reference_groups":[{"video":0}]}` |
| Video with embedded track and a separate sound | `{"reference_groups":[{"video":0,"audio":"track"},{"audio":0}]}` |
| Video paired with external audio in ref_1 | `{"reference_groups":[{"video":0,"audio":0}]}` |
| Two standalone sounds | `{"reference_groups":[{"audio":0},{"audio":1}]}` |
| Preserve video and regenerate sound | `{"source_video":0,"video_noise_mask":0}` |
| Edit an area and keep the soundtrack | `{"source_video":0,"video_noise_mask":[[0,1],[0,0]],"edit_region":[0,0,320,240],"edit_feather_px":4,"audio_noise_mask":0}` |
| Keep separate audio and generate the picture | `{"source_audio":0,"audio_noise_mask":0}` |

Choose edit sources by zero-based index within each media kind. After removing sources, index the remaining images, videos and audio separately from zero. A locked opening occupies an image index but no group. Use each other index exactly once. Group order defines ref_1, ref_2 and so on. By default each upload gets a group in connection order and videos contribute only their picture. Check manual indices after rewiring.

For example, connect a video with sound, a silent video and an audio file in that order. In the canvas conditions field enter `{"reference_groups":[{"video":0,"audio":"track"},{"video":1,"audio":0}]}`. The agent can use the same JSON string in `magi2.conditions`. Switching the two video indices without moving the soundtrack rejects the request when the first group selects a known silent video. Use a video-only group or pair that video with external audio instead.

Experimental masks accept values from 0 (protect) to 1 (regenerate). Video accepts scalars, 2D grids, per-frame 3D arrays, flattened latent grids or an object with noise and alpha. A region is left, top, width and height in output pixels. Leave the opening unlocked for masked video. Audio accepts a scalar or one value per hop, with length equal to actual duration times 44100/1024 rounded up. Unmasked streams are generated normally. Protection precedes lossy encoding.

## Limits and recovery

The MAGI-2 Base pipeline in vLLM-Omni e641245ca allows 50 images plus an opening image. OpenDirector sends up to 12 reference files as `input_references`. Larger sets use ordered data URLs in `image_reference`, `video_reference` and `audio_reference`. Each JSON field must fit in 1 MiB after Base64 encoding on this server. This leaves just under 768 KiB per media type before encoding. If that budget is exceeded, compress the material or reduce the number of files to 12. No files are dropped or sent to external storage. Edit sources and masks travel separately. OpenDirector limits images to 30 MiB, videos to 50 MiB, audio to 15 MiB and combined media to 100 MiB. Use JPEG, PNG, WebP, MP4, MOV, WAV or MP3. Use up to ten reference videos and ten standalone audio clips. Each video can also have one soundtrack. Reference videos and standalone sounds run 2–30 seconds each and up to 60 seconds per kind. The service tokenizer determines the 16,384-token prompt limit.

For a 30-second 720P output at 25 fps, connect eight images, two 30-second videos and two 30-second audio clips in reference mode. Leave conditions empty for twelve independent groups. For a lightweight 50-image, ten-video and ten-audio request, use six-second clips and check the encoded budgets above.

The adapter polls asynchronous /v1/videos jobs and downloads /content. Reconnect to the same service and reuse the job ID. Avoid resubmitting an unconfirmed request. Task survival across server restarts depends on the service. Deployment options such as merged LoRA and distributed offload and fixed sampling shifts are outside the node controls. The pipeline has no H3 latent continuation. Choose the adapter manually when capability discovery is unavailable.

## Compatibility with the public release

The [official inference CLI](https://github.com/SandAI-org/MAGI-2/tree/bb7cae9e853ea0e598c585470ec6cc4bbeffaffe#running-inference) and [weights](https://huggingface.co/sand-ai/MAGI-2) describe text, opening images and ordered reference groups. The CLI takes paths. The service takes uploaded bytes and per-kind indices. Set seed 42 and 16 steps to match the CLI defaults. The service adds configurable steps and experimental masked edits. This adapter sends the supplied caption without invoking the optional external prompt enhancer. It does not select a decoder or run the CLI's sample-file batch and skip-existing options. Check the model license before deployment.

# Agent video verification

Revision `570224dcffe2aa1e4e7ffd42b4afac311b3b1ef4`. [Runner input](https://github.com/FayeSpica/OpenDirector/blob/907465c158d8e5f08b68a00f4336c1c0aefbe0a6/input.mp4). Direct Agent tool calls used real SAM 3 tracking with prompt `person`, real Video Depth Anything Small at 480P and local mask composition without stretch. Python ran on macOS with FFmpeg and FFprobe 4.4.2 in Ubuntu 22.04. See [selected task receipts](agent.json) for source links, placement and SHA-256 hashes.

![Source, mask, depth and composite at frames 0, 30, 59](frames.jpg)

Columns show source, [mask](mask.mp4), [depth](depth.mp4) and [composite](composite.mp4). All decoded to 60 frames at 854×480, 24 fps, 2.50 seconds. The composite retains the runner on black. Comparing the mask (red >127) with visible composite pixels (red >15) over frames 1–58 gave aggregate IoU 0.790 at zero offset versus 0.705 and 0.704 one frame earlier and later. Dark subject pixels affect this timing check. It does not measure segmentation accuracy or test chat planning.

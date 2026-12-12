# Video tool review media

OpenDirector 7987b02bd6d6f4d75152fe887a41535cf7d33543. Candidate b14abe96359ce6cd7ae50122e1df9099680a1ae1 changes only a composer test after this recording.

- [Canvas workflow](walkthrough.mp4) shows a fresh project, connection to the depth service, subject depth, reload, a separate mask, local composition and reopening the editor. Some preview tiles fail after reload. Use the linked output files to inspect the actual results.
- [Connection refused](offline.jpg) uses an unused loopback port. Before the fix the error reported an unknown submission even if connection setup failed.
- [Receipts](receipts.json) contain the input hash, source and output IDs, parameters, call states and placement. The final two runs use an isolated project and the same input bytes.
- [Input](input.mp4) is a 2.5 second 24 fps excerpt. [Depth](depth.mp4), [mask](mask.mp4), [transparent matte](transparent.webm), [composite](composite.mp4) and [subject depth](subject-depth.mp4) all decode to 60 frames. The WebM has a 0–255 alpha range with libvpx-vp9. System FFmpeg reported an Opus header warning during extraction.

![Frames 1, 31 and 60](frames.jpg)

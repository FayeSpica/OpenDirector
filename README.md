# Desktop package verification

Candidate 7cce19f86084b612cb55b03268d71d3e7cc7d0b9 on e7078a00443978b53c63c72b146dd84e6701873f. Apple Silicon, macOS 27.0.1, OpenDirector 0.1.8, ad-hoc signing, APFS, dmgbuild 2.0.0. Use the desktop-installer workflow and compare file sizes before transport compression.

Original standalone OpenCode and static media build at 4a879d5687bc56af81e78a070111cf8d309a7e1a, five UDZO repacks of the same signed app. The intervening upstream change affected a canvas stylesheet and browser test. The candidate uses ULMO, desktop Pi, a trimmed private Python and FFmpeg 6.1.1 with eight local libraries. One fresh candidate build. The median baseline was 293860352 bytes, candidate 151447552 bytes. Reduction 48.46%. See [measurements and local receipts](results.txt).

[Trace recording](trace.mp4) opens the conversation trace of an isolated project with four default turns, inspects OpenCode and Pi turns separately and reloads. To reproduce, use the local provider double in tests/python/agent/test_bundled_pi.py and start the first turn with the OpenCode bundle before enabling Pi. The next turn invokes the real asset write command. The provider double supplies text and tool calls. No third-party model service or customer data. The recording shows the trace UI, not playback of a provider session.

[Media fixture](clip.mp4) uses FFmpeg testsrc2 at 320×180, 24 fps, 2 seconds, and a 440 Hz sine wave. Encoded by installed libx264 and AAC. [ffprobe receipt](probe.json). Full decode with -xerror succeeded. This is a synthetic codec test, not a project export.

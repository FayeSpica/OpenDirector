# Transcription routing for OpenDirector PR 886

Source d2e652e91b2d6a2e881977e18f6f182cd372ea99, based on 0f31e06726fe3d38be6fa38ffae82db62ac1be20.

## Apple Silicon with real local inference

The test instance used an existing pinned runtime and cached weights, with MOSS stopped and Qwen3-ASR-0.6B ready. Each recording shows a new project, file import, a single click on Transcribe speech, the resulting text node and a reload. A DOM observer checked that no task panel appeared. The test counted one POST to the project tool-tasks endpoint per project and checked the single persisted text asset. The log excerpt has three requests because the video was tested in two browsers.

- audio-flow.mp4 uses Chromium and a synthetic English train announcement in train.wav.
- chrome-flow.mp4 uses Chrome and synthetic Mandarin over a solid blue frame in train.mp4. video-flow.mp4 repeats this case in Chromium. The video node reported a missing thumbnail after reload in both browsers.
- The .json files are OpenDirector task receipts for the audio and Chrome video runs. The .txt files are the actual stored transcripts. The .png files show the reopened projects.

## UI with simulated deployments and inference

en-US.mp4 and zh-CN.mp4 show multiple choices, stopping MOSS, direct Qwen transcription, reload and the empty state after stopping Qwen. These UI recordings predate the final upstream storage merge. They use the same web code as the reviewed head.

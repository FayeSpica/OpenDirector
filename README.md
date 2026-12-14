# OpenDirector Qwen3-ASR-0.6B

Tested source tree for 5f9cd5f498eff538a35fdf72cad1aff11cd3bd33.

## Local inference

OpenDirector LocalModels used the existing pinned macOS arm64 runtime via OPENDIRECTOR_OMNI_PYTHON. The Qwen snapshot was prefilled with Hugging Face configuration and ModelScope weights verified against the Hugging Face SHA-256 79d6cbd4c98c7bbffe9db2edac07f56cd6637d0d5944b27f6c2b8353840323ea. The second launch reused the installed deployment with HF_HUB_OFFLINE enabled for the worker.

For each input, import the file into a fresh test project, call audio_transcribe with the managed config, publish with transcription_task, then read the project through a new CreationProjects instance. Each TXT file is the text read back from its canvas asset. Each JSON file is the corresponding OpenDirector task receipt. The worker log excerpt in metal.txt shows GPU selection, model load, two requests and shutdown.

- train.wav uses synthetic English speech. The script was "The train leaves the station at nine o’clock tomorrow morning."
- train.mp4 uses synthetic Mandarin over a blue frame. The script was "明天上午九点，火车从上海出发。"

## Browser recordings

The qwen videos show the English and Chinese settings, audio import, selected model, text output and reload. Chromium used the OpenDirector API and project store with simulated model installation and inference. The screenshots show model selection and the reopened canvas.

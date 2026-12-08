<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)" srcset="src/assets/opendirector-header-dark.png" />
    <source media="(prefers-reduced-motion: reduce)" srcset="src/assets/opendirector-header-light.png" />
    <source media="(prefers-color-scheme: dark)" srcset="src/assets/opendirector-header-dark.gif" />
    <img src="src/assets/opendirector-header-light.gif" alt="OpenDirector — animated logo" width="330" />
  </picture>
</p>

<p align="center">
  <strong>Create videos with AI agents, from idea to final cut.</strong>
</p>

<p align="center">
  <img src="docs/guides/assets/opendirector-creative-agent-poster.jpg" alt="OpenDirector creative agent poster with the AI Assistant, connected canvas and timeline" width="900" />
</p>

<p align="center">
  <a href="https://github.com/ThinkFlowLab/OpenDirector/releases/tag/v0.1.7">
    <img src="https://img.shields.io/badge/Release-v0.1.7-111111?style=flat-square" alt="Latest release v0.1.7" />
  </a>
  <a href="https://thinkflowlab.github.io/OpenDirector/en/#download">
    <img src="https://img.shields.io/badge/Download-macOS%20%7C%20Windows-2563EB?style=flat-square" alt="Download for macOS and Windows" />
  </a>
  <a href="LICENSE">
    <img src="https://img.shields.io/badge/License-Apache%202.0-4B5563?style=flat-square" alt="Apache 2.0 License" />
  </a>
  <a href="https://github.com/vllm-project/vllm-omni">
    <img src="https://img.shields.io/badge/Powered%20by-vLLM--Omni-4169E1?style=flat-square" alt="Powered by vLLM-Omni" />
  </a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/PyPI-opendirector-3775A9?style=flat-square&amp;logo=pypi&amp;logoColor=white" alt="PyPI release placeholder for opendirector" />
  <img src="https://img.shields.io/badge/npm-dsh--opendirector-CB3837?style=flat-square&amp;logo=npm&amp;logoColor=white" alt="npm release placeholder for dsh-opendirector" />
</p>

<p align="center">
  <a href="https://space.bilibili.com/3747582748658251">
    <img src="https://img.shields.io/badge/Bilibili-OpenDirector-00A1D6?style=flat-square&amp;logo=bilibili&amp;logoColor=white" alt="OpenDirector official Bilibili account" />
  </a>
</p>

<p align="center">
  <a href="#quick-start">Quick start</a> ·
  <a href="#motion-studio">Motion Studio</a> ·
  <a href="#what-you-can-do">Features</a> ·
  <a href="#example-film-we-can-still-win">Example film</a> ·
  <a href="#documentation">Documentation</a> ·
  <a href="#community">Community</a> ·
  <a href="https://thinkflowlab.github.io/OpenDirector/en/">Website</a>
</p>

<p align="center">
  <strong>English</strong> · <a href="README.zh-CN.md">简体中文</a>
</p>

---

OpenDirector is a local-first AI video creation workspace for desktop and browser. Start in **Chat** or **Canvas** mode, collaborate with AI agents to generate media or declarative motion graphics, refine clips and subtitles on the timeline, and export an MP4. Projects stay on your machine; generation runs against the model APIs or self-hosted services you configure.

## News

- **[2026/12/04] [v0.1.7](https://github.com/ThinkFlowLab/OpenDirector/releases/tag/v0.1.7)** — Introduced **Motion Studio** (declarative web motion graphics editor, headless MP4 renderer, and CLI), web-link video import, video version comparison and export, local video compression, and Chat / Canvas dual creation modes.
- **[2026/11/21] [v0.1.5](https://github.com/ThinkFlowLab/OpenDirector/releases/tag/v0.1.5)** — Shipped native installers for macOS (Apple Silicon) and Windows (x64) and downloadable example canvases.
- **[2026/11/06] [v0.1.0](https://github.com/ThinkFlowLab/OpenDirector/releases/tag/v0.1.0)** — First OpenDirector release, uniting AI-assisted generation, canvas asset management, media editing, and timeline export in one local workspace.

## Motion Studio

> **Turn a prompt into an editable 1080p motion video — then iterate in conversation or on the timeline.**

Motion Studio brings declarative web animation directly into the OpenDirector canvas. Describe a promo or explainer in chat, tweak timing, sound cues, and visuals across multiple turns, inspect every frame on a sandboxed stage, and render H.264/AAC MP4s straight back into your project canvas.

https://github.com/user-attachments/assets/ba7e2e00-6fd0-4af9-ba8a-e1fbc6dfa11d

*Motion Studio promo film (50s · 1920 × 1080 · 30 fps) — created end-to-end with OpenDirector Motion Studio.*

| | |
| --- | --- |
| **Prompt to Film & Multi-Turn Iteration**<br>Ask the **AI Motion Director** to build a complete motion video, then refine specifics in follow-up turns (such as syncing clapperboard sound cues or updating branding) without losing previous versions. | **Declarative Document & Sandboxed Stage**<br>Author animations with HTML, CSS, SVG, Canvas, and Three.js inside a sandboxed 1080p/30fps stage with live preview and frame-by-frame inspection. |
| **4-Track Timeline & Inspector**<br>Adjust clip ranges, entrance/exit motion, and orthogonal overrides directly in the visual timeline and parameter inspector. | **Headless Render, Canvas & CLI**<br>Render H.264 + AAC MP4s via headless Chromium + FFmpeg, publish results as canvas video nodes, or automate everything with `opendirector motion` CLI and agent skills. |

## What you can do

| | |
| --- | --- |
| **Chat & Canvas Modes**<br>Create directly in Chat mode or switch to the node canvas for fine-grained orchestration. Organize work with colored groups, automatic layout, Markdown fullscreen editing, multi-window preview, and hosted example canvases. | **Multi-Agent Runtimes & Built-In Skills**<br>Work with the built-in assistant, DeepSeek Harness, Pi Coding Agent, or Antigravity CLI. Ship reusable skills including **Character Replacement** (mask, depth, composite & concurrent DAG execution), **Science Explainer**, image presets, and multimodal prompt optimization, with full trace inspection and ZIP export. |
| **Canvas, References & Presets**<br>Upload assets, connect nodes, or type `@` to bind references. Generate multi-view sheets, storyboards, and multi-camera shots from image presets, and compare or adopt historical versions without losing earlier runs. | **Media Editing & Toolkit**<br>Crop, color-adjust, and edit layers and clips, or run model-backed extend, erase, and cutout tools. Import videos from web page links, compare video versions, compress videos locally, trim to MP4/WebM, convert MKV to MP4 in one click, and upload HEIC/HEIF images. |
| **Timeline & Export**<br>Arrange video, image, and audio tracks with editable captions, text overlays, speed, and volume controls. Output timeline videos directly from the canvas or export MP4, JSON, FCPXML, and asset bundles. | **Local Projects & Broad Model Ecosystem**<br>Projects save automatically to disk. Connect self-hosted or hosted services across **FastH3-Omni** (continuation, masked editing, keyframes, LoRA gateway), **Kling 4.0 / Flash**, **MAGI-2**, **GPT Image**, **MiniMax-H3-Image**, **MOSS**, **GLM-TTS / MiniMax** voice libraries with search, and major chat presets. |

## Example film: We Can Still Win

*We Can Still Win* (《我们还能赢》) is a 60-second narrative short about a middle-aged Dota 2 player — illustrating the full script, shot generation, timeline, and export workflow alongside Motion Studio. Video shots were generated with FastH3 served through [vLLM-Omni](https://github.com/vllm-project/vllm-omni).

[![The We Can Still Win project in OpenDirector, showing its script, six shots, timeline, and rendered film](docs/guides/assets/dota2-short-film-canvas.jpg)](docs/guides/assets/dota2-short-film-canvas.jpg)

*Actual OpenDirector canvas; click the image to view it at full resolution.*

**Finished film**

https://github.com/user-attachments/assets/11babc03-e35c-40e7-b5f6-7d476b6bf11a

[Download the original film (MP4, 15.7 MiB)](docs/guides/assets/dota2-short-film.mp4?raw=true) · 60 seconds · 1280 × 720 · 24 fps · Music: 《岁月神偷》.

## Quick start

### Install the desktop app

[Download the installer](https://thinkflowlab.github.io/OpenDirector/en/#download) for macOS (Apple Silicon) or Windows (x64). Install and open OpenDirector.

### Install with AI

Send this prompt to your AI assistant:

```text
Install and start OpenDirector for me by following this skill: https://github.com/ThinkFlowLab/OpenDirector/blob/main/.agents/skills/install-opendirector/SKILL.md
```

### Manual installation

Source installation requires Python **3.11+**, Node.js **24.22.1+** with npm, Git, and FFmpeg/ffprobe with `libx264`. A virtual environment is recommended.

For macOS / Linux:

```sh
git clone https://github.com/ThinkFlowLab/OpenDirector.git
cd OpenDirector
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -e .
opendirector serve
```

Open <http://127.0.0.1:8000>. Installation builds the frontend automatically; no separate npm commands are needed. See the [installation guide](docs/guides/installation.md) for Windows, macOS prerequisites, and updates.

Configure a model service in **Settings → Model connections** to use AI chat and generation, or upload local media to start editing right away. See [Make your first short film](docs/guides/user-guide.md#make-your-first-short-film).

> Use Chrome or Edge for browser-side timeline MP4 export, and keep the editor open while rendering.

## Documentation

- [Installation and updates](docs/guides/installation.md) — Prerequisites, platform instructions, startup, and updates.
- [User guide](docs/guides/user-guide.md) — Creation modes, model connections, AI collaboration, canvas, media editing, and export.
- [Troubleshooting](docs/guides/user-guide.md#troubleshooting) — Installation, proxy/network settings, generation, saving, and export issues.
- [Business CLI (Chinese)](docs/guides/cli.md) — Drive projects and Motion Studio from a terminal or Agent Shell.
- [DeepSeek Harness plugin](plugins/deepseek-harness/README.md) — Generate media from DSH, track jobs, and continue editing in OpenDirector.
- [Documentation index (Chinese)](docs/README.md) — Architecture, development, and validation documents.

## Community

Join the **OpenDirector with vLLM-Omni (3)** WeChat group to discuss OpenDirector and share your creations, or follow our [official Bilibili account](https://space.bilibili.com/3747582748658251) for tutorials and showcases.

<p align="center">
  <a href="docs/guides/assets/opendirector-wechat-group-3.png">
    <img src="docs/guides/assets/opendirector-wechat-group-3.png" alt="QR code for the OpenDirector with vLLM-Omni (3) WeChat group" width="320" />
  </a>
</p>

If OpenDirector is useful to you, [give it a star on GitHub](https://github.com/ThinkFlowLab/OpenDirector) to support the project and help others discover it.

<p align="center">
  <a href="https://github.com/ThinkFlowLab/OpenDirector">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="docs/guides/assets/star-opendirector.png" />
      <img src="docs/guides/assets/star-opendirector.gif" alt="Illustrated guide: open ThinkFlowLab/OpenDirector on GitHub and click Star" width="800" />
    </picture>
  </a>
</p>

## Contributing

We welcome bug reports and suggestions through [Issues](https://github.com/ThinkFlowLab/OpenDirector/issues), and code and documentation contributions through pull requests. See the [validation guide (Chinese)](docs/development/validation.md) for development checks.

## License

OpenDirector is released under the [Apache License 2.0](LICENSE). See [NOTICE](NOTICE) for the third-party components distributed with this application and for the artwork under `src/assets`.

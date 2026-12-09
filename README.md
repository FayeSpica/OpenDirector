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
  <a href="LICENSE">
    <img src="https://img.shields.io/badge/License-Apache%202.0-4B5563?style=flat-square" alt="Apache 2.0 License" />
  </a>
  <a href="https://github.com/vllm-project/vllm-omni">
    <img src="https://img.shields.io/badge/Powered%20by-vLLM--Omni-4169E1?style=flat-square" alt="Powered by vLLM-Omni" />
  </a>
</p>

<p align="center">
  <a href="https://thinkflowlab.github.io/OpenDirector/en/#download">
    <img src="https://img.shields.io/badge/Download-macOS%20%7C%20Windows-2563EB?style=flat-square" alt="Download for macOS and Windows" />
  </a>
  <a href="https://pypi.org/project/opendirector/">
    <img src="https://img.shields.io/badge/PyPI-opendirector-3775A9?style=flat-square&amp;logo=pypi&amp;logoColor=white" alt="opendirector on PyPI" />
  </a>
  <a href="https://www.npmjs.com/package/dsh-opendirector">
    <img src="https://img.shields.io/badge/npm-dsh--opendirector-CB3837?style=flat-square&amp;logo=npm&amp;logoColor=white" alt="dsh-opendirector on npm" />
  </a>
</p>

<p align="center">
  <a href="https://space.bilibili.com/3747582748658251">
    <img src="https://img.shields.io/badge/Bilibili-OpenDirector-00A1D6?style=flat-square&amp;logo=bilibili&amp;logoColor=white" alt="OpenDirector official Bilibili account" />
  </a>
</p>

<p align="center">
  <a href="#quick-start">Quick start</a> ·
  <a href="#overview">Overview</a> ·
  <a href="#architecture">Architecture</a> ·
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

OpenDirector is a local-first, open-source AI video harness and editor for desktop and browser. Generate media or declarative motion graphics with AI agents, refine clips and subtitles on the timeline, and export an MP4.

The creative harness lets you and your agent work on the same editable project through **Chat** and **Canvas**. Any local agent with shell access can work on that project through the [`opendirector` CLI](docs/guides/cli.md). Projects stay on your machine, and generation uses the model APIs or self-hosted services you configure.

## Architecture

[![OpenDirector architecture: endpoints, the local Project Host, model services, and the data boundary](docs/guides/assets/architecture.en.png)](docs/guides/assets/architecture.en.png)

*What runs where, what the Host owns, and what leaves your machine.*

- **Endpoints.** The desktop app and a browser tab reach the same local Host; Chat, Canvas, the `opendirector` CLI, and external agent CLIs all work on one project. External agents use their own credentials, not the model credentials OpenDirector stores.
- **Local Host.** Business capabilities live in the Host rather than in the window: users and agents share the same commands, validation, receipts, and project state. Closing the desktop window keeps the Host and its running jobs alive.
- **Model services.** Self-hosted services (for example vLLM-Omni) and hosted APIs are configured in the same place and validated against the same capability contracts. vLLM-Omni is one supported integration, not the default engine.
- **Data boundary.** Projects, assets, edit history, and credentials stay on your machine; a generation sends only the prompt and reference media to the service you configured. A submitted job can keep running and billing after you quit the app.

## News

- **[2026/12/04] [v0.1.7](https://github.com/ThinkFlowLab/OpenDirector/releases/tag/v0.1.7)** — Introduced **Motion Studio** (declarative web motion graphics editor, headless MP4 renderer, and CLI), web-link video import, video version comparison and export, local video compression, and Chat / Canvas dual creation modes.
- **[2026/11/21] [v0.1.5](https://github.com/ThinkFlowLab/OpenDirector/releases/tag/v0.1.5)** — Shipped native installers for macOS (Apple Silicon) and Windows (x64) and downloadable example canvases.
- **[2026/11/06] [v0.1.0](https://github.com/ThinkFlowLab/OpenDirector/releases/tag/v0.1.0)** — First OpenDirector release, uniting AI-assisted generation, canvas asset management, media editing, and timeline export in one local workspace.

## Overview

https://github.com/user-attachments/assets/2a22030b-fb9b-4043-95cc-1ba88c377fb0

*OpenDirector overview · 58 seconds · 1920 × 1080 · 30 fps · [Watch on the website](https://thinkflowlab.github.io/OpenDirector/en/#promo)*

- Switch between Chat and Canvas on the same project.
- Connect hosted APIs or self-hosted services for text, image, audio, and video models.
- Create declarative motion graphics in Motion Studio, refine clips on the timeline, and export MP4 locally.

## What you can do

- Create in Chat or Canvas with a built-in or external agent.
- Generate text, images, audio, and video with configured models.
- Use asset references, image presets, and generation history.
- Edit images, video, and audio.
- Arrange clips and captions on a timeline and export MP4.
- Save projects locally and connect hosted or self-hosted model services.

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

#### Install with pip

Use Python **3.11+** on macOS 15+ (Apple Silicon), Windows x64, or Linux x64 (glibc 2.35+).

```sh
python -m pip install opendirector
opendirector serve
```

Open the address printed by `opendirector serve`. For video processing, install FFmpeg with `libx264` and ffprobe.

#### Install the DeepSeek Harness plugin

Start OpenDirector as shown above. In DeepSeek Harness Desktop, open **Plugins** and select **Add plugin**. Enter `dsh-opendirector`, choose **Official npm registry**, and select **Install**.

<img src="docs/guides/assets/dsh-plugin-install.jpg" alt="The Add plugin dialog in DeepSeek Harness Desktop with dsh-opendirector entered" width="900" />

*The Add plugin dialog. Select **Official npm registry** as the install source.*

#### Install from source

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

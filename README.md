<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)" srcset="apps/web/src/assets/opendirector-header-dark.png" />
    <source media="(prefers-reduced-motion: reduce)" srcset="apps/web/src/assets/opendirector-header-light.png" />
    <source media="(prefers-color-scheme: dark)" srcset="apps/web/src/assets/opendirector-header-dark.gif" />
    <img src="apps/web/src/assets/opendirector-header-light.gif" alt="OpenDirector — animated logo" width="330" />
  </picture>
</p>

<p align="center">
  <strong>Make videos with your AI agent.</strong>
</p>

<p align="center">
  <img src="docs/guides/assets/opendirector-creative-agent-poster.jpg" alt="OpenDirector creative agent poster with the AI Assistant, connected canvas and timeline" width="900" />
</p>

<p align="center">
  <a href="https://github.com/ThinkFlowLab/OpenDirector/releases/latest">
    <img src="https://img.shields.io/github/v/release/ThinkFlowLab/OpenDirector?style=flat-square&amp;color=111111&amp;label=Release" alt="Latest release" />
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

OpenDirector is a local-first, open-source AI video harness for multimodal creation on desktop and in the browser. Generate assets with an agent, choose the versions you want, and edit them on the timeline before you export an MP4.

Connect a self-hosted vLLM-Omni service or use commercial cloud APIs for Seedance 2.5, HappyWan, Kling 4.0, MAGI-2, and MiniMax-H3.

Deploy [MiniMax H3 Lite locally](https://thinkflowlab.github.io/OpenDirector/en/guides/local-minimax-h3/) from **Settings → Model connections → Local models** on Windows x64 with an NVIDIA GPU and at least 8 GB of VRAM.

You and your agent work on the same editable project. Switch between **Chat** and **Canvas**, or let any local agent that can run shell commands use the [`opendirector` CLI](docs/guides/cli.md) to work on that project.

## Architecture

### For creators · The workspace

The desktop app, browser, and CLI share a local Project Host. Whether you edit on the canvas or delegate to the assistant in Chat, you can pick up the work in the same project.

[![Desktop and web, the AI assistant, and the CLI share a local Host. It groups the library, canvas and generation, media tools, Motion Studio, timeline, and model catalog above project storage, media processing, and model adapters. Model adapters connect to self-hosted vLLM-Omni or commercial cloud APIs.](docs/guides/assets/modules.en.svg)](docs/guides/assets/modules.en.svg)

The six creative modules in (a) share the local services in (c). Follow the lighthouse example in (b) from a photo in Chat to a clip on the timeline. All three entry points share permission, lock, and version checks. Project files and edit history stay on your machine. Model adapters connect to self-hosted or hosted services.

Choose a service in **Settings → Model connections**, then select a model for the shot.

- **Self-hosted vLLM-Omni** lets you generate a lighthouse image with MiniMax-H3-Image or MOSS-Image, edit it with Qwen-Image-2.1, and animate it with MiniMax-H3. Use Breeze-TTS-2, MOSS-TTS, or Qwen3-TTS for narration and YuE2 for music. Vidu S3 supports offline avatar generation and reference-guided video editing. Available models depend on the [server version and deployment](https://docs.vllm.ai/projects/vllm-omni/en/latest/models/supported_models/).
- **Commercial cloud APIs** let you use provider credentials to generate images with Seedream, video with Seedance 2.5, Kling 4.0, HappyWan, MAGI-2, or MiniMax-H3, and audio with Seed Audio 1.5.

<details>
<summary>How do I edit a shot the assistant made?</summary>

Attach a lighthouse photo in **Chat** and ask for a slow zoom into the scene. Switch to the **Canvas** to preview the video in the same project. You can add your preferred take directly to the **Timeline**, trim it, and export an MP4 without downloading and reimporting the clip.

[![From a lighthouse photo to an opening shot. Ask in Chat, preview on the canvas, then edit on the timeline.](docs/guides/assets/workflow.en.png)](docs/guides/assets/workflow.en.png)

**Where does the photo go?** The project and edit history stay on your machine. If you select a remote service in **Model connections**, it receives the reference photo, prompt, and generation parameters. A self-hosted service can also run on another machine.

</details>

### For developers · Modules and dependencies

[![Clients reach the API over HTTP. Agent tools call application services. Application and persistence modules both depend on ports and domain rules. The integrations package calls self-hosted vLLM-Omni or commercial cloud APIs over HTTP.](docs/guides/assets/developer.en.svg)](docs/guides/assets/developer.en.svg)

Dashed arrows show runtime calls. Solid arrows point to imported Python modules. In (a), six packages under `application/` implement creative features. In (b), `wiring.py` connects commands and storage. Both sides import `ports/` and `domain/` in (c).

`application/` and `infrastructure/` cannot import each other. At startup, [wiring.py](packages/core/src/opendirector/wiring.py) registers the storage gateway and command dispatcher through `ports/`. Import Linter enforces four [dependency contracts](pyproject.toml).

**vLLM-Omni integration** The optional [capability probe](packages/core/src/opendirector/integrations/capability_probe.py) reads service declarations without running inference. Follow the [image adapter](packages/core/src/opendirector/integrations/vllm_omni_image.py), [H3 video adapter](packages/core/src/opendirector/integrations/vllm_omni.py), and [model protocols](packages/core/src/opendirector/integrations/model_adapters.py) for inference requests. SAM 3 uses `/v1/videos/segmentations` and Video Depth Anything uses `/v1/videos/depth`.

**Commercial cloud APIs** [Provider routing](packages/core/src/opendirector/integrations/providers.py) selects the video adapter for the configured protocol. [Seedance](packages/core/src/opendirector/integrations/volcengine.py) · [HappyWan](packages/core/src/opendirector/integrations/happywan_video.py) · [Kling](packages/core/src/opendirector/integrations/kling_video.py) · [MAGI-2](packages/core/src/opendirector/integrations/opendev_magi.py) · [MiniMax-H3](packages/core/src/opendirector/integrations/minimax_video.py)

**Find the code by module**

| What you want to change | Where to start |
| --- | --- |
| Windows, canvas, and chat | The [desktop app](apps/desktop) manages windows and starts the Host. Desktop and browser share the [web UI](apps/web/src/features). |
| Commands and the assistant | The [HTTP API](apps/api), [CLI](packages/core/src/opendirector/cli.py), and [agent tools](packages/core/src/opendirector/agent) connect to shared services. [Skills](packages/agent/skills) guide creative work. |
| Creative features | [Asset library](packages/core/src/opendirector/application/library) · [Canvas and generation](packages/core/src/opendirector/application/creation) · [Media tools](packages/core/src/opendirector/application/media_tools) · [Motion Studio](packages/core/src/opendirector/application/motion) · [Timeline](packages/core/src/opendirector/application/timeline) · [Model catalog](packages/core/src/opendirector/application/providers) |
| Business rules and persistence | The [domain model](packages/core/src/opendirector/domain) defines rules. Application services use [ports](packages/core/src/opendirector/ports) to access [storage implementations](packages/core/src/opendirector/infrastructure). [wiring.py](packages/core/src/opendirector/wiring.py) connects them at startup. |
| File processing and model calls | [Media processing](packages/core/src/opendirector/media) probes files and runs FFmpeg. [Model adapters](packages/core/src/opendirector/integrations) handle hosted and self-hosted service protocols. |

<details>
<summary>For developers: How do the canvas and assistant submit the same command?</summary>

The desktop app and browser share a [local Python service (Project Host)](docs/architecture/desktop.md). For the lighthouse shot, clicking **Generate** on the canvas and asking the assistant to generate the clip both lead to `generation.submit`. Both paths apply the same version and lock checks.

| Question | Where to look |
| --- | --- |
| Where does the command originate? | The [canvas client](apps/web/src/backend/creationClient.ts) and terminal CLI use the [HTTP API](apps/api/src/opendirector_api/creation.py). The assistant submits through [agent tools](packages/core/src/opendirector/agent/tools.py). |
| Does a job ID mean the video is ready? | [CreationGeneration.execute](packages/core/src/opendirector/application/creation/creation_generation.py) freezes the inputs and returns job IDs. Check the status of the [background job](packages/core/src/opendirector/application/creation/generation_runtime.py) that calls the model. |
| What if I edit the prompt while waiting? | [Project storage](packages/core/src/opendirector/infrastructure/creation_projects.py) retains the candidate. The generation service checks the version before adoption and [preserves newer edits](tests/python/creation/test_creation_generation_service.py). |

Closing the desktop window leaves the Host running. Remote jobs can continue to run and incur charges even after you quit the app. OpenDirector stores model credentials separately from projects. External agent CLIs use their own credentials.

</details>

<a name="news"></a>

## News 🔥

- [2026/12/11] We released [v0.1.8](https://github.com/ThinkFlowLab/OpenDirector/releases/tag/v0.1.8), adding structure references and video blockouts to guide the motion and camera of a regenerated clip. It also adds local MiniMax H3 Lite deployment, targeted edits in Motion Studio, and Seed Audio 1.5 text-to-audio generation.
- [2026/12/04] We released [v0.1.7](https://github.com/ThinkFlowLab/OpenDirector/releases/tag/v0.1.7), introducing **Motion Studio**, a declarative web motion graphics editor with headless MP4 rendering and a CLI. It also adds Chat and Canvas modes, video import from links, version comparison and export, and local video compression.
- [2026/11/21] We released [v0.1.5](https://github.com/ThinkFlowLab/OpenDirector/releases/tag/v0.1.5), adding desktop installers for macOS (Apple Silicon) and Windows (x64), plus downloadable example canvases.
- [2026/11/06] We released [v0.1.0](https://github.com/ThinkFlowLab/OpenDirector/releases/tag/v0.1.0), the first OpenDirector release. It includes AI generation, asset management on the canvas, media editing, and export from the timeline.

## Overview

https://github.com/user-attachments/assets/2a22030b-fb9b-4043-95cc-1ba88c377fb0

*OpenDirector overview · 58 seconds · 1920 × 1080 · 30 fps · [Watch on the website](https://thinkflowlab.github.io/OpenDirector/en/#promo)*

The demo shows Chat and Canvas, model connections, and local MP4 export.

## What you can do

- Use the built-in assistant or an external agent to create in Chat or Canvas.
- Generate text, images, audio, and video with the models you connect. Reuse assets as references and compare versions in the generation history. Image presets store settings you want to use again.
- Edit images, video, and audio. Create declarative motion graphics in Motion Studio.
- Arrange clips and captions on the timeline and export an MP4 locally.

## Example film: We Can Still Win

[See how we made the film and try the creative harness workflow.](https://thinkflowlab.github.io/OpenDirector/en/guides/creative-harness/)

*We Can Still Win* (《我们还能赢》) is a 60-second short about a middle-aged Dota 2 player. The OpenDirector project contains the script, six generated shots, and the timeline used to export the film. The shots came from FastH3 running on [vLLM-Omni](https://github.com/vllm-project/vllm-omni).

[![The We Can Still Win project in OpenDirector, showing its script, six shots, timeline, and rendered film](docs/guides/assets/dota2-short-film-canvas.jpg)](docs/guides/assets/dota2-short-film-canvas.jpg)

*Select the canvas image to view it at full resolution.*

**Finished film**

https://github.com/user-attachments/assets/11babc03-e35c-40e7-b5f6-7d476b6bf11a

[Download the original film (MP4, 15.7 MiB)](docs/guides/assets/dota2-short-film.mp4?raw=true) · 60 seconds · 1280 × 720 · 24 fps · Music: 《岁月神偷》.

## Quick start

### Install the desktop app

[Download the installer](https://thinkflowlab.github.io/OpenDirector/en/#download) for macOS (Apple Silicon) or Windows (x64). Install the app, then open OpenDirector.

### Install with AI

Send the installation prompt below to your AI assistant.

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

Start OpenDirector. In DeepSeek Harness Desktop, open **Plugins** and select **Add plugin**. Enter `dsh-opendirector`, choose **Official npm registry**, and select **Install**.

<img src="docs/guides/assets/dsh-plugin-install.jpg" alt="The Add plugin dialog in DeepSeek Harness Desktop with dsh-opendirector entered" width="900" />

*The Add plugin dialog. Select **Official npm registry** as the install source.*

#### Install from source

Source installation requires Python **3.11+**, Node.js **24.22.1+** with npm, Git, and FFmpeg/ffprobe with `libx264`. We recommend a virtual environment for the Python dependencies.

Run these commands on macOS or Linux.

```sh
git clone https://github.com/ThinkFlowLab/OpenDirector.git
cd OpenDirector
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -e .
opendirector serve
```

Open <http://127.0.0.1:8000>. Installation builds the frontend automatically; no separate npm commands are needed. See the [installation guide](docs/guides/installation.md) for Windows, macOS prerequisites, and updates.

To use AI chat and generation, configure a service in **Settings → Model connections**. To edit existing media, upload it from your machine. See [Make your first short film](docs/guides/user-guide.md#make-your-first-short-film).

> Use Chrome or Edge for browser-side timeline MP4 export, and keep the editor open while rendering.

## Documentation

- [Installation and updates](docs/guides/installation.md) — Prerequisites, platform instructions, startup, and updates.
- [User guide](docs/guides/user-guide.md) — Creation modes, model connections, AI collaboration, canvas, media editing, and export.
- [Troubleshooting](docs/guides/user-guide.md#troubleshooting) — Installation, proxy/network settings, generation, saving, and export issues.
- [Business CLI (Chinese)](docs/guides/cli.md) — Drive projects and Motion Studio from a terminal or Agent Shell.
- [DeepSeek Harness plugin](plugins/deepseek-harness/README.md) — Generate media from DSH, track jobs, and continue editing in OpenDirector.
- [Documentation index (Chinese)](docs/README.md) — Architecture, development, and validation documents.

## Community

Join **OpenDirector with vLLM-Omni (3)** on WeChat to discuss the app and share your videos. For tutorials and videos made with OpenDirector, follow the [official Bilibili account](https://space.bilibili.com/3747582748658251).

<p align="center">
  <a href="docs/guides/assets/opendirector-wechat-group-3.png">
    <img src="docs/guides/assets/opendirector-wechat-group-3.png" alt="QR code for the OpenDirector with vLLM-Omni (3) WeChat group" width="320" />
  </a>
</p>

You can support the project by [starring it on GitHub](https://github.com/ThinkFlowLab/OpenDirector).

<p align="center">
  <a href="https://github.com/ThinkFlowLab/OpenDirector">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="docs/guides/assets/star-opendirector.png" />
      <img src="docs/guides/assets/star-opendirector.gif" alt="Illustrated guide: open ThinkFlowLab/OpenDirector on GitHub and click Star" width="800" />
    </picture>
  </a>
</p>

## Contributing

Report bugs or suggest changes in [Issues](https://github.com/ThinkFlowLab/OpenDirector/issues). Submit code or documentation changes through a pull request. See the [validation guide (Chinese)](docs/development/validation.md) for development checks.

## License

OpenDirector is released under the [Apache License 2.0](LICENSE). See [NOTICE](NOTICE) for the third-party components distributed with this application and for the artwork under `src/assets`.

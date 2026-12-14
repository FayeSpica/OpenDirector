<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)" srcset="apps/web/src/assets/opendirector-header-dark.png" />
    <source media="(prefers-reduced-motion: reduce)" srcset="apps/web/src/assets/opendirector-header-light.png" />
    <source media="(prefers-color-scheme: dark)" srcset="apps/web/src/assets/opendirector-header-dark.gif" />
    <img src="apps/web/src/assets/opendirector-header-light.gif" alt="OpenDirector 动画 Logo" width="330" />
  </picture>
</p>

<p align="center">
  <strong>和 Agent 一起做视频。</strong>
</p>

<p align="center">
  <img src="docs/guides/assets/opendirector-creative-agent-poster.jpg" alt="OpenDirector 创作智能体海报，展示 AI 助手、相连的画布节点和时间线" width="900" />
</p>

<p align="center">
  <a href="https://github.com/ThinkFlowLab/OpenDirector/releases/latest">
    <img src="https://img.shields.io/github/v/release/ThinkFlowLab/OpenDirector?style=flat-square&amp;color=111111&amp;label=%E7%89%88%E6%9C%AC" alt="最新版本" />
  </a>
  <a href="LICENSE">
    <img src="https://img.shields.io/badge/License-Apache%202.0-4B5563?style=flat-square" alt="Apache 2.0 许可" />
  </a>
  <a href="https://github.com/vllm-project/vllm-omni">
    <img src="https://img.shields.io/badge/Powered%20by-vLLM--Omni-4169E1?style=flat-square" alt="由 vLLM-Omni 提供推理支持" />
  </a>
</p>

<p align="center">
  <a href="https://thinkflowlab.github.io/OpenDirector/zh-cn/#download">
    <img src="https://img.shields.io/badge/下载桌面版-macOS%20%7C%20Windows-2563EB?style=flat-square" alt="下载 macOS 或 Windows 版" />
  </a>
  <a href="https://pypi.org/project/opendirector/">
    <img src="https://img.shields.io/badge/PyPI-opendirector-3775A9?style=flat-square&amp;logo=pypi&amp;logoColor=white" alt="PyPI 上的 opendirector" />
  </a>
  <a href="https://www.npmjs.com/package/dsh-opendirector">
    <img src="https://img.shields.io/badge/npm-dsh--opendirector-CB3837?style=flat-square&amp;logo=npm&amp;logoColor=white" alt="npm 上的 dsh-opendirector" />
  </a>
</p>

<p align="center">
  <a href="https://space.bilibili.com/3747582748658251">
    <img src="https://img.shields.io/badge/Bilibili-OpenDirector-00A1D6?style=flat-square&amp;logo=bilibili&amp;logoColor=white" alt="OpenDirector 官方 B 站账号" />
  </a>
</p>

<p align="center">
  <a href="#快速开始">快速开始</a> ·
  <a href="#产品宣传片">产品宣传片</a> ·
  <a href="#架构">架构</a> ·
  <a href="#核心能力">核心能力</a> ·
  <a href="#短片示例我们还能赢">短片示例</a> ·
  <a href="#文档">文档</a> ·
  <a href="#社区交流">社区交流</a> ·
  <a href="https://thinkflowlab.github.io/OpenDirector/zh-cn/">官方网站</a>
</p>

<p align="center">
  <a href="README.md">English</a> · <strong>简体中文</strong>
</p>

---

OpenDirector 是本地优先的开源 AI 多模态创作工具（Video Harness），支持桌面端和浏览器。你可以让 Agent 生成素材，选好版本后在时间线上剪辑，再导出 MP4。

可接入自部署的 vLLM-Omni。支持的云端商业 API 包括 Seedance 2.5、HappyWan、Kling 4.0、MAGI-2 和 MiniMax-H3。

在配有 NVIDIA 显卡（至少 8 GB 显存）的 Windows x64 设备上，可以从 **设置 → 模型接入 → 本地模型**[部署 MiniMax H3 轻量版](https://thinkflowlab.github.io/OpenDirector/zh-cn/guides/local-minimax-h3/)。

你和 Agent 共用一个可编辑的工程。你可以随时切换**对话**和**画布**。任何能运行本机命令的 Agent 都可以调用 [`opendirector` CLI](docs/guides/cli.md)，继续操作这个工程。

## 架构

### 用户视角 · 创作工作区

桌面应用、浏览器和命令行共用本地工程服务（Project Host）。你在画布上操作，或在对话里让助手代办，都可以在同一个工程里继续编辑。

[![桌面与浏览器、AI 助手和命令行共用本地工程服务。服务内有素材库、画布与生成、媒体工具、动效工作室、时间线和模型目录，底部是工程存储、媒体处理和模型适配。模型适配器可连接自部署 vLLM-Omni 或云端商业 API。](docs/guides/assets/modules.zh-CN.svg)](docs/guides/assets/modules.zh-CN.svg)

（a）中的六个创作模块共用（c）中的本地服务。按（b）的箭头看，助手用灯塔照片生成视频，你在画布上选好版本，再把镜头加入时间线。三个入口共用权限、锁和版本校验。工程文件与编辑历史保存在本机，模型适配器负责连接自部署或托管的模型服务。

在「设置 → 模型接入」中选择服务，再为镜头选择模型。

- **自部署 vLLM-Omni**　用 MiniMax-H3-Image 或 MOSS-Image 生成灯塔图片，用 Qwen-Image-2.1 修图，再用 MiniMax-H3 生成视频。Breeze-TTS-2、MOSS-TTS 和 Qwen3-TTS 可合成旁白，YuE2 可生成配乐。Vidu S3 支持离线生成数字人视频和按参考素材编辑视频。实际可用的模型取决于[服务版本和部署配置](https://docs.vllm.ai/projects/vllm-omni/en/latest/models/supported_models/)。
- **云端商业 API**　配置服务商凭证后，可以用 Seedream 生成图片，用 Seedance 2.5、Kling 4.0、HappyWan、MAGI-2 或 MiniMax-H3 生成视频，也可以用 Seed Audio 1.5 生成音频。

<details>
<summary>助手生成的镜头，怎么接着剪？</summary>

在对话里附上灯塔照片，让助手生成一个缓慢推进的开场镜头。切到**画布**就能预览同一工程里的视频，无需下载再导入。选好版本后，把它加入**时间线**，裁剪并导出 MP4。

[![从灯塔照片到开场镜头。对话里提出要求，画布上预览，时间线上剪辑。](docs/guides/assets/workflow.zh-CN.png)](docs/guides/assets/workflow.zh-CN.png)

**照片会发到哪里？** 工程和编辑历史保存在本机。生成时，如果你在「模型接入」里选的是远程服务，它会收到这张照片、提示词和生成参数。自部署服务也可能运行在另一台机器上。

</details>

### 开发者视角 · 模块与依赖

[![客户端经 HTTP 连接 API。核心包内，Agent 工具调用应用服务，应用服务和持久化模块分别依赖接口与领域规则。integrations 模块通过 HTTP 调用自部署 vLLM-Omni 或云端商业 API。](docs/guides/assets/developer.zh-CN.svg)](docs/guides/assets/developer.zh-CN.svg)

虚线表示运行时调用，实线指向被导入的 Python 模块。（a）列出 `application/` 下的六个业务子包。（b）展示 `wiring.py` 如何装配命令与存储。两侧都依赖（c）中的 `ports/` 和 `domain/`。

`application/` 和 `infrastructure/` 不能互相导入。启动时，[wiring.py](packages/core/src/opendirector/wiring.py) 将存储实现和命令分发器注册到 `ports/`。四条[导入约束](pyproject.toml)由 Import Linter 检查。

**vLLM-Omni 接入** [能力探测](packages/core/src/opendirector/integrations/capability_probe.py)可读取服务声明，不触发推理。实际请求由[图片适配器](packages/core/src/opendirector/integrations/vllm_omni_image.py)、[H3 视频适配器](packages/core/src/opendirector/integrations/vllm_omni.py)和[模型协议实现](packages/core/src/opendirector/integrations/model_adapters.py)处理。SAM 3 使用 `/v1/videos/segmentations`，Video Depth Anything 使用 `/v1/videos/depth`。

**云端商业 API** [服务分发代码](packages/core/src/opendirector/integrations/providers.py)按配置选择视频适配器。[Seedance](packages/core/src/opendirector/integrations/volcengine.py) · [HappyWan](packages/core/src/opendirector/integrations/happywan_video.py) · [Kling](packages/core/src/opendirector/integrations/kling_video.py) · [MAGI-2](packages/core/src/opendirector/integrations/opendev_magi.py) · [MiniMax-H3](packages/core/src/opendirector/integrations/minimax_video.py)

**按模块查找源码**

| 要改什么 | 从哪里开始 |
| --- | --- |
| 桌面窗口、画布和对话界面 | [桌面端](apps/desktop)负责窗口与启动服务。[Web 界面](apps/web/src/features)供桌面端和浏览器共用。 |
| 命令与助手 | [HTTP 接口](apps/api)、[命令行](packages/core/src/opendirector/cli.py)和 [Agent 工具](packages/core/src/opendirector/agent)连接共享服务。[技能](packages/agent/skills)提供创作指导。 |
| 创作能力 | [素材库](packages/core/src/opendirector/application/library) · [画布与生成](packages/core/src/opendirector/application/creation) · [媒体工具](packages/core/src/opendirector/application/media_tools) · [动效工作室](packages/core/src/opendirector/application/motion) · [时间线](packages/core/src/opendirector/application/timeline) · [模型目录](packages/core/src/opendirector/application/providers) |
| 业务规则与持久化 | [领域模型](packages/core/src/opendirector/domain)定义规则。应用服务通过[接口契约](packages/core/src/opendirector/ports)访问[存储实现](packages/core/src/opendirector/infrastructure)，由 [wiring.py](packages/core/src/opendirector/wiring.py) 在启动时装配。 |
| 文件处理与模型调用 | [媒体处理](packages/core/src/opendirector/media)负责文件探测和 FFmpeg 操作。[模型适配](packages/core/src/opendirector/integrations)处理托管和自部署服务的协议。 |

<details>
<summary>开发者视角：画布和助手如何提交同一个生成命令？</summary>

桌面应用和浏览器共用[本地 Python 服务（Project Host）](docs/architecture/desktop.zh-CN.md)。以生成灯塔视频为例，画布上的「生成」和助手的工具调用都提交 `generation.submit`。两条路径共用版本和锁校验。

| 要追踪的问题 | 源码入口 |
| --- | --- |
| 命令从哪里来？ | [画布客户端](apps/web/src/backend/creationClient.ts)和普通终端 CLI 走 [HTTP 接口](apps/api/src/opendirector_api/creation.py)。助手通过 [Agent 工具](packages/core/src/opendirector/agent/tools.py)提交。 |
| 拿到任务 ID 时，视频生成好了吗？ | [CreationGeneration.execute](packages/core/src/opendirector/application/creation/creation_generation.py) 固定输入并返回任务 ID。[后台任务](packages/core/src/opendirector/application/creation/generation_runtime.py)负责调用模型，生成进度要看任务状态。 |
| 等待时改了提示词，旧结果会覆盖新编辑吗？ | [工程存储](packages/core/src/opendirector/infrastructure/creation_projects.py)保留候选。生成服务在采纳前检查版本，[配置已改变时保留新编辑](tests/python/creation/test_creation_generation_service.py)。 |

关闭桌面窗口后，Host 仍在运行。即使退出应用，已提交的远端任务也可能继续执行和计费。OpenDirector 将模型凭证与工程分开保存，外部 Agent CLI 使用各自的凭证。

</details>

<a name="最新动态"></a>

## 最新动态 🔥

- [2026/12/11] 我们发布了 [v0.1.8](https://github.com/ThinkFlowLab/OpenDirector/releases/tag/v0.1.8)，新增结构参考和视频脱模，重新生成视频时可以参考原片的动作和机位。这个版本还支持本地部署 MiniMax H3 轻量版、在 Motion Studio 中局部修改动效，以及用 Seed Audio 1.5 从文字生成音频。
- [2026/12/04] 我们发布了 [v0.1.7](https://github.com/ThinkFlowLab/OpenDirector/releases/tag/v0.1.7)，新增 **Motion Studio**，支持在网页上编辑声明式动效、无头渲染 MP4 和通过 CLI 操作。这个版本还增加了对话和画布两种模式、从网页链接导入视频、版本对比与导出，以及本地视频压缩。
- [2026/11/21] 我们发布了 [v0.1.5](https://github.com/ThinkFlowLab/OpenDirector/releases/tag/v0.1.5)，提供 macOS（Apple 芯片）和 Windows（x64）桌面安装包，以及可一键导入的官方示例画布。
- [2026/11/06] 我们发布了 [v0.1.0](https://github.com/ThinkFlowLab/OpenDirector/releases/tag/v0.1.0)，这是 OpenDirector 的首个版本，支持 AI 生成、在画布上管理素材、编辑媒体，以及从时间线导出。

## 产品宣传片

https://github.com/user-attachments/assets/2a22030b-fb9b-4043-95cc-1ba88c377fb0

*OpenDirector 产品宣传片 · 58 秒 · 1920 × 1080 · 30 fps · [在官网观看](https://thinkflowlab.github.io/OpenDirector/zh-cn/#promo)*

这段视频演示对话和画布的切换、模型接入，以及本地导出 MP4。

## 核心能力

- 在对话或画布中使用内置助手或外部 Agent。
- 用已接入的模型生成文字、图片、音频和视频。可以把已有素材用作参考，复用图片预设，或从生成历史里对比版本。
- 编辑图片、视频和音频，或在 Motion Studio 里制作声明式动效。
- 在时间线上编排片段和字幕，在本地导出 MP4。

## 短片示例：《我们还能赢》

[查看短片制作过程，试用 Creative Harness 工作流。](https://thinkflowlab.github.io/OpenDirector/zh-cn/guides/creative-harness/)

《我们还能赢》是一支关于 Dota 2 中年云玩家的 60 秒短片。OpenDirector 工程里有剧本、六个生成镜头，以及导出成片用的时间线。镜头由部署在 [vLLM-Omni](https://github.com/vllm-project/vllm-omni) 上的 FastH3 生成。

[![《我们还能赢》的 OpenDirector 真实制作画布，展示剧本、六个镜头、时间线与合成成片](docs/guides/assets/dota2-short-film-canvas.jpg)](docs/guides/assets/dota2-short-film-canvas.jpg)

*点击画布图片查看原图。*

**成片示例**

https://github.com/user-attachments/assets/11babc03-e35c-40e7-b5f6-7d476b6bf11a

[下载原始成片（MP4，15.7 MiB）](docs/guides/assets/dota2-short-film.mp4?raw=true) · 60 秒 · 1280 × 720 · 24 fps · 配乐：《岁月神偷》。

## 快速开始

### 安装桌面版

[下载 macOS（Apple 芯片）或 Windows（x64）安装包](https://thinkflowlab.github.io/OpenDirector/zh-cn/#download)，安装后打开 OpenDirector。

### 一句话安装

把下面的安装指令发给你的 AI 助手。

```text
请按照这个 skill 帮我安装并启动 OpenDirector：https://github.com/ThinkFlowLab/OpenDirector/blob/main/.agents/skills/install-opendirector/SKILL.md
```

### 手动安装

#### 用 pip 安装

需要 Python **3.11+**，支持 macOS 15+（Apple 芯片）、Windows x64 和 Linux x64（glibc 2.35+）。

```sh
python -m pip install opendirector
opendirector serve
```

打开 `opendirector serve` 打印的地址。处理视频需要安装支持 `libx264` 的 FFmpeg 和 ffprobe。

#### 安装 DeepSeek Harness 插件

先启动 OpenDirector。在 DeepSeek Harness 桌面版中打开**插件**，点击**添加插件**。输入 `dsh-opendirector`，安装源选择 **npm 官方源**，再点击**安装**。

<img src="docs/guides/assets/dsh-plugin-install.jpg" alt="DeepSeek Harness 桌面版的添加插件对话框，已输入 dsh-opendirector" width="900" />

*添加插件对话框。安装源请选择 **npm 官方源**。*

#### 从源码安装

从源码安装需要 Python **3.11+**、Node.js **24.22.1+**（含 npm）、Git、支持 `libx264` 的 FFmpeg 以及 ffprobe。建议用虚拟环境安装 Python 依赖，避免和其他项目冲突。

在 macOS 或 Linux 上运行以下命令。

```sh
git clone https://github.com/ThinkFlowLab/OpenDirector.git
cd OpenDirector
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -e .
opendirector serve
```

打开 <http://127.0.0.1:8000>。安装过程自动构建前端，无需另行运行 npm 命令。Windows、macOS 环境准备及更新步骤见[安装指南](docs/guides/installation.zh-CN.md)。

要使用 AI 对话和生成，先在「设置 → 模型接入」中配置模型服务。要剪辑已有素材，直接从本机上传。参阅[制作第一支短片](docs/guides/user-guide.zh-CN.md#制作第一支短片)。

> 建议用 Chrome 或 Edge 从时间线导出 MP4。导出结束前，保持编辑器打开。

## 文档

- [安装与更新](docs/guides/installation.zh-CN.md) — 环境准备、各平台安装、启动与更新。
- [使用指南](docs/guides/user-guide.zh-CN.md) — 创作模式、模型接入、AI 协作、画布、媒体编辑与导出。
- [故障排查](docs/guides/user-guide.zh-CN.md#故障排查) — 安装、网络与代理直连、生成、保存与导出问题。
- [业务 CLI](docs/guides/cli.md) — 通过终端或 Agent Shell 操作工程与 Motion Studio。
- [DeepSeek Harness 插件](plugins/deepseek-harness/README.zh-CN.md) — 从 DSH 生成素材、跟踪任务，再回到 OpenDirector 继续编辑。
- [文档索引](docs/README.md) — 架构、开发与验证文档。

## 社区交流

加入 **OpenDirector with vLLM-Omni (3)** 微信群，交流使用经验和分享作品。教学视频和精选作品见 [B 站官方账号](https://space.bilibili.com/3747582748658251)。

<p align="center">
  <a href="docs/guides/assets/opendirector-wechat-group-3.png">
    <img src="docs/guides/assets/opendirector-wechat-group-3.png" alt="OpenDirector with vLLM-Omni (3) 微信群二维码" width="320" />
  </a>
</p>

可以[在 GitHub 给仓库加 Star](https://github.com/ThinkFlowLab/OpenDirector)，支持项目。

<p align="center">
  <a href="https://github.com/ThinkFlowLab/OpenDirector">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="docs/guides/assets/star-opendirector.png" />
      <img src="docs/guides/assets/star-opendirector.gif" alt="操作示意：打开 GitHub 上的 ThinkFlowLab/OpenDirector，点击 Star 支持项目" width="800" />
    </picture>
  </a>
</p>

## 参与贡献

在 [Issues](https://github.com/ThinkFlowLab/OpenDirector/issues) 反馈问题或提出建议。代码和文档改动通过 Pull Request 提交。开发检查见[验证指南](docs/development/validation.md)。

## 许可

OpenDirector 以 [Apache License 2.0](LICENSE) 发布。随本应用分发的第三方组件，以及 `src/assets` 下的美术资源，见 [NOTICE](NOTICE)。

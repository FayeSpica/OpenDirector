<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)" srcset="src/assets/opendirector-header-dark.png" />
    <source media="(prefers-reduced-motion: reduce)" srcset="src/assets/opendirector-header-light.png" />
    <source media="(prefers-color-scheme: dark)" srcset="src/assets/opendirector-header-dark.gif" />
    <img src="src/assets/opendirector-header-light.gif" alt="OpenDirector 动画 Logo" width="330" />
  </picture>
</p>

<p align="center">
  <strong>和 AI 智能体一起，把创意做成影片。</strong>
</p>

<p align="center">
  <img src="docs/guides/assets/opendirector-creative-agent-poster.jpg" alt="OpenDirector 创作智能体海报，展示 AI 助手、相连的画布节点和时间线" width="900" />
</p>

<p align="center">
  <a href="https://github.com/ThinkFlowLab/OpenDirector/releases/tag/v0.1.7">
    <img src="https://img.shields.io/badge/Release-v0.1.7-111111?style=flat-square" alt="最新版本 v0.1.7" />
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

OpenDirector 是本地优先的开源 AI 视频创作工作台（Video Harness）和剪辑工具，支持桌面端与浏览器。你可以与 AI Agent 协作生成素材或声明式动效，在时间线上编排片段与字幕，并导出 MP4。

这套创作框架（Creative Harness）让你和 Agent 通过**对话**和**画布**操作同一个可编辑的工程。任何能运行本机命令的 Agent 都可以通过 [`opendirector` CLI](docs/guides/cli.md) 操作这个工程。项目保存在本机，生成任务使用你配置的服务商 API 或自部署模型服务。

## 架构

[![OpenDirector 架构：使用入口、本地 Project Host、模型服务与数据边界](docs/guides/assets/architecture.zh-CN.png)](docs/guides/assets/architecture.zh-CN.png)

*谁在运行、Host 负责什么，以及什么会离开本机。*

- **使用入口**：桌面应用与浏览器标签页连的是同一个本地 Host；对话、画布、`opendirector` 命令与外部 Agent CLI 操作的是同一个工程。外部 Agent 使用各自的凭证，不读取 OpenDirector 保存的模型凭证。
- **本地 Host**：业务能力在 Host 内，不在窗口里；用户与 Agent 共用同一套命令、校验、回执与工程状态。关闭桌面窗口后，Host 与其中运行的任务继续存在。
- **模型服务**：自部署服务（如 vLLM-Omni）与托管 API 在同一处配置，并按同一套能力契约校验。vLLM-Omni 是可选接入之一，不是默认引擎。
- **数据边界**：工程、素材、编辑历史与凭证留在本机；一次生成只把提示词与参考素材发送到你配置的模型服务。已提交的任务可能在你退出应用后继续执行并计费。

## 最新动态

- **[2026/12/04] [v0.1.7](https://github.com/ThinkFlowLab/OpenDirector/releases/tag/v0.1.7)** — 正式推出 **Motion Studio**（声明式 Web 动效工作台、无头渲染与 CLI），并新增网页链接导入视频、视频版本对比与导出、本地视频压缩，以及对话 / 画布双创作模式。
- **[2026/11/21] [v0.1.5](https://github.com/ThinkFlowLab/OpenDirector/releases/tag/v0.1.5)** — 发布 macOS（Apple 芯片）与 Windows（x64）桌面端安装包，以及可一键导入的官方示例画布。
- **[2026/11/06] [v0.1.0](https://github.com/ThinkFlowLab/OpenDirector/releases/tag/v0.1.0)** — 首个版本发布，将 AI 辅助生成、画布素材管理、媒体编辑与时间线导出整合在一个本地工作台中。

## 产品宣传片

https://github.com/user-attachments/assets/2a22030b-fb9b-4043-95cc-1ba88c377fb0

*OpenDirector 产品宣传片 · 58 秒 · 1920 × 1080 · 30 fps · [在官网观看](https://thinkflowlab.github.io/OpenDirector/zh-cn/#promo)*

- 对话与画布两种模式自由切换，共用同一个工程。
- 按需接入云端 API 或自部署的文字、图片、语音与视频模型。
- 在 Motion Studio 中创作声明式动效，在时间线上编排片段并本地导出 MP4。

## 核心能力

- 使用内置或外部 Agent，在对话或画布中创作。
- 使用已配置的模型生成文字、图片、音频和视频。
- 使用素材参考、图像预设和生成历史。
- 编辑图片、视频和音频。
- 在时间线上编排片段和字幕，导出 MP4。
- 将项目保存在本机，接入托管或自部署模型服务。

## 短片示例：《我们还能赢》

《我们还能赢》是一支关于 Dota2 中年云玩家的 60 秒短片，展示了 OpenDirector 的剧本、镜头生成、时间线编排与成片导出全流程（与上方的 Motion Studio 动效工作流互补）。视频镜头使用通过 [vLLM-Omni](https://github.com/vllm-project/vllm-omni) 部署的 FastH3 生成。

[![《我们还能赢》的 OpenDirector 真实制作画布，展示剧本、六个镜头、时间线与合成成片](docs/guides/assets/dota2-short-film-canvas.jpg)](docs/guides/assets/dota2-short-film-canvas.jpg)

*OpenDirector 实际画布截图，点击图片可查看完整分辨率。*

**成片示例**

https://github.com/user-attachments/assets/11babc03-e35c-40e7-b5f6-7d476b6bf11a

[下载原始成片（MP4，15.7 MiB）](docs/guides/assets/dota2-short-film.mp4?raw=true) · 60 秒 · 1280 × 720 · 24 fps · 配乐：《岁月神偷》。

## 快速开始

### 安装桌面版

[下载 macOS（Apple 芯片）或 Windows（x64）安装包](https://thinkflowlab.github.io/OpenDirector/zh-cn/#download)，安装完成后打开 OpenDirector。

### 一句话安装

把下面这句话发给你正在使用的 AI：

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

先按上一步启动 OpenDirector。在 DeepSeek Harness 桌面版中打开**插件**，点击**添加插件**。输入 `dsh-opendirector`，安装源选择 **npm 官方源**，再点击**安装**。

<img src="docs/guides/assets/dsh-plugin-install.jpg" alt="DeepSeek Harness 桌面版的添加插件对话框，已输入 dsh-opendirector" width="900" />

*添加插件对话框。安装源请选择 **npm 官方源**。*

#### 从源码安装

源码安装需要 Python **3.11+**、Node.js **24.22.1+**（含 npm）、Git，以及可运行的 FFmpeg/ffprobe（含 `libx264`）。推荐使用虚拟环境，避免依赖冲突。

以下为 macOS / Linux 示例：

```sh
git clone https://github.com/ThinkFlowLab/OpenDirector.git
cd OpenDirector
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -e .
opendirector serve
```

打开 <http://127.0.0.1:8000>。安装过程自动构建前端，无需另行运行 npm 命令。Windows、macOS 环境准备及更新步骤见[安装指南](docs/guides/installation.zh-CN.md)。

在「设置 → 模型接入」中配置模型服务即可开始 AI 对话与生成，也可直接上传本地素材开始编辑。参阅[制作第一支短片](docs/guides/user-guide.zh-CN.md#制作第一支短片)。

> 浏览器端时间线导出 MP4 推荐使用 Chrome 或 Edge，合成期间需保持页面和编辑器打开。

## 文档

- [安装与更新](docs/guides/installation.zh-CN.md) — 环境准备、各平台安装、启动与更新。
- [使用指南](docs/guides/user-guide.zh-CN.md) — 创作模式、模型接入、AI 协作、画布、媒体编辑与导出。
- [故障排查](docs/guides/user-guide.zh-CN.md#故障排查) — 安装、网络与代理直连、生成、保存与导出问题。
- [业务 CLI](docs/guides/cli.md) — 通过终端或 Agent Shell 操作工程与 Motion Studio。
- [DeepSeek Harness 插件](plugins/deepseek-harness/README.zh-CN.md) — 从 DSH 生成素材、跟踪任务，再回到 OpenDirector 继续编辑。
- [文档索引](docs/README.md) — 架构、开发与验证文档。

## 社区交流

欢迎加入 **OpenDirector** 微信交流群分享创作与使用经验，或关注我们的 [B 站官方账号](https://space.bilibili.com/3747582748658251) 观看教学视频与精选作品。

<p align="center">
  <a href="docs/guides/assets/opendirector-wechat-group-3.png">
    <img src="docs/guides/assets/opendirector-wechat-group-3.png" alt="OpenDirector with vLLM-Omni (3) 微信群二维码" width="320" />
  </a>
</p>

如果 OpenDirector 对你有帮助，欢迎[在 GitHub 上点亮 Star](https://github.com/ThinkFlowLab/OpenDirector)，支持项目，也让更多人发现它。

<p align="center">
  <a href="https://github.com/ThinkFlowLab/OpenDirector">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="docs/guides/assets/star-opendirector.png" />
      <img src="docs/guides/assets/star-opendirector.gif" alt="操作示意：打开 GitHub 上的 ThinkFlowLab/OpenDirector，点击 Star 支持项目" width="800" />
    </picture>
  </a>
</p>

## 参与贡献

欢迎通过 [Issues](https://github.com/ThinkFlowLab/OpenDirector/issues) 反馈问题或提出建议，通过 Pull Request 贡献代码与文档。开发检查见[验证指南](docs/development/validation.md)。

## 许可

OpenDirector 以 [Apache License 2.0](LICENSE) 发布。随本应用分发的第三方组件，以及 `src/assets` 下的美术资源，见 [NOTICE](NOTICE)。

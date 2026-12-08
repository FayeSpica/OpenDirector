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
  <a href="https://thinkflowlab.github.io/OpenDirector/zh-cn/#download">
    <img src="https://img.shields.io/badge/下载桌面版-macOS%20%7C%20Windows-2563EB?style=flat-square" alt="下载 macOS 或 Windows 版" />
  </a>
  <a href="LICENSE">
    <img src="https://img.shields.io/badge/License-Apache%202.0-4B5563?style=flat-square" alt="Apache 2.0 许可" />
  </a>
  <a href="https://github.com/vllm-project/vllm-omni">
    <img src="https://img.shields.io/badge/Powered%20by-vLLM--Omni-4169E1?style=flat-square" alt="由 vLLM-Omni 提供推理支持" />
  </a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/PyPI-opendirector-3775A9?style=flat-square&amp;logo=pypi&amp;logoColor=white" alt="opendirector 的 PyPI 正式发布占位" />
  <img src="https://img.shields.io/badge/npm-dsh--opendirector-CB3837?style=flat-square&amp;logo=npm&amp;logoColor=white" alt="dsh-opendirector 的 npm 正式发布占位" />
</p>

<p align="center">
  <a href="https://space.bilibili.com/3747582748658251">
    <img src="https://img.shields.io/badge/Bilibili-OpenDirector-00A1D6?style=flat-square&amp;logo=bilibili&amp;logoColor=white" alt="OpenDirector 官方 B 站账号" />
  </a>
</p>

<p align="center">
  <a href="#快速开始">快速开始</a> ·
  <a href="#motion-studio">Motion Studio</a> ·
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

OpenDirector 是一个本地优先的 AI 视频创作工作台，支持桌面端与浏览器使用。你可以从**对话模式**或**画布模式**开始，与 AI 协作生成素材或声明式动效动画，在时间线上编排片段与字幕，并导出 MP4。项目保存在本机，生成内容使用你配置的服务商 API 或自部署模型服务。

## 最新动态

- **[2026/12/04] [v0.1.7](https://github.com/ThinkFlowLab/OpenDirector/releases/tag/v0.1.7)** — 正式推出 **Motion Studio**（声明式 Web 动效工作台、无头渲染与 CLI），并新增网页链接导入视频、视频版本对比与导出、本地视频压缩，以及对话 / 画布双创作模式。
- **[2026/11/21] [v0.1.5](https://github.com/ThinkFlowLab/OpenDirector/releases/tag/v0.1.5)** — 发布 macOS（Apple 芯片）与 Windows（x64）桌面端安装包，以及可一键导入的官方示例画布。
- **[2026/11/06] [v0.1.0](https://github.com/ThinkFlowLab/OpenDirector/releases/tag/v0.1.0)** — 首个版本发布，将 AI 辅助生成、画布素材管理、媒体编辑与时间线导出整合在一个本地工作台中。

## Motion Studio

> **一句话生成可编辑的 1080p 动效成片——不满意接着说，改完直接发布回画布。**

Motion Studio 将声明式 Web 动效直接融入 OpenDirector 画布。说出想法，Agent 自动拆任务、编写动效文档并渲染；多轮对话微调音效卡点、视觉元素与节奏，在沙盒舞台逐帧检查，最终通过无头渲染导出 H.264/AAC MP4 并回写为画布视频节点。

https://github.com/user-attachments/assets/ba7e2e00-6fd0-4af9-ba8a-e1fbc6dfa11d

*Motion Studio 宣传片（50 秒 · 1920 × 1080 · 30 fps）——全片由 OpenDirector Motion Studio 制作。*

| | |
| --- | --- |
| **一句话成片 & 多轮对话修改**<br>通过 **AI Motion Director** 从一句话生成完整动效宣传片；后续直接对话微调（如给 Logo 加场记板音效卡点、调整水印与配色），自动重渲染且保留历史版本。 | **声明式动效文档 & 沙盒舞台**<br>基于 HTML / CSS / SVG / Canvas / Three.js 编写声明式动效，在 1080p / 30fps 沙盒舞台中实时预览并逐帧检查。 |
| **四轨时间线 & 参数检查器**<br>可视化调整片段区间、入场 / 出场动效与属性覆盖，兼顾对话效率与精细微调。 | **无头渲染、画布联动 & CLI**<br>基于 Chromium + FFmpeg 后台渲染 H.264 + AAC 成片并发布为画布视频节点，同时提供 `opendirector motion` CLI 与 Agent 技能。 |

## 核心能力

| | |
| --- | --- |
| **对话与画布双模式**<br>支持在对话界面直接推进创作，也可切换到画布做节点级编排；提供分组配色与工具栏、自动布局、Markdown 全屏编辑、多窗口预览与官方示例画布。 | **多 Agent 运行时 & 内置技能**<br>支持内置助手、DeepSeek Harness、Pi Coding Agent 与 Antigravity CLI；内置**视频角色替换**（遮罩、深度、合成与并发 DAG 编排）、**科普讲解**、图像预设技能与多模态提示词优化，支持完整执行轨迹查看与 ZIP 导出。 |
| **画布参考 & 图像预设**<br>上传本地素材、连线或输入 `@` 绑定参考；一键使用人物三视图 / 四视图、产品三视图、连续分镜图、多机位等预设，支持历史版本对比与按需采纳。 | **媒体编辑 & 格式工具箱**<br>支持裁剪、调色、图层编辑及模型驱动的扩图、消除、抠图；新增网页链接导入视频、视频版本对比、本地视频压缩、MP4 / WebM 裁剪、MKV 一键转 MP4 与 HEIC / HEIF 图片上传。 |
| **时间线编排 & 导出**<br>支持可编辑字幕与文字叠加、片段变速与音量调节；可从画布直接输出时间线视频，或导出 MP4、JSON、FCPXML 与素材包。 | **本地工程 & 多模型生态**<br>工程自动保存到本机，同一服务可配置多模型按需切换；覆盖 **FastH3-Omni**（续写、遮罩编辑、关键帧、LoRA 网关）、**Kling 4.0 / Flash**、**MAGI-2**、**GPT Image**、**MiniMax-H3-Image**、**MOSS**、**GLM-TTS / MiniMax** 音色库与搜索，以及主流对话模型预设。 |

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

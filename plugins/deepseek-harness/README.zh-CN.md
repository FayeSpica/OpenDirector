# <img src="https://raw.githubusercontent.com/ThinkFlowLab/OpenDirector/d5e67bb68f953861d591d3206344b046f3936b79/plugins/deepseek-harness/icon-64.png" width="32" height="32" alt="" /> OpenDirector for DeepSeek Harness


[English](https://github.com/ThinkFlowLab/OpenDirector/blob/main/plugins/deepseek-harness/README.md) · [看产品演示](https://thinkflowlab.github.io/OpenDirector/zh-cn/#promo) · [观看短片《我们还能赢》](https://thinkflowlab.github.io/OpenDirector/zh-cn/#film)

**让 DeepSeek Harness 先剪一版，再到 OpenDirector 里细调。**

把剧本发给 DeepSeek Harness（DSH），让它设计分镜、生成画面，再把镜头排到时间线上。想换个镜头，或让配乐早一点响起？从侧栏打开同一个工程，随时接手剪辑，满意后导出 MP4。

支持 HappyWan、Kling 4.5 Preview、Seedance 2.6、MAGI-2 和 MiniMax-H3 等视频模型。

在 DeepSeek Harness 桌面版打开 **插件 → 添加插件**，输入 `dsh-opendirector`，点击 **安装**。

[![《我们还能赢》的 OpenDirector 工程画布，左侧是剧本，右侧是六个镜头、剪辑时间线和成片预览](https://raw.githubusercontent.com/ThinkFlowLab/OpenDirector/d5e67bb68f953861d591d3206344b046f3936b79/docs/guides/assets/dota2-short-film-canvas.jpg)](https://thinkflowlab.github.io/OpenDirector/zh-cn/#film)

*《我们还能赢》用六个镜头讲述一位 Dota 2 老玩家的故事。镜头由 FastH3 生成，剪辑在 OpenDirector 中完成。* [看成片](https://thinkflowlab.github.io/OpenDirector/zh-cn/#film) · [看剧本和制作过程](https://thinkflowlab.github.io/OpenDirector/zh-cn/guides/creative-harness/)

## 试着这样跟 DSH 说

在侧栏打开 **OpenDirector**，看到工程列表就可以返回会话了。第一次生成素材前，请在 OpenDirector 的 **设置 → 模型接入** 中配置模型。

### 🎬 拍一支 30 秒咖啡广告

> 新建「咖啡馆」工程，为一家街角咖啡馆设计一支 30 秒广告。天刚亮，店主推开门。接着给磨豆、萃取和拉花几个特写，最后拍第一位客人捧起咖啡。先给我分镜和每个镜头的时长，等我确认后再生成视频。

同一个镜头可以生成几版。在画布上对比后，挑一版放到时间线上。

### ✂️ 把广告剪成 15 秒预告

> 在「咖啡馆」工程里找出开门、拉花和客人喝咖啡的镜头。用拉花特写开场，让开门的铃声从第一帧就响起。先列出 15 秒预告的剪辑方案，保留原时间线。

把「咖啡馆」换成你的工程名。在侧栏点击工程名，就能打开画布，调整剪辑点、移动字幕、试听配乐。

### 🎭 只换一个镜头里的角色

> 查看「咖啡馆」的时间线，列出店主出镜的镜头和时间码。我想把开门镜头里的店主换成参考图里的人，其他镜头保持原样。先帮我找出对应的素材。

打开[角色替换工坊](https://github.com/ThinkFlowLab/OpenDirector/blob/main/docs/guides/character-workshop.zh-CN.md)，选择镜头和要替换的人物，添加参考图，预览结果后再决定用哪一版。

## 用自己的素材和算力创作

- **修改已有视频**。用 vLLM-Omni 部署的 FastH3 局部重拍、擦除字幕或续写视频。
- **在本机生成素材**。接入 [ComfyUI 或 vLLM-Omni](https://github.com/ThinkFlowLab/OpenDirector/blob/main/docs/guides/local-models.zh-CN.md)，生成画面、音乐和配音。
- **在多台设备上继续剪辑**。用 [Docker](https://github.com/ThinkFlowLab/OpenDirector/blob/main/docs/guides/docker.zh-CN.md) 把 OpenDirector 部署到 NAS 或 Linux 服务器，再从 DSH 连接远程服务。

## 连接 OpenDirector

DSH 会优先连接当前工作区里已启动的服务。桌面版和本地服务默认共享 `~/.opendirector` 里的工程，Python 运行环境各自独立。 两种版本可以同时安装。指定启动时，如果另一种服务已占用工作区，请连接已有服务，或先关闭它再启动所选版本。

打开工程列表上方的服务菜单，选择工程所在的位置。

| 工程位置 | 操作 |
| --- | --- |
| OpenDirector 桌面版 | 选择 **OpenDirector 桌面版**，打开开关即可启动。若已运行，点击 **连接**。首次使用时，Apple 芯片的 Mac 和 Windows x64 电脑可以直接 **下载安装**。 |
| 本地服务 | Windows x64 和 Apple 芯片 Mac 会自动下载缺少的 uv、Python 3.12、FFmpeg 和 ffprobe，不修改系统 PATH。其他平台需预装 uv、FFmpeg 和 ffprobe。选择 **本地服务 → 安装并启动**，从 PyPI 安装适合这台电脑的最新稳定版。 |
| NAS 或服务器 | 选择 **远程服务**，输入已授权的 HTTPS 服务地址或本地隧道地址，点击 **连接**。在运行 DSH 的设备上安装 OpenDirector CLI，供会话调用。 |

本地服务和桌面版沿用 `~/.opendirector/.opendirector/local-inference/download-sources.toml` 的下载策略。自定义工作区时使用对应的本地推理目录。默认按响应时间排序，`prefer-mirrors` 优先镜像，`custom` 仅使用自定义镜像和官方源，`official-only` 禁用镜像。配置无效时仅使用官方源。

插件使用 `pypi` 下载 uv 和已锁定的官方包文件，使用 `pip` 查询版本和解析依赖，使用 `python` 下载解释器，使用 `github` 下载媒体工具。插件默认补充清华和阿里云索引、npmmirror 的 Python 发行文件和 gh-proxy.com 的媒体工具代理。自定义列表按类别替换默认值。镜像可以看到下载请求。索引决定依赖版本和哈希，请仅使用可信索引。uv 和媒体工具使用插件内置的 SHA-256 校验。

桌面版按同一策略查询版本、下载安装包。默认可用 AtomGit 和 GitHub，切换界面语言不改变下载源。自定义 GitHub 代理可传输安装包，校验值必须来自发布方。仅使用官方源或自定义代理时，需能访问 GitHub 获取校验值。

安装前，面板会显示本地服务的最新兼容版本。安装过程中，进度旁会显示版本号。如果没查到版本，点击 **重新检测**，或直接安装，DSH 会再查一次。

在 **搜索工程** 中输入部分名称或工程 ID，点击结果打开画布。切换工作区后，新建 DSH 会话继续创作。原服务上的任务会继续运行。

也可以直接在会话里查找工程。

> 找出名称里带「咖啡馆」的工程，按最近修改时间排序。列出工程名和 ID，先别打开工程。

<details>
<summary>查看 DSH 插件安装截图</summary>

![在 DeepSeek Harness 的添加插件窗口输入 dsh-opendirector](https://raw.githubusercontent.com/ThinkFlowLab/OpenDirector/3a198ba61cbc3754e6afb5e4da87ca9735269760/docs/guides/assets/dsh-plugin-install.jpg)

</details>

<details>
<summary>打开原有工作区或指定工程目录</summary>

启动 DSH 前，将 `OPENDIRECTOR_ROOT` 设为工程所在的工作区。旧版 DSH 工作区位于 `$DSH_HOME/opendirector-connector/workspace`，默认路径为 `~/.dsh/opendirector-connector/workspace`。切换目录会保留原位置的工程。

</details>

<details>
<summary>断开、关闭、卸载或升级本地服务和桌面版</summary>

**断开 DSH 连接** 或退出 DSH 后，服务会继续运行。要停止 DSH 启动的服务，等任务完成后关闭本地服务开关并确认。如果是你自己启动的服务，请在启动它的应用或终端里关闭。

选择 **重启** 会先关闭原进程。连接外部服务不会自动获得控制权。要管理从其他地方启动的桌面版，先确认 **接管桌面版**。操作中断后，请检查当前状态再重试。

要卸载 DSH 安装的本地服务，先关闭服务，再点击 **卸载本地服务**。核对版本号后，点击 **确认卸载**。DSH 只移除这个版本的运行环境，保留工程、素材和设置。

服务菜单会提示可用更新。等任务完成后，点击 **立即升级**。安装和升级时，DSH 从配置的索引确定版本，按工作区 `download-sources.toml` 中的镜像策略下载，镜像失败时回退到官方源。

DSH 验证桌面版安装后，选择 **OpenDirector 桌面版**，打开开关即可启动并连接。要退出或重启，先保存工作并等待任务完成，再点击开关，选择 **确认退出** 或 **重启**。退出后，点击 **卸载桌面版** 并确认即可移除应用。上述操作也适用于你手动安装或启动的桌面版。工程、素材和设置会保留。

旧版 Windows 桌面应用可能需要按 **Ctrl+Q** 才能退出。退出后在 DSH 中重新检测。

两个版本都可在停止时升级，升级后保持停止。运行中升级桌面版时，请按提示退出，Windows 可用 **Ctrl+Q**。卸载前请接入存放自定义工程目录的磁盘，以便 DSH 检查工程位置。

</details>

[制作第一支短片](https://github.com/ThinkFlowLab/OpenDirector/blob/main/docs/guides/user-guide.zh-CN.md) · [OpenDirector 官网](https://thinkflowlab.github.io/OpenDirector/zh-cn/) · [GitHub](https://github.com/ThinkFlowLab/OpenDirector)

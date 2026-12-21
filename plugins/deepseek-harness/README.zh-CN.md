# 在 DeepSeek Harness 中使用 OpenDirector

[English](README.md)

用 `dsh-opendirector` 在 DSH 侧栏查找工程，点击工程即可打开 OpenDirector 画布。你也可以在会话里让 DSH 查看工程、整理素材或修改时间线。

## 安装插件

1. 在 DeepSeek Harness 桌面版打开**插件**，点击**添加插件**。
2. 输入 `dsh-opendirector`，点击**安装**。
3. 在侧栏打开 **OpenDirector**。

<img src="https://raw.githubusercontent.com/ThinkFlowLab/OpenDirector/3a198ba61cbc3754e6afb5e4da87ca9735269760/docs/guides/assets/dsh-plugin-install.jpg" alt="DeepSeek Harness 桌面版的添加插件对话框，已输入 dsh-opendirector" width="900" />

## 连接 OpenDirector

如果面板已列出你的工程，可以直接开始搜索。要切换工作区，打开工程列表上方的服务菜单。

| 想使用的工作区 | 操作 |
| --- | --- |
| 桌面版中的工程 | 选择 **OpenDirector 桌面版**。如果应用未运行，点击**启动并连接**。在 Apple 芯片的 Mac 或 Windows x64 上，也可以点击**下载安装**。 |
| macOS 或 Windows 上的本地服务 | 先安装 `uv`、`ffmpeg` 和 `ffprobe`。选择**本地服务**，点击**安装并启动**，从 PyPI 安装最新的兼容稳定版。 |
| 其他设备上的工程 | 选择**远程服务**，输入已授权的 HTTPS 服务地址或本地隧道地址，然后点击**连接**。例如，隧道地址可以是 `http://127.0.0.1:18000`。 |

安装或启动前，DSH 会先复用同一工作区里正在运行的 OpenDirector 服务。桌面版和本地服务默认共享 `~/.opendirector`，Python 运行环境独立。要指定工程目录，请在启动 DSH 前设置 `OPENDIRECTOR_ROOT`。如果工程在原来的 DSH 工作区，将它指向 `$DSH_HOME/opendirector-connector/workspace`（默认为 `~/.dsh/opendirector-connector/workspace`）。DSH 不会移动工程。

安装和升级时，DSH 从 PyPI 官方索引确定版本，按工作区 `download-sources.toml` 的 PyPI 策略下载 wheel 包，镜像失败时回退到官方源。

切换成功后，工程列表会刷新。请新建 DSH 会话，在新工作区继续操作。原服务上的任务会继续运行。

## 查找工程并打开画布

**最近工程**按修改时间列出最多八个工程。要查找更早的工程，在**搜索工程**中输入部分名称或工程 ID。搜索也会匹配折叠的工程。点击结果打开画布，按 **Esc** 清空搜索框。

也可以在会话里让 DSH 查找工程。搜索不会打开或修改工程。

> 找出名称里有“月光”的工程，列出名称和工程 ID，按最近修改时间排序。

如果有同名工程，先核对工程 ID，再指定要查看的工程。

> 查看刚才列表中排第一的工程。列出时间线上的镜头和各自的时长，先不要修改。

DSH 通过 `opendirector_connection` 查询当前服务和可用命令，再通过终端调用 OpenDirector CLI。使用远程服务时，在运行 DSH 的设备上安装兼容的 OpenDirector CLI。

## 管理本地服务

对于自行启动的 API 服务，可以在 DSH 中断开连接，在原启动位置管理进程。对于 DSH 启动的本地服务，退出 DSH 或选择**断开 DSH 连接**后，本地服务仍会运行。重新打开 DSH 时可以继续使用该服务。要关闭服务，先等任务完成，再关闭本地服务开关并确认。工程和设置会保留。

服务菜单会提示可用更新。升级可能重启服务，请先等任务完成。本地服务选择**立即升级**。桌面版按提示退出并重启。在 Windows 上，按 **Ctrl+Q** 退出桌面版，关闭窗口只会隐藏应用。

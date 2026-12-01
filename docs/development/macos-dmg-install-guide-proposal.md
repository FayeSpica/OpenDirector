# OpenDirector macOS DMG 安装指引方案

调研日期为 2026 年 11 月 23 日。本方案面向 Apple 芯片 Mac，沿用现有的 ad-hoc App 签名。把双语安装步骤画在 DMG 的 Finder 背景上，用户打开安装卷就能看到。

## 发布包现状

核验了 v0.1.5 的实际发布包。本机下载件的 SHA-256 与 GitHub Release 相同，且带有下载隔离属性。以只读方式挂载后，卷根目录仅有 `OpenDirector.app` 和指向 `/Applications` 的 `Applications` 快捷方式，没有独立安装说明或自定义 Finder 布局。外层 DMG 未签名，内层 App 为 arm64、使用 ad-hoc 签名且没有 Team ID。本次核验覆盖包内容和签名状态，未执行 Finder 首次启动。[v0.1.5 Release](https://github.com/ThinkFlowLab/OpenDirector/releases/tag/v0.1.5)

发布工作流以 `hdiutil` 制作、挂载 DMG，复制 App 到临时目录，校验签名后直接运行其可执行文件做冒烟测试。浏览器下载、Finder 安装、Gatekeeper 提示和系统设置确认需要补做交互验收。[v0.1.5 打包工作流](https://github.com/ThinkFlowLab/OpenDirector/blob/v0.1.5/.github/workflows/desktop-release.yml#L58-L85)

## 开源项目怎么做

| 项目 | 查到的做法 | 可借鉴之处 |
| --- | --- | --- |
| **NotchIsland v1.4.0** | 只读挂载实物，卷根目录可见 `NotchIsland.app`、`Applications` 和 `Read me first.txt`。外层 DMG 未签名，内层 App 用项目自签证书。包内文档和仓库安装页都写了 **Open Anyway**。 | 参考 **Open Anyway** 的首开文案和网页入口。[发布包](https://github.com/Edwardrem/NotchIsland/releases/tag/v1.4.0) · [包内说明源码](https://github.com/Edwardrem/NotchIsland/blob/562f69ce43f42c80d18b446fe70583b7c726520f/Resources/dmg-readme.txt#L1-L20) |
| **Herbivora** | 打包文档声明 DMG 包含 App、Applications 和 `READ ME FIRST.txt`。它分别记录了在挂载卷内打开与复制到 Applications 后打开的提示，说明从 Applications 启动。 | 把「拖入应用程序，再从那里打开」写成两个明确动作。[打包文档](https://github.com/mariosandovalmx/Herbivora/blob/main/packaging/README.md#signing-and-notarization) |
| **Chandra CIAO 4.18** | 官方安装页展示了 Finder 截图，拖拽箭头与短指引放在背景上，卷根目录另有 `README.txt`。安装对象是科学软件目录。 | 参考把简短动作写在背景、把箭头放在真实图标之间的布局。[官方安装页和 Finder 截图](https://asc.harvard.edu/ciao/download/ciao_dmg.html) · [打包配置](https://github.com/cxcsds/ciao-dmg/blob/1cd37eec2c3b819935c2c2762c478ae983df9b81/CIAO_DMG/dmg_settings.py#L20-L53) |
| **OpenIDEA v0.1.50** | 只读挂载 arm64 实物，卷根目录有 App 和 Applications 两个可见项。App 和 DMG 都使用 Developer ID，DMG 的装订票据校验通过。 | 参考拖拽布局。该版本开箱体验依赖签名和公证。[发布包](https://github.com/l0ng-ai/openidea/releases/tag/v0.1.50) · [公证工作流](https://github.com/l0ng-ai/openidea/blob/83364c5423e3a541afcda84ee9e00ca03e7ec6dd/.github/workflows/release-build.yml#L116-L131) |
| **Strafe** | 在官网两个 macOS DMG 下载按钮上方直接说明 App 未公证，并写出首次打开的 **Open Anyway** 步骤。 | 用户在下包前就能找到指引。[官方下载页](https://strafe.chat/download/) |
| **FileMorrow** | 发布的 DMG/ZIP 使用 ad-hoc 签名且未公证。文档把同一 Release 的校验文件、复制到 Applications、首次打开与系统设置确认串在一起。 | 让下载校验和首开说明在同一条路径上。[GitHub 安装说明](https://github.com/M-Nabeegh/FileMorrow#install-a-github-release) |
| **cix** | 曾随 DMG 放 `READ ME FIRST.txt`，后来把首开步骤移到 Release 正文和文档，理由是弹出 DMG 后用户可能才遇到拦截。 | 在下载入口保留随时可查的步骤。[macOS 打包记录](https://github.com/dvcdsys/code-index/blob/87b6bfff8bca24cb29d9b4439f9ada92188e539f/mac/README.md#L154-L164) |

Apple 的流程从尝试打开 App 开始。遇到无法验证开发者或无法验证 App 的提示时，若确认来源可信，可以在系统设置的「隐私与安全性／隐私与安全」中选择「仍要打开」。macOS 15 起，Control 点按的旧方法已取消。设备管理策略可能限制手动批准。Apple 对「App 已损坏」和「会损坏你的电脑」另有诊断说明，应分别处理。[Apple 支持](https://support.apple.com/zh-cn/102445) · [macOS 15 Gatekeeper 变更](https://developer.apple.com/news/?id=saqachfa) · [Apple 平台安全](https://support.apple.com/guide/security/gatekeeper-and-runtime-protection-sec5599b66df/web)

## OpenDirector 怎么落地

1. **Finder 首屏**采用图标视图。左侧是可拖拽的 `OpenDirector.app`，右侧是用作拖放目标的 `Applications` 快捷方式，中间的箭头画在背景上。背景上方标明第一步，下方写第二步及验证提示的处理办法。DMG 根目录只保留这两个可见项，双语步骤直接显示在窗口里。
2. **CI 打包**在 `apps/desktop/installer/macos/` 保存双语背景 PNG（1× 和 2×）和 `dmgbuild` 配置。由 `dmgbuild` 使用已做 ad-hoc 签名的 `.app` 生成 DMG，在 `.DS_Store` 写入图标视图、窗口尺寸、位置和背景引用。构建无需在 CI 中操作 Finder。若双击后系统只挂载磁盘，可在访达侧栏的「位置」打开 `OpenDirector` 卷。[dmgbuild 配置文档](https://dmgbuild.readthedocs.io/en/stable/settings/) · [Apple 磁盘映像打包说明](https://developer.apple.com/documentation/xcode/packaging-mac-software-for-distribution)
3. **官网和 GitHub Release**在 macOS 下载入口旁注明「此版本未经 Apple 公证」，放上可阅读、可复制的双语文字指引。DMG 无法挂载、Finder 以列表视图打开，或弹出磁盘后遇到拦截时，用户仍有入口。完整指引提供两种系统语言的截图和同版本的 `.sha256`。现有工作流只对 Release 草稿上传资产，第一份带背景指引的公开 DMG 随下一版本发布。[草稿上传检查](https://github.com/ThinkFlowLab/OpenDirector/blob/v0.1.5/.github/workflows/desktop-release.yml#L162-L212)

### 背景图片文案

**1. 拖到「应用程序」 / Drag OpenDirector to Applications.**

**2. 从「应用程序」打开 OpenDirector / Open OpenDirector from Applications.**

此版本未经 Apple 公证。若系统提示无法验证 App 或开发者，请先确认安装包来自官方 GitHub Release，再前往「系统设置 → 隐私与安全性 → 仍要打开」。

Apple has not notarized this build. If macOS can’t verify the app or its developer, confirm that you downloaded it from the official GitHub release, then go to **System Settings → Privacy & Security → Open Anyway**.

图片只呈现安装步骤，系统告警和排障细节放在网页。背景与图标标签保留足够对比度和间距，中文与英文采取相同的视觉层级。

### 官网排障入口

| 遇到的问题 | 指引 |
| --- | --- |
| 双击 DMG 后没有可打开的安装卷，或显示文件已损坏 | 从 GitHub Release 重新下载对应 Apple 芯片版本并核对同版本 SHA-256。仍失败时提供 macOS 版本、文件名及原始提示，交由项目排查。 |
| 从「应用程序」打开时显示无法验证 App 或开发者 | 确认来源并关闭提示。在「系统设置 → 隐私与安全性」（部分版本称「隐私与安全」）找到 OpenDirector，点按「仍要打开」并按提示确认。 |
| 看不到「仍要打开」 | 确认已经从「应用程序」尝试打开一次，并重新进入系统设置。受管设备请联系管理员，其他情况提交原始提示。 |
| 系统识别到恶意软件，或提示 App 会损坏电脑 | 停止启动并向项目反馈。 |

## 发布验收

原型使用 `dmgbuild 2.0.0` 在 Apple 芯片 macOS 27.0.1 上生成。样包带独立命名的占位 App。只读挂载并解析 `.DS_Store`，确认 700 × 410 窗口的背景引用可解析、两枚图标位置符合设计，`Applications` 指向 `/Applications`。预览图为使用同一背景制作的效果图。Finder 自动弹窗和真实 App 的首次打开仍待发版验收。

- **自动检查**挂载最终的只读 DMG，确认 `.DS_Store` 和背景文件入包、背景引用可解析，校验两个可见项及 `Applications` 链接目标。保留 App 签名校验、运行时冒烟和最终产物 SHA-256 校验。
- **Finder 首屏检查**在默认访达设置下双击 DMG，记录系统是否在挂载后自动打开窗口，确认图标位置、箭头和双语步骤完整可见。检查浅色和深色模式及窗口尺寸。将 Finder 切到列表视图时，官网和 Release 的文字指引仍可用。
- **首次安装检查**在干净、无 OpenDirector 放行记录的 Apple 芯片环境，从实际分发入口用 Safari 下载候选 DMG，确认下载隔离属性存在。覆盖 macOS 15 和项目支持的近期版本，分别使用简体中文和英文系统。按背景提示拖入 Applications，再从 Applications 首开。出现系统拦截时，核对能找到 OpenDirector 的「仍要打开」条目并完成确认。进入应用后弹出 DMG，退出 App 并重新启动。记录发布版本、系统版本、设置页和实际提示。
- **入口检查**官网的两个语言版本和 Release 都能在下载入口附近找到首次打开说明。模拟无法挂载 DMG 或看不到「仍要打开」时，核对网页能提供下一步操作和反馈入口。

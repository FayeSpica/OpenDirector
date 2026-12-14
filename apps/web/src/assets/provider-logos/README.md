# Provider logos / 服务商图标

MOSS uses the official favicon from https://platform.moss.cn/favicon.svg?v=1.
The SVG is bundled locally and keeps its original colors and background.

MOSS 使用上述开放平台的官方图标。本地图标随应用打包，保留原始颜色及背景。

RunningHub uses the original 256 × 256 PNG embedded in its [official favicon](https://www.runninghub.cn/_slivers/static/favicon.ico?v=1.4).
RunningHub 使用官网图标内嵌的原始 PNG，随应用本地打包。

Every built-in provider preset must declare a registered `logoOrganization`. Bundle its image locally through `modelLogoUrls.ts` and register it in `modelBrands.json`. Set `local` for original-color assets in this directory. The Web tests check preset mappings and files. The provider settings browser gate checks that the picker displays decodable images.

每个内置供应商预设都必须指定已注册的 `logoOrganization`。在 `modelBrands.json` 登记品牌，通过 `modelLogoUrls.ts` 打包图标。本目录中保留原色的资源设置 `local`。Web 测试检查映射与文件，供应商设置浏览器门禁检查列表中的图片能否解码和显示。

- Higgsfield Open uses the [official icon](https://higgsfield.ai/icon.png). Higgsfield Open 使用官网图标。
- Both OpenDev presets use the [API console icon](https://api.openai-next.com/fileSystem/download/20260817/d35f4e98f2b2206fae8d814d0f7467dbbc329e176d7243f17981f6ff058e4cd4.png). 两个 OpenDev 预设共用 API 控制台当前的 Vectrust 图标。
- Atlas Cloud uses the installed Lobe Icons package. Atlas Cloud 使用已安装的 Lobe Icons 图标。

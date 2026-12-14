# Provider and model badges / 供应商和模型标识

The provider picker, model cards, assistant and harness selector share the
OpenDirector text badges in `../../features/providers/modelBrands.json`.
The policy applies to every entry. Use a unique pair of uppercase Latin
letters in the project style. A provider must resolve its own organization
without relying on a model alias. Service names identify compatibility.

The audit covered the former Higgsfield and OpenDev/Vectrust website PNGs,
RunningHub favicon, MOSS SVG and Lobe Icons (including Atlas Cloud). No
third-party artwork is approved for these badges. Website availability,
a source URL or an icon package license alone does not establish permission
to display a brand and redistribute its artwork.

Run `npm run check:brands` and `npm run build`. The gate rejects image
fields and unreviewed Web image files. `apps/web/artwork.json` pins the
project artwork and welcome screenshots by SHA-256. Check their provenance
before changing a digest. Hashes detect changes and cannot grant rights.

A future brand exception requires a separate review of the rights holder,
source URL, exact asset digest, copyright license and attribution, written
permission or published terms covering trademark display and redistribution
in source, Web and desktop packages, any restrictions and expiration.
Record review evidence without publishing private contracts. Update the
policy, gate, notices and tests together only after approval. Keep the
original badge while permission is unresolved.

供应商列表、模型卡片、助手和运行时选择器共用项目自绘的双字母标识。
在 `../../features/providers/modelBrands.json` 登记唯一的大写字母组合。
清单中的统一来源和许可证适用于每条记录。供应商必须显式关联组织，不能依赖模型别名。

本次排查覆盖 Higgsfield、OpenDev/Vectrust、RunningHub、MOSS 官网图片和
Lobe Icons（含 Atlas Cloud）。目前没有获准使用的第三方品牌图片。
下载地址和图标库许可不能单独证明品牌展示及图片再分发权限。

运行 `npm run check:brands` 和 `npm run build`。门禁拒绝图片字段和未审核的
Web 图片。修改 `apps/web/artwork.json` 内项目美术资源、欢迎页截图的摘要前须核对来源。
摘要只能检测变化，不能证明授权。

未来如需引入官方图片，单独审查权利人、来源、文件摘要、著作权许可、署名、
商标展示及源码、Web、桌面再分发的书面许可或公开条款、限制和有效期。
保留可核对的依据，勿公开私人合同。审核通过后同步调整策略、门禁、声明及测试。
许可未明确时继续使用自有标识。

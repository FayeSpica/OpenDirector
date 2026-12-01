# OpenDirector 画布工作流

用 `generation-spec update --file` 时，先读取最新配置，把完整对象放在 `payload.spec`，只改本次指定字段。已有采纳结果时保留 `currentResultId`，并原样带上 `kind`、`purpose`、`projectId`，在 `expectedVersions` 提供当前版本。修正无效请求后使用新的操作 ID。

原生 Agent 的登录 shell 如果选中了另一套 OpenDirector CLI，优先使用当前轮次自带的 `./.opendirector-bin/opendirector`（Windows 使用 `.opendirector-bin/opendirector.cmd`）。该入口使用服务端同一套 Python 环境。

## 1. 选择项目和模型

使用当前工程及已有源片和肖像。读取 `opendirector project show` 和 `opendirector model list --kind video`，从 `opendirector capabilities` 核对 `pipeline.plan`、`pipeline.start`、`pipeline.execution.get`。

准备片段前，确认 Agent 能打开一张肖像。素材只在项目里时，用 `opendirector query asset.preview --object-id <portrait-asset-id>` 取得 `preview.path`，再用看图工具打开。无法查看时，暂停并请用户选择支持图像输入的 Agent 模型。

从 `inputRules` 核对参考模式、输入限制、时长、分辨率和音频。换用兼容模型需要用户同意时，在修改画布前确认。

Ref2VA 使用 `videoMode: reference`。需要续接导帧时，选择 `fasth3-omni` 并核对 `inputRules.videoCapabilities.timelineGuides: true`。

规划前检查一次模型可用性。若能力声明因协议未提供而显示 `unknown`，依据兼容配置的 `inputRules` 继续走分组预检。预检或提交拒绝时，报告具体原因。用[实际导帧任务](#使用时间线导帧续接源视频)验证导帧是否送达。复现旧结果时，核对部署、实际使用的换人适配器设置、分辨率和随机种子。FastH3 换头时，若模型支持且用户未指定分辨率，选 768P。跨轮比较人物或切点前，先核对生成回执中的实际分辨率。

## 2. 搭建画布

按[分段计划](video-segment.zh.md)准备片段。原文件只在项目素材库时，用 `project show` 查素材 ID 和版本，再下载原始文件到尚不存在的路径（扩展名与原文件一致）：

```sh
opendirector asset download --id "$SOURCE_ASSET_ID" --revision "$SOURCE_ASSET_REVISION" --output source.mp4 &&
ffprobe -v error -show_streams -of json source.mp4
```

同一命令也可下载肖像，无需编辑租约。在 Agent Shell 中，把下载文件和检查用文件放在本轮执行目录。普通终端可在 `asset` 前加 `--project` 选择项目。

在 Agent Shell 中，用 `opendirector asset import <file> --kind <video-or-image>` 登记裁切片段或[符合处理条件的肖像衍生图](prompt-writing.zh.md#确定替换范围)。衍生自已有画布节点时，加 `--source-item-id` 和 `--source-asset-id`。把登记后的素材显示为节点，绑定到计划中的视频或肖像位置。每段剪好的源片是该段的 `<Video 1>`。 记录每次成功导入回执里的素材 ID 和指纹，建图时按回执绑定。重试产生重复项时，核对指纹和来源后复用其中一项，继续建图。清理重复项留给单独操作。

导入源片段前，用 `ffprobe -v error -show_streams -of json <clip>` 检查[内嵌原声](video-segment.zh.md#源片段保留原声)。核对切点和说话附近同步后，将检查过的片段版本作为 `<Video 1>`。只有需要另一份声音来源时才单独添加音频参考。保持 `generateAudio: true`（FastH3 适配器会拒绝 `generateAudio: false`）；交付音轨由时间线控制。

指定固定引用、输出设置或导帧时，用 `canvas create-generation --file`。固定引用来自画布节点时，`source` 填完整的 `AssetRef` 对象，`sourceVersion` 填画布节点版本。更新已有规格用 `generation-spec update`，传完整规格和当前修订号。

搭建草稿分组须满足以下不变量：

- **分组与生成规格。** 把生成节点和时间线放在一个未锁定、可见的顶层分组中。每段使用独立生成规格：`videoMode: reference`、显式整数 `parameters.seed`（不填写模型不支持的采样参数）以及唯一的固定源视频引用。
- **引用与 H3 导帧。** 固定每张外观参考图的版本并保持顺序。发布前清除 `materialOverride`，等待这些规格中尚未结束的任务完成。仅当已保存的组装设置了 `requireTimelineGuides: true` 并通过 `guideExemptItemId` 指定该节点时，才保存空的 `parameters.h3Segment: {}`。没有这种组装的独立步骤省略此字段，即使下游用它的结果做导帧。续接段保存 `{guideReferenceId, sourceFrames}`。发布前回读规格；如遇视频参考数量超限，先核对 `h3Segment` 及唯一固定源视频引用。
- **时间线与交付音轨。** 每个分组使用独立可见的时间线（用 `creation.batch` 组合 `editor.create` 与 `canvas.show` 创建）和未使用的 `outputItemId`。时间线尺寸设为所选分辨率和宽高比下模型的实际输出尺寸，帧率与标准化源片一致。用 `opendirector editor save --help-field payload.document@timeline` 查看文档格式。先建一条空 `visual` 轨（无叠加字幕）和一条 `audio` 轨，音轨只放一段素材，从时间线零点开始（`inPoint: 0`，`outPoint` 等于 `frameCount / fps`，`speed: 1`，`volume: 1`，未静音），绑定所选交付音轨的精确素材版本。编辑器 `inputConnections` 的 `sourceId` 填音频画布节点 ID、`slotId` 填该音频片段 ID，且素材版本一致。设置 `outPoint` 前确认音频时长足够覆盖全片。

### 核对已保存的连线

搭好画布后回读 `project show`。从项目视频节点裁出的片段应有可见素材节点，且 `provenance.sourceItemId` 指向原视频节点。计划中的肖像、源片段和导帧连线都应有指向正确生成规格的有效引用（`follow_current` 看 `source.id`，`pinned` 看 `sourceVersion.id`）。导帧来源出结果后检查实际解析到的素材。

画布缺连线时，先查已保存的引用和两端可见节点，再查**显示连线**开关。流程在发布前停止时，说明最后完成的步骤和缺失的节点或引用。

### 保存可见计划并预演流水线

批量建图时先创建分组，再创建子节点。按整张画布规划子节点时，在 `canvas.show` 的 `payload` 中与 `item` 同级填写 `positionSpace: "canvas"`（`canvas.createGeneration` 也填在 `payload`）。如果坐标从组左上角起算，明确填写 `positionSpace: "parent"`。换组并保持视觉位置时，在 `canvas.update` 中同时传入 `parentId` 和 `preserveCanvasPosition: true`。生成前检查回执的 `canvasPlacements`，修正意外越界或重叠。

调用模型前，把计划保存成同一分组内可读的文本节点。用 `asset.writeText` 登记文本，再用 `canvas.show` 绑定回执中的文本 AssetRef，也可以通过等价的画布操作完成。节点要足够大，能读清源帧区间、人像绑定、首帧、导帧来源和帧号、保留区间及原声策略。回读计划、生成规格和引用。

- 用 `validate_frame_plan.py frame-plan.json --enforce-window-limit --inspection shot-inspection.json --normalized-source "$NORMALIZED_SOURCE"` 核对帧归属和输入窗口。窗口使用连续真实源帧，内嵌音画保持同步，满足 `17k+5` 对齐和六秒上限。检查切点两侧及实际送入模型的首帧，包括倒放输入。
- 跨切镜和换位跟踪同一人物。把保存的 `[Shot N]` 映射、有序肖像版本和关键遮挡与实际参考片段核对。用 `build_head_prompts.py` 渲染结构化输入并回读保存文本。结构化输入留在计划证据中。
- 自动组装时，用当前分组版本执行 `group.configureAssembly`，保存时间线和成片节点 ID，以及有序生成段的 `inFrame`、`outFrame`。按需设置 `reverse`、`frameLimit`。导帧链配置 `requireTimelineGuides: true`，并用 `guideExemptItemId` 指定唯一锚点。组装器只接收生成片段，此配置只支持一个免导帧锚点。有源片直通，或独立锚点与多条导帧链混排时，保留完整编辑计划，在可编辑时间线组装已核验片段。不要保存缺段的自动组装配置。
- 自动组装时用 `validate_frame_plan.py frame-plan.json --project-snapshot saved-project.json --pipeline-group-id "$GROUP_ID"` 核对保存的配置。混合时间线先放入源片直通片段。同一固定素材可用于多个不同裁切区间。同一个画布源节点只保留一条组装输入连接，其他区间直接绑定该素材。逐段确认出点不超过导入素材的时长，再用保存的快照和 `--timeline-id "$TIMELINE_ID" --preflight` 核对。
- 用目标范围和缓存策略调用 `pipeline.plan`。核对生成节点 ID、导帧依赖和预期组装步骤，确认 `issues` 为空。只要求计划或提示词时交付到对应阶段。用户要求先审阅时，等确认后再生成。

## 3. 执行并审阅

按分组运行时，预演和启动使用同一范围：

```sh
opendirector query pipeline.plan --file pipeline-plan.json
opendirector --operation-id "$START_ID" pipeline start --file pipeline-start.json
opendirector query pipeline.execution.get --object-id "$EXECUTION_ID"
```

整片请求用一次分组 Run，预览和启动都要覆盖计划内全部生成节点。从该 Run 领取开场结果做检查。只有明确要求局部试跑或必须人工验收导帧来源时才使用选区执行。

`pipeline-plan.json` 内容为 `{"scope":{"kind":"group","groupId":"GROUP_UUID"},"cachePolicy":"reuse"}`。在 `pipeline-start.json` 中把该对象放在 `payload` 下。从回执取 `pipelineExecutionId`。响应丢失时保留原操作 ID，刷新后查询同一次执行。受理未明确时不要另发付费任务。暂停和继续用 `pipeline pause`、`pipeline resume`，均指定执行 ID。确认失败或跳过后，先核对保存的输入是否仍合适，再用 `pipeline retry`。

需要逐段批准导帧时，按依赖顺序拆成多个选区执行，范围为 `{"kind":"selection","itemIds":[...]}`。先确认上游通过，再启动下游，并核对当前导帧引用解析到已采用的上游素材。分组流水线会自动启动就绪下游，生成结果也可能自动采用。需要保留未采用候选时，用普通生成命令提交候选，明确采用前不纳入组装。

### 检查结果与重试

按成功任务回执里的素材 ID 和版本下载候选。下载路径使用带任务或素材 ID 的新文件名。逐帧审阅或组装前，将文件的 SHA-256 与回执中的素材指纹核对。若不一致，按同一素材 ID 重新下载并核验，再判断成片。


按相同速度对照原片、原始生成和保留区间，检查人物、动作与对话归属、切点、遮挡和导帧。记录首个失败源帧、任务 ID 及所需改动。

只改提示词或说话人绑定时，等上一轮稳定后修改同一个片段规格，固定 seed、引用和采样参数。用 `reuse` 预演新一轮分组流水线，核对修改段及其下游重跑、符合条件的无关段命中缓存。缓存命中不能证明部署仍在用同一套权重和配置，跨模型配置复用前要另行核对。输入不变、只需重抽时，指定目标节点使用 `force_from_node`，或用 `from_node` 范围执行并单独组装。

### 使用时间线导帧续接源视频

选择声明 `timelineGuides: true` 的 `fasth3-omni` 配置，按计划步骤设置 `parameters.h3Segment`：

| 片段 | 保存的设置 |
| --- | --- |
| 独立 Ref2VA 步骤 | 省略整个 `h3Segment`。已保存的组装计划设置了 `requireTimelineGuides: true`，且 `guideExemptItemId` 指向该节点时，节点才可作为锚点将导帧字段留空。 |
| 已声明的锚点 | 显式保存 `h3Segment: {}`，导帧字段留空。 |
| 续接段 | `guideReferenceId` 指向从 `step.upstreamItemId` 发出的有效 `follow_current` 引用，`sourceFrames` 与 `step.sourceFrames` 的索引及顺序一致。 |

后端单独抽取并上传两张导帧，依次放在 `0` 和 `21` 槽位。连续镜头分段时，上游结果须覆盖下游输入第 `0`、`21` 帧对应的两个源片时刻；按生成方向匹配，组装时只裁去一次重叠。对于长度为 `N` 的反向前缀，恢复正序后、裁切前的索引 `i` 对应原始帧索引 `N - 1 - i`。

提交后，用冻结的 `inputSnapshot.spec.parameters.h3Segment.guideReferenceId` 在 `inputSnapshot.references` 中核对导帧素材版本和 `sourceFrames` 顺序。验收部署时，按远端任务 ID 确认服务端收到 `0`、`21` 两槽位导帧，并另行检查输出对应帧与保留接缝。

## 4. 组装和交付

流水线及自动组装步骤成功后，从保存的成片节点读取实际绑定素材。混合时间线则先插入精确的源片直通区间，再按计划裁切、排列已核验的生成结果。 保存前核对每条保留的 `inputConnections.slotId` 都能在新版时间线找到对应片段，并且两处素材引用完全一致。片段沿用同一素材和连接时，保留该片段 ID。确认生成素材来自当前流水线中成功或已复用的步骤。用 `opendirector project show > saved-project.json` 回读时间线，填写帧计划并下载成片校验：

```sh
python3 "$SKILL_DIR/scripts/validate_frame_plan.py" frame-plan.json --inspection shot-inspection.json \
  --project-snapshot saved-project.json --timeline-id "$TIMELINE_ITEM_ID" --output "$RENDER_FILE"
```

检查解码后的首尾保留帧，以及每个接缝和计划切点两侧（含生成片段内部切镜）。记录残留偏移或未通过的区间，交付通过校验的成片节点并注明实测帧数、帧率和交付音轨。

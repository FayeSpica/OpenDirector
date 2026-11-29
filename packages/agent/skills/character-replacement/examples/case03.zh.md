# Case03 · H3 Agentic Continuation

> 使用准备好的 Case03 素材替换指定的五位表演者。从 B 开始，反向续接到 A，再正向续接 C → D → E。按 A → B → C → D → E 交付可编辑时间线和 MP4。
>
> **历史基线说明：** Case03 用于逐字复现已验收的旧 ComfyUI 基线，因此保留了旧版提示词（`case03_prompts.json`）、尾帧补齐（A/B/C）和超过 6 秒的窗口（C/D/E）。**规划新素材时严禁模仿这些历史例外。** 校验 Case03 时运行不带 `--enforce-window-limit` 的 `validate_frame_plan.py case03-frame-plan.json`，以及 `check_prompt.py saved-prompts.json --expected case03_prompts.json`。

[分段计划](case03-segment-plan.zh.md)记录源片窗口、肖像顺序、导帧和裁切。五段使用 [Case03 的原版提示词](case03_prompts.json)，随机种子为 0。计划覆盖 24 FPS 的完整工作源片，共 648 帧。

直接用下方脚本在当前工程建立分组。旧画布文件保留作历史参考。

## 准备流水线

用 `opendirector model list --kind video` 选择满足 `inputRules.profile: fasth3-omni` 和 `inputRules.videoCapabilities.timelineGuides: true` 的 FastH3 Omni 配置。将 Case03 完整源片归一化为 24 FPS CFR、648 帧，按[输入窗口](case03-segment-plan.zh.md#源片窗口和人物映射)准备五段模型输入。A 和 B 先一起倒放音画，再补帧。在当前项目登记完整源片、五段输入、五张肖像和交付音轨。

| 肖像 | 源人物 | 片段 |
| --- | --- | --- |
| `<Picture 1>` | 原片中穿浅色西装的中间表演者 | A、B、C、D、E |
| `<Picture 2>` | 右侧前景人物 | B、C |
| `<Picture 3>` | 左侧背景人物 | B、C |
| `<Picture 4>` | 左侧前景人物 | B、C |
| `<Picture 5>` | 右侧背景人物 | B、C |

每段使用它自己的已准备片段作为 `<Video 1>`。肖像按上表顺序传入。续接从同一次执行中指定的上游结果取两张导帧。

将 `CASE03_DIR` 设为 skill 的 `examples` 目录。脚本输出画布批次、组装命令和审阅文本。

```sh
opendirector project show | python3 "$CASE03_DIR/case03_canvas.py" \
  --model "$MODEL_CONFIG_ID" --master "$MASTER_ASSET_ID" \
  --source-a "$SOURCE_A_ID" --source-b "$SOURCE_B_ID" \
  --source-c "$SOURCE_C_ID" --source-d "$SOURCE_D_ID" --source-e "$SOURCE_E_ID" \
  --portrait "$PORTRAIT_1_ID" --portrait "$PORTRAIT_2_ID" --portrait "$PORTRAIT_3_ID" \
  --portrait "$PORTRAIT_4_ID" --portrait "$PORTRAIT_5_ID" \
  --soundtrack "$SOUNDTRACK_ID" --plan-locale zh-CN --assembly-file case03.assembly.json --plan-file case03.plan.md > case03.batch.json &&
opendirector creation batch --file case03.batch.json &&
opendirector group configure-assembly --file case03.assembly.json
```

把 `case03.plan.md` 保存成同一分组内可读的文本节点。按[执行指引](../workflow.zh.md#3-执行并审阅)预演分组流水线，核对 B 为唯一免导帧锚点、四条导帧依赖，以及最后的组装步骤。启动后用回执中的 `pipelineExecutionId` 查询进度。期望成片为 24 FPS、648 帧，包含 A–E 五段及交付音轨。

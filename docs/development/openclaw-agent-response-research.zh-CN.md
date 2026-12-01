# OpenClaw Agent 回复验证调研

本次核对 OpenClaw 官方文档及源码快照 `bcf1a95ddffb9f2a3497841591481fc03265c2b5`，重点是如何验证完整回复、工具续跑和用户实际收到的结果。结论来自静态核对，本次未运行 OpenClaw QA。

## 模型和消息通道可以独立选择

| 配置 | 实际覆盖 | 证据边界 |
| --- | --- | --- |
| `mock-openai` + `qa-channel` | 真实 Gateway 和内嵌 Agent runtime，经本地协议 mock 收取确定性模型输出。可验证流事件、工具执行路径、终态和记录落盘。 | 模型输出由场景控制，消息通道是合成的。 |
| `live-frontier` + `qa-channel` | 真实模型参与选工具、续跑及生成终态回复，QA 通道观察外发消息。 | 结论适用于实际运行的模型、账户和场景，外部消息平台未参与。 |
| `mock-openai` + 真实消息通道 | 以固定模型回复验证消息平台到 Gateway 的往返及可见结果，例如 Telegram 测试服务器。 | 可以复现实平台投递或流式展示问题，模型质量仍需单独观察。 |

来源：[QA 概览](https://docs.openclaw.ai/concepts/qa-e2e-automation)、[QA 运行器与 Telegram 场景](https://docs.openclaw.ai/help/testing/qa-runners)、[真实通道配本地模型的 Matrix 示例](https://docs.openclaw.ai/concepts/qa-e2e-automation/operator-flow)。

`mock-openai` 是 OpenClaw 自己维护的场景驱动 mock。Responses HTTP mock 可以按固定间隔发送文本增量，事件构造器可以在回复中产生工具调用、最终文本及部分输出后失败。另有 `aimock` 用于协议、fixture、录制回放和故障注入实验。各 provider 自己提供模型默认值、启动方式、认证准备及能力标记，suite 通过注册表获取配置。[扩展 QA 栈](https://docs.openclaw.ai/concepts/qa-e2e-automation/extending-the-stack)、[HTTP 流实现](https://github.com/openclaw/openclaw/blob/bcf1a95ddffb9f2a3497841591481fc03265c2b5/extensions/qa-lab/src/providers/mock-openai/mock-openai-responses-http.ts#L10)、[事件构造器](https://github.com/openclaw/openclaw/blob/bcf1a95ddffb9f2a3497841591481fc03265c2b5/extensions/qa-lab/src/providers/mock-openai/mock-openai-events.ts#L289)、[Provider 注册契约](https://github.com/openclaw/openclaw/blob/bcf1a95ddffb9f2a3497841591481fc03265c2b5/extensions/qa-lab/src/providers/README.md)。

## 场景怎样证明回复正确

- `source-docs-discovery-report` 让 mock 和 live 复用同一场景流程及产物检查，仅在 mock 下检查 provider 日志中的预定工具名。这样既能走同一条业务路径，也能给 mock 增加确定性断言。[共享场景](https://github.com/openclaw/openclaw/blob/bcf1a95ddffb9f2a3497841591481fc03265c2b5/qa/scenarios/workspace/source-docs-discovery-report.yaml#L38)。
- `cron-blocked-outcome` 使用专用模型 fixture 覆盖受阻任务的回复，便于固定模型输出并验证系统怎样记录受阻结果。[场景](https://github.com/openclaw/openclaw/blob/bcf1a95ddffb9f2a3497841591481fc03265c2b5/qa/scenarios/scheduling/cron-blocked-outcome.yaml)、[模型 fixture](https://github.com/openclaw/openclaw/blob/bcf1a95ddffb9f2a3497841591481fc03265c2b5/extensions/qa-lab/src/providers/mock-openai/mock-openai-cron-blocked-outcome.ts)。
- `session-streaming` 启动真实子 Gateway 和按间隔发送增量的本地 provider。从 Agent RPC 收集流事件，检查 run 和 session 归属、序号严格递增、文本之后只出现一次生命周期终态、增量拼接等于唯一的持久化助手消息。场景还验证该 RPC 未触发通道投递。[场景契约](https://github.com/openclaw/openclaw/blob/bcf1a95ddffb9f2a3497841591481fc03265c2b5/qa/scenarios/agents/session-streaming.yaml#L10)。
- `instruction-profile-artifact-followthrough-live` 要求真实模型通过工作区指令找到输入、读取 nonce，再生成字节完全匹配的文件。断言包括 read/write 调用和成功回执一一对应、次序正确、工具完成后只产生一次可见最终回复，以及通道只观察到一次匹配的外发结果。场景配置 `retryCount: 0`，并把输入、工具回执、持久化状态和可见回复联合起来判定。[场景配置](https://github.com/openclaw/openclaw/blob/bcf1a95ddffb9f2a3497841591481fc03265c2b5/qa/scenarios/agents/instruction-profile-artifact-followthrough-live.yaml#L10)、[工具及回复断言](https://github.com/openclaw/openclaw/blob/bcf1a95ddffb9f2a3497841591481fc03265c2b5/qa/scenarios/agents/instruction-profile-artifact-followthrough-live.yaml#L219)。

`qa suite` 将所选场景写入 `qa-evidence.json`、`qa-suite-summary.json` 和 `qa-suite-report.md`。默认任一场景失败则返回非零。OpenClaw 将 mock parity 和真实通道检查用于不同的 CI 和发布场景。[QA 运行器](https://docs.openclaw.ai/help/testing/qa-runners)。

## 对 OpenDirector 的对应关系

OpenDirector 的 bundled OpenCode 回归已经用本地 mock 经真实 CLI 检查回复文本、工具结果续跑、请求次数、资产持久化和会话恢复，也区分正常 HTTP 流结束、中断和取消。若需要扩大 Agent 回复的验收，可以沿用这一入口，分别检查运行标识、增量顺序、终态和重开会话后的完整回复。涉及项目改动时，同时检查工具回执与项目实际内容，避免仅凭助手文案判定成功。[OpenDirector 验证指南](validation.md#环境与基本命令)。

本仓库视觉验收已有三个可参照的入口，分别用 harness、真实 OpenCode 配模拟 provider，以及 opt-in 真实模型运行视觉输入场景。[视觉输入验收测试](../../tests/test_agent_visual_gate.py)。

真实模型验收可以用独立临时项目，通过正常助手入口提交带明确产物要求的任务，检查工具调用与回执的前后关系、实际产物和最终回复。结构化的产物条件可以保留确定性，回复措辞则只检查它与实际结果一致。涉及图片或视频创作质量的任务还需要独立的产物验收。这里是基于 OpenClaw 场景和 OpenDirector 项目约束的建议，尚无本次实跑结果。[OpenClaw 真实模型场景](https://github.com/openclaw/openclaw/blob/bcf1a95ddffb9f2a3497841591481fc03265c2b5/qa/scenarios/agents/instruction-profile-artifact-followthrough-live.yaml#L10)、[统一项目架构](../architecture/unified-project.md)。

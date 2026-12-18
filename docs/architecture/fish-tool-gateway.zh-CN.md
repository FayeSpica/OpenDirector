# Fish 直接调用 Agent 工具

在 API 和 Vite 开发进程中均设置 `OPENDIRECTOR_VOICE=1`，使用本机回环地址打开 `/?setup=voice`。仅用于临时测试项目。

## 问题定位

语音转写（ASR）的输出是转写文本。委派（handoff）的标志是另一个 Agent 接手推理。这里需要的是模型直接调用工具（model-controlled tool calling），因为 Fish 已经能给出函数名和参数，欠缺的是对现有业务能力的访问。

## 按对实现的影响排序

| 术语与实例 | 在本原型中的含义 | 可以直接交给开发者的要求 |
| --- | --- | --- |
| 1. [模型控制工具调用 · MCP](https://modelcontextprotocol.io/specification/2025-06-18/server/tools) | Fish 自己选择工具并组织参数。 | 从函数事件进入 ToolGateway.call，禁止启动 AgentRuntimes.stream。 |
| 2. [工具发现 · MCP](https://modelcontextprotocol.io/specification/2025-06-18/server/tools) | 语音和现有运行时从同一目录获得工具。 | 从 tools() 构建目录，测试新增工具无需前端改枚举。 |
| 3. [输入模式 · MCP inputSchema](https://modelcontextprotocol.io/specification/2025-06-18/server/tools) | 每个函数用 JSON Schema 描述参数。 | 保留嵌套字段与必填约束，仅转换 Fish 的函数外层格式。 |
| 4. [函数调用输出 · Fish](https://docs.fish.audio/api-reference/endpoint/websocket/realtime) | 结果通过 function_call_output 返回给发起调用的模型。 | 收到业务回执就回传，允许画布并行刷新。 |
| 5. [请求关联 · JSON-RPC](https://www.jsonrpc.org/specification) | 用 ID 匹配请求与响应。 | 原样回传 call_id，不用事件到达顺序匹配。 |
| 6. [幂等操作 · AWS](https://docs.aws.amazon.com/wellarchitected/latest/reliability-pillar/rel_prevent_interaction_failure_idempotent.html) | 同一请求重放不能重复写入。 | 在同一网关会话内复用调用 ID，测试重复创建只得到一个节点。 |
| 7. [人工确认 · MCP](https://modelcontextprotocol.io/specification/2025-06-18/server/tools) | 用户可以查看和拒绝有影响的工具调用。 | 语音入口默认自动执行，可停止后续调用，已提交的操作仍然生效。 |
| 8. [结构化结果 · MCP](https://modelcontextprotocol.io/specification/2025-06-18/server/tools) | 用独立字段描述结果，方便控制可外发信息。 | 回传状态、版本和几何信息，排除正文、路径、素材和原始错误。 |
| 9. [打断 · Fish](https://docs.fish.audio/api-reference/endpoint/websocket/realtime) | 用户重新说话时上轮输出可能还在途中。 | 丢弃过期响应，已经被后端接受的写入按回执处理。 |

## 相邻领域的经验

- 分布式 RPC 的请求关联和幂等机制可以处理乱序与重放。它们无法证明用户有权修改项目，仍需校验编辑会话、对象版本与锁。
- 实时语音的打断和函数结果回传能缩短对话等待。停止当前回答不能撤销已提交的画布命令，更不能取消已接受的付费任务。

## 改写后的需求

Fish Realtime 直接使用 OpenDirector 的工具目录，通过当前项目绑定的 ToolGateway 执行调用。浏览器在用户确认启动后传输音频，仅接收文字回复。模型只接收必要的结构化结果。工具调用默认直接执行，沿用业务权限、预览前置条件和版本校验。用本地模拟检验调用关联、重放、打断和真实画布回读。另测真实服务对工具目录大小、复杂参数的兼容性，分别记录语音结束到首个工具事件、工具执行与画布可见的耗时。

## 当前边界

本地模拟只提供示例输入。真实语音共享注册表，工具返回值受隐私限制。读项目最多返回 100 个节点的结构信息，其他未定义安全结果格式的工具只回传状态。工具会话在五分钟没有调用后过期，长时间停顿后请重新开启。会话关闭后不能假设跨会话自动去重。

## 语音助手设置

在本机开发版打开「设置 → 模型接入 → 语音助手」。可隐藏画布入口、选择 Fish 或本地模拟，并设置语言或模拟指令。更改保存在当前浏览器，切换配置会结束当前语音会话。Fish 凭据仍来自前端服务的启动环境，设置页只显示是否检测到。模拟模式不会连接 Fish，但触发的操作会修改项目。

## A100 自部署

在「设置 → 模型接入 → 语音助手」选择 Fish Realtime1-Mini · A100。演示地址 http://127.0.0.1:18001 在没有已保存选择时默认使用它。检查连接仅读取模型列表。用户启动会话后，客户端按停顿切分 16 kHz 单声道 WAV，通过本机 18080 端口发送 Chat Completions 请求。模型为 fishaudio/realtime1-mini-thinker。仅返回文字和工具调用，不自动回退到云端。打断会丢弃迟到结果，已提交的推理可能继续运行。

运行 `scripts/fish_thinker_relay.py` 前设置 SSH 别名 `OPENDIRECTOR_THINKER_SSH_HOST` 和容器名 `OPENDIRECTOR_THINKER_CONTAINER`。容器内模型端口为 18080。其他本机进程也能访问回环端口。模型接收工具参数概要，网关执行完整校验。

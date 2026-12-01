# Agent image latency / Agent 图片生成耗时

The benchmark sends one fixed text-to-image request through the browser's Default Agent on a fresh empty project. It asks for one 2048×2048 PNG of a red ceramic mug on a pale blue table in soft window light. The runner contains the exact prompt. Keep it fixed across variants.

基准从浏览器的 Default Agent 向全新空工程发送固定文生图请求，生成一张柔和窗光下、摆在浅蓝色桌面上的红色陶瓷杯，规格为 2048×2048 PNG。完整提示词见运行脚本，所有候选使用同一提示词。

| Metric / 指标 | Browser boundary / 浏览器计时边界 |
| --- | --- |
| First canvas change / 画布首次变化 | Send button click to the first animation frame with the image node created for this request visible in the viewport. / 从点击发送到本次请求创建的图片节点在视口可见的首个动画帧。 |
| Image completion / 图片生成完成 | The same click to the first animation frame with the decoded result visible in that node. / 从同一次点击到节点内解码后的生成结果可见的首个动画帧。 |

Check first canvas change against the 3-second target in [Interaction budgets](ui-performance.md#interaction-budgets). Report image completion separately.

画布首次变化按[交互预算](ui-performance.md#interaction-budgets)中的 3 秒要求判断是否达标，成图耗时单独报告。

After the measurement, the runner verifies that the same turn created one successful job, the project adopted its output, and the displayed image matches the persisted asset bytes. It reports timeouts and invalid results as failures. Each completed sample includes the job's effective generation parameters for comparison.

计时结束后，脚本核对同一轮对话只发起一个成功任务、工程已采纳其结果，并验证画布图片与持久化素材字节一致。超时与结果校验失败均计为失败。成功样本包含实际生效的生成参数。

## Run / 运行

Build each compared revision with `npm run build`, and use the same browser, agent model, image model, provider configuration and timeout. Run the model server from its source checkout with an unused, private data directory. The source workspace supplies the two named model connections. Live runs consume model quota.

用 `npm run build` 构建各对照版本。固定浏览器、Agent 模型、图片模型、供应商配置和超时。从对应源码目录启动服务，使用全新的独立数据目录。原工作区提供两条指定模型连接。真实模型运行消耗额度。

```sh
OPENDIRECTOR_ROOT="$(mktemp -d)" \
  PYTHONPATH="$PWD/packages/core/src:$PWD/apps/api/src" \
  python -m scripts.agent_image_benchmark_server \
  --model-root /path/to/configured/workspace \
  --agent-model MiniMax-M3.1-Flash --image-model MiniMax-H3-Image-Highspeed \
  --port 18261
```

```sh
OPENDIRECTOR_API_URL=http://127.0.0.1:18261 npm run preview -- --port 15261 --strictPort
```

```sh
CREATION_API_URL=http://127.0.0.1:18261 CREATION_WEB_URL=http://127.0.0.1:15261 \
  AGENT_IMAGE_VARIANT=baseline AGENT_IMAGE_RUNS=5 AGENT_IMAGE_WARMUPS=1 \
  AGENT_IMAGE_TIMEOUT_MS=240000 node tests/browser/agent_image_latency.mjs
```

Use the browser dependencies from the [validation guide](validation.md). Save the JSON Lines output along with the Git revision and the candidate diff. When both arms are ready, alternate samples between them with `AGENT_IMAGE_RUNS=1 AGENT_IMAGE_WARMUPS=0` after the initial warmups. Compare success count, effective inputs, median and range for both timings. Keep raw failures in the report.

浏览器依赖见[验证指南](validation.md)。保存 JSON Lines 输出、Git 版本和候选 diff。双方预热后，使用 `AGENT_IMAGE_RUNS=1 AGENT_IMAGE_WARMUPS=0` 交替采样。比较成功数、实际输入及两项耗时的中位数和范围，并保留原始失败样本。

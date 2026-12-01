# RFC: Benchmark TTFA and TTC and Reduce Agent Tool Overhead

Draft for discussion

## Problem

In a face-replacement run, the execution record showed 1,224 calls, 1,209 completed and 15 failed. The Agent reported publishing an editable timeline and a finished video. Users have to open the trace to tell whether the Agent changed the project, is still waiting for generation, or hit an error that needs attention.

![The execution record in AI chat after a face-replacement task.](feature-assets/agent-perf/execution-record.png)

Six Bash calls waiting on 15 generation jobs produced 968 `job wait` requests (91.9% of CLI traffic). These included 954 status queries and 14 project snapshot reads. Of the status queries, 939 returned `queued` or `running`. All 939 counted as completed calls while their jobs were still in progress. [Polling loop](packages/core/src/opendirector/cli.py#L679)

Some errors led to avoidable retries. Five of 20 `generation submit` attempts failed. The gateway rejected two of those attempts because the Agent changed the input and reused the original call ID. The panel keeps the latest status per ID, so it showed 14 failed CLI records and one failed DeepSeek record. The CLI trace had 16 failed attempts out of 1,053. The 1,224 panel records came from 173 DeepSeek tool IDs and 1,051 CLI call IDs. Of the 15 generation jobs, 14 succeeded and one failed after the provider returned HTTP 500 during a status check. [Local trace](http://127.0.0.1:18000/?traceProject=4e200d00-f9e6-4b45-9f2f-50bf39cdb67c&turn=3f68aec5-8fc4-481b-914a-69e5de2f1078&runtime=deepseek) · [Panel summary](src/canvas/AssistantReply.tsx#L151) · [Tool updates](src/canvas/useAssistantChat.ts#L563) · [Call ID validation](packages/core/src/opendirector/agent/gateway.py#L48)

After sending an image prompt, users wait for an editable node to appear. The node can be visible while the image is still generating. The single-image benchmark times both waits from Send so we can see where users spend their time.

## Latency metrics

Both timers start when the user submits the prompt in AI chat. The browser benchmark uses the same Send click and monotonic clock for both. It requests one 2048 × 2048 PNG in an empty project. A fresh baseline with real models is pending. [Benchmark guide](docs/development/agent-image-benchmark.md)

| Metric | End event | Single-image benchmark |
| --- | --- | --- |
| TTFA (Time to First Action) | The first frame that shows a canvas change in the viewport from this turn's committed project state. | The new editable image node appears in the viewport. |
| TTC (Time to Completion) | The first frame that shows the requested result ready for use on the canvas. | The decoded image appears in the node. Verify that this turn's successful job produced the image and the preview matches the persisted asset adopted by the project. |

Use the same benchmark definition for baseline and candidate runs. Pin the following inputs for each case.

- The exact user prompt, any reference assets, and the starting project state.
- The Agent harness, including the resolved runtime and version and its tool and skill settings.
- The Agent model and image model, including their providers, model IDs, versions where available, and effective settings. Record settings such as the Agent's reasoning level and the image's generation size and output format.

Report P50 and P90 for both metrics and include sample counts, failures, and timeouts. Keep the TTFA sample if the node appears and generation later fails. The TTFA budget for an explicit single-image request is 3 seconds. Report the share of runs within 3 seconds and the share over 8 seconds. Set the TTC target after collecting the baseline. [Interaction budgets](docs/development/ui-performance.md#interaction-budgets) · [Browser benchmark](tests/browser/agent_image_latency.mjs)

## Tool calls and failures

- Count runtime tool calls, CLI attempts, and internal polling separately for each turn. Link requests to the parent tool call where the trace records that relationship. Use project receipts and subsequent actions to mark calls that advanced the task, necessary reads or waits, avoidable repeats, and calls with unclear purpose. Review a sample before automating the labels. For repeated reads, check the revision and whether the Agent used the result.
- Report failures as a share of attempts in each layer. Include error codes, retry outcomes, and generation job status. Start with reproducible parameter, contract, revision, and call ID errors.

## Parallel work items

T1 and T2 can start with the DeepSeek video trace. T3 and T4 can profile the existing single-image case while T5 defines the shared benchmark for final comparisons.

| Task | Work | Acceptance |
| --- | --- | --- |
| T1. Explain and reduce avoidable calls | Reconcile the execution record with the trace. Label sample calls and propose ways to reduce redundant reads or polling and improve the breakdown shown in the panel. | Reproduce the panel count of 1,224. For candidate changes, check actual request counts, how quickly status updates appear, and which changes the project records. |
| T2. Reduce tool failures | Reproduce the parameter, revision, and call ID errors. Propose changes to tool contracts, error messages, or retry behavior. Look up the original operation if its submission outcome is unknown. | Rank preventable errors by code. Compare failure and recovery rates on the same cases and verify that recovery preserves receipts and avoids duplicate writes. |
| T3. Reduce TTFA | Measure draft save, turn admission, runtime startup, node commit, project sync, and the first visible frame. | Propose a change based on the measured delay and compare TTFA. Match the visible node to its project commit and verify that selection, viewport, and unsaved input are preserved. |
| T4. Reduce TTC | Measure from job submission through provider execution, asset registration, adoption, and preview decoding. Use those timings to locate the critical path from Send to completion. | Propose a change and compare TTC, success rate, and duplicate submissions. Check that the displayed image matches the adopted asset and meets the requested dimensions and format. |
| T5. Define the reference benchmark | Turn the existing single-image case into a versioned benchmark. Fix the prompt, Agent harness, and model settings. Document the runner command, browser version, warmup and sample counts, concurrency, timeout, and output checks. | A second contributor can reproduce the setup and run it to collect TTFA and TTC from the same Send click. Publish a real-model baseline with the effective configuration, raw per-run results, and failures. |

Measure cold and warm runs separately. Correlate stages by turn, call, and job IDs and the project event cursor. Rerun both metrics on the shared benchmark after combining changes. The shared business services continue to enforce authorization, revisions, locks, and adoption rules. Check execution-record changes in English and Chinese.

## Decisions for discussion

1. What should the execution record show by default, and which labels can we support with trace evidence?
2. Which percentile and sample size should we use for the TTFA budget? Do cold starts or large projects need separate budgets? What progress should users see after 8 seconds?
3. Which proposals should we pursue based on the baselines? What TTC target is realistic once we know the provider time and the time OpenDirector can reduce?
4. Which Agent harness and models should the first benchmark pin? When should we add other runtimes or requests that use reference images?

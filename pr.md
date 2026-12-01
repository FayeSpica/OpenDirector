## Summary

Replace the split browser workflow runner (`src/canvas/groupWorkflow.ts`) and FastH3-only `SegmentRunExecutor` with one backend-driven **Pipeline（流水线）** DAG execution engine shared by the UI, HTTP API, CLI, and Agent.

Previously, ordinary group runs ran in browser memory with 200 ms React state polling (`awaitDisplayed`), stopped on refresh or project switch, had no cancel or cache reuse, silently skipped cycles, and were unavailable to the Agent. Meanwhile, `SegmentRunExecutor` hardcoded `fasth3-omni`, ran steps serially, and stored seven private `run*` fields on `GroupCanvasItem`.

- Add typed `PipelineScope` (`group`, `selection`, `from_node`), `CompiledPipelineGraph`, explicit execution and step state machines, and pure `compile_pipeline` in `packages/core/src/opendirector/domain/creation/pipeline.py`. Compilation rejects cycles and locked runnable steps before job submission and defaults to `reuse` caching so unchanged upstream nodes skip redundant generation.
- Add concurrent `PipelineExecutor` in `packages/core/src/opendirector/application/creation_pipeline.py`. Independent branches run concurrently via `asyncio.Semaphore`, failures skip only dependent downstream steps, `assembly` runs as a terminal step when configured on a group, and `pause`, `resume`, `cancel`, `retry`, and `adopt` persist atomically with deterministic `uuid5` command IDs for idempotent replay and restart recovery.
- Register `pipeline.start`, `pipeline.pause`, `pipeline.resume`, `pipeline.cancel`, `pipeline.retry`, and `pipeline.adopt` commands alongside `pipeline.plan`, `pipeline.execution.get`, and `pipeline.executions.list` queries across HTTP (`apps/api/src/opendirector_api/creation.py`), Agent tools (`packages/core/src/opendirector/agent/tools.py`), and CLI (`packages/core/src/opendirector/cli.py`).
- Generalize `pending_guide` in `packages/core/src/opendirector/application/creation_canvas.py` to `pending_generation` so ungenerated upstream generation nodes can connect before first execution.
- Switch `src/canvas/workspace/useWorkspaceGeneration.ts` to `pipeline.*` commands, add node-header status pills (`src/canvas/NodeFrame.tsx`), a collapsible `PipelineDrawer` (`src/canvas/PipelineDrawer.tsx`), and streamlined group toolbar controls in `zh-CN` and `en-US`.
- Delete `SegmentRunExecutor`, `segment_run.py`, `creation_segment_run*.py`, `src/canvas/groupWorkflow.ts`, three legacy Run dialogs in `WorkspaceView.tsx`, and the seven `run*` fields on `GroupCanvasItem`. Rename `autoLayout: "run"` to `autoLayout: "pipeline"` and `canvas.layoutRuns` to `canvas.layoutPipelines`. Old `runPlan` and `draftRunPlan` formats are rejected without a migration layer.

## Linked issue

- [x] No linked issue applies yet.

## Labels

- [x] Applied `type:feat`, `area:canvas`, `area:agent`, and `area:i18n`.

## Test plan

- Backend Pipeline and creation regression suite.
  - `.venv/bin/python -m pytest tests/test_pipeline.py tests/test_creation_contracts.py tests/test_creation_api.py tests/test_creation_canvas_service.py tests/test_creation_generation_service.py tests/test_workflow_assembly.py tests/test_workflow_guide_policy.py -q`
- Architecture boundaries and generated contracts.
  - `.venv/bin/lint-imports`
  - `.venv/bin/python scripts/generate_contracts.py --check`
- Frontend build and bilingual check.
  - `npm run build`
  - `npm run check:i18n`
- Live browser two-branch merge pipeline.
  - Run `.venv/bin/opendirector serve --port 18000`, open `http://127.0.0.1:18000`, create a group with two parallel text nodes (`A · 春天`, `B · 秋天`) connected to a downstream merge node (`C · 汇总`), and click **运行流水线**.
- Left to CI.
  - Full `npm test` (including `tests/browserHost.test.ts`), browser E2E lanes, and `en-US` UI visual check.

## Test result

- Backend Pipeline and creation regression suite.
  - 181 passed in **34.14 s** (`test_pipeline.py` covers pre-flight cycle rejection, concurrent branch synchronization barrier, default `reuse` cache hits, `force_all` reruns, partial failure downstream skipping and retry reuse, pause/resume, cancel, and idempotent replay conflicts).
- Architecture boundaries and generated contracts.
  - `lint-imports` passed (4 kept, 0 broken across 155 files and 705 dependencies).
  - `generate_contracts.py --check` passed.
- Frontend build and bilingual check.
  - `npm run build` (`tsc --noEmit && vite build`) passed in **4.48 s**.
  - `npm run check:i18n` passed with 3463 keys, 0 problems, and baseline 169 Chinese source lines unchanged.
- Live browser two-branch merge pipeline.
  - All three nodes completed with `已完成` badges, `C · 汇总` merged both upstream outputs (`春天和秋天。`), the completion toast reported 3 generated nodes, and `PipelineDrawer` listed all three steps as completed.
- Left to CI.
  - `tests/browserHost.test.ts` hit sandbox `spawnSync ps EPERM` locally and is left to CI. Live `en-US` browser inspection and real-provider video `assembly` runs have not been executed yet.

## Evidence that it works

- [x] Media attached.

Live execution of the 3-node two-branch merge group (`A · 春天` and `B · 秋天` connected to `C · 汇总`) on `http://127.0.0.1:18000` in `zh-CN`, showing node status pills, completion toast, group toolbar actions, and `PipelineDrawer`.

![Two-branch merge Pipeline execution showing completed node badges and PipelineDrawer](feature-assets/pipeline/pipeline-two-branch-merge.png)

## Provider verification

- [x] Real-provider calls are described honestly.
  - Automated backend tests use local provider stubs.
  - Live browser verification ran the 3-node text pipeline against a configured text model on `http://127.0.0.1:18000` and produced real generated text outputs.
  - Live image, audio, and video generation plus real-provider timeline `assembly` execution remain unverified.

## Bilingual UI

- [x] Both `zh-CN` and `en-US` locales are updated (`canvas.pipeline.*`, `canvas.workspace.pipeline.*`) and pass `npm run check:i18n`. Live browser screenshot above covers `zh-CN`; `en-US` visual walkthrough is pending.

"""Tests for Pipeline DAG compilation, caching, concurrent execution, and control lifecycle."""

import asyncio
from uuid import UUID, uuid4

import pytest

from opendirector.application.creation.creation_generation import CreationGeneration
from opendirector.application.creation.creation_pipeline import PipelineExecutor
from opendirector.domain.creation.commands import parse_command
from opendirector.domain.creation.pipeline import (
    FromNodePipelineScope,
    GroupPipelineScope,
    SelectionPipelineScope,
    compile_pipeline,
)
from opendirector.domain.projects import ProjectError
from opendirector.infrastructure.model_configs import ModelConfigs
from test_creation_canvas_service import media, project, send, ver


pytestmark = [pytest.mark.cpu, pytest.mark.ready]


@pytest.fixture
def anyio_backend():
    return 'asyncio'


class StubProvider:
    def __init__(self, *, barrier_prompts=None, fail_prompts=None, gate=None):
        self.calls = []
        self.barrier_prompts = set(barrier_prompts or ())
        self.arrived = set()
        self.barrier_ready = asyncio.Event()
        self.fail_prompts = set(fail_prompts or ())
        self.gate = gate

    def validate(self, kind, config):
        pass

    async def generate(self, config, task, submitted):
        prompt = task.inputSnapshot.spec.prompt if hasattr(task, 'inputSnapshot') else task['prompt']
        self.calls.append(prompt)
        if prompt in self.barrier_prompts:
            self.arrived.add(prompt)
            if self.barrier_prompts <= self.arrived:
                self.barrier_ready.set()
            await asyncio.wait_for(self.barrier_ready.wait(), timeout=5)
        if self.gate is not None:
            await self.gate.wait()
        if prompt in self.fail_prompts:
            raise RuntimeError(f'forced failure for {prompt}')
        return 'md', f'output:{prompt}:{len(self.calls)}'.encode()


def _make_runtime(project_fixture, provider):
    store, _, _ = project_fixture
    configs = ModelConfigs(store.local.repository)
    config = configs.save(
        'agent', 'http://127.0.0.1:12345/v1', 'test-agent', '',
        connection_type='self_hosted', protocol='openai', auth_mode='none',
    )
    generation = CreationGeneration(store, configs, provider)
    pipelines = PipelineExecutor(store, generation, configs)
    generation.pipelines = pipelines
    return generation, pipelines, config


def _make_text_node(project_fixture, config, prompt, *, parent_id=None, title=None):
    store, pid, session = project_fixture
    item, spec = media(project_fixture, 'text', title=title or prompt, purpose='generation')
    if parent_id is not None:
        assert send(store, pid, 'canvas.update', session=session, versions=[ver('canvas_item', item)],
                    itemId=item.id, parentId=parent_id).status == 'applied'
    updated_spec = spec.model_copy(update={'prompt': prompt, 'modelConfigId': UUID(config['id'])})
    assert send(store, pid, 'generationSpec.update', session=session, versions=[ver('generation_spec', spec)],
                spec=updated_spec).status == 'applied'
    snapshot = store.snapshot(pid)
    return (
        next(c for c in snapshot.canvasItems if c.id == item.id),
        next(s for s in snapshot.generationSpecs if s.id == spec.id),
    )


def _link(project_fixture, source_item, target_item, target_spec, order=0):
    store, pid, session = project_fixture
    snapshot = store.snapshot(pid)
    fresh_spec = next(s for s in snapshot.generationSpecs if s.id == target_spec.id)
    fresh_source = next(c for c in snapshot.canvasItems if c.id == source_item.id)
    fresh_target = next(c for c in snapshot.canvasItems if c.id == target_item.id)
    ref = {
        'id': str(uuid4()),
        'projectId': str(pid),
        'targetSpecId': str(fresh_spec.id),
        'role': 'reference',
        'order': order,
        'binding': 'follow_current',
        'source': {'objectType': 'canvas_item', 'id': str(fresh_source.id)},
    }
    receipt = send(
        store, pid, 'reference.add', session=session,
        versions=[ver('generation_spec', fresh_spec), ver('canvas_item', fresh_target)],
        reference=ref,
    )
    assert receipt.status == 'applied', receipt


async def _wait_pipeline(pipelines, project_id, execution_id, *, targets=('succeeded', 'failed', 'paused', 'cancelled')):
    for _ in range(200):
        status = await pipelines.status(project_id, execution_id)
        if status['status'] in targets:
            return status
        await asyncio.sleep(0.02)
    raise AssertionError(f'Pipeline {execution_id} did not reach {targets}: {status}')


@pytest.mark.anyio
async def test_pipeline_compile_cycle_rejected_before_execution(project):
    store, pid, session = project
    provider = StubProvider()
    generation, pipelines, config = _make_runtime(project, provider)
    group_id = uuid4()
    assert send(store, pid, 'canvas.show', session=session, item={
        'id': str(group_id), 'projectId': str(pid), 'kind': 'group', 'title': 'Cyclic',
    }).status == 'applied'
    node_a, spec_a = _make_text_node(project, config, 'step-a', parent_id=group_id)
    node_b, spec_b = _make_text_node(project, config, 'step-b', parent_id=group_id)
    _link(project, node_a, node_b, spec_b)
    _link(project, node_b, node_a, spec_a)

    plan = await pipelines.plan(pid, GroupPipelineScope(kind='group', groupId=group_id))
    assert plan['issues']
    assert plan['issues'][0]['code'] == 'pipeline_cycle'

    start_cmd = parse_command({
        'type': 'pipeline.start',
        'projectId': str(pid),
        'commandId': str(uuid4()),
        'payload': {'scope': {'kind': 'group', 'groupId': str(group_id)}},
    })
    with pytest.raises(ProjectError) as exc:
        await generation.execute(start_cmd, session=session)
    assert exc.value.code == 'pipeline_cycle'
    assert store.snapshot(pid).jobs == ()


@pytest.mark.anyio
async def test_pipeline_concurrent_branches_and_default_cache_reuse(project):
    store, pid, session = project
    provider = StubProvider(barrier_prompts={'branch-left', 'branch-right'})
    generation, pipelines, config = _make_runtime(project, provider)
    await generation.start()
    await pipelines.start()
    try:
        group_id = uuid4()
        assert send(store, pid, 'canvas.show', session=session, item={
            'id': str(group_id), 'projectId': str(pid), 'kind': 'group', 'title': 'Diamond',
        }).status == 'applied'
        left, _ = _make_text_node(project, config, 'branch-left', parent_id=group_id)
        right, _ = _make_text_node(project, config, 'branch-right', parent_id=group_id)
        merge, spec_merge = _make_text_node(project, config, 'merge-v1', parent_id=group_id)
        _link(project, left, merge, spec_merge, order=0)
        _link(project, right, merge, spec_merge, order=1)

        cmd1 = parse_command({
            'type': 'pipeline.start',
            'projectId': str(pid),
            'commandId': str(uuid4()),
            'payload': {'scope': {'kind': 'group', 'groupId': str(group_id)}},
        })
        receipt1 = await generation.execute(cmd1, session=session)
        assert receipt1.pipelineExecutionId == cmd1.commandId
        done1 = await _wait_pipeline(pipelines, pid, cmd1.commandId)
        assert done1['status'] == 'succeeded'
        # Both branches hit the concurrency barrier simultaneously.
        assert provider.barrier_ready.is_set()
        assert provider.calls.count('branch-left') == 1
        assert provider.calls.count('branch-right') == 1
        assert provider.calls.count('merge-v1') == 1

        # Edit only the merge node prompt; left and right are untouched.
        fresh_merge_spec = next(s for s in store.snapshot(pid).generationSpecs if s.id == spec_merge.id)
        assert send(store, pid, 'generationSpec.update', session=session,
                    versions=[ver('generation_spec', fresh_merge_spec)],
                    spec=fresh_merge_spec.model_copy(update={'prompt': 'merge-v2'})).status == 'applied'

        plan2 = await pipelines.plan(pid, GroupPipelineScope(kind='group', groupId=group_id))
        assert plan2['plannedNewJobs'] == 1
        cached_ids = {step['itemId'] for step in plan2['steps'] if step['cached']}
        assert cached_ids == {str(left.id), str(right.id)}

        cmd2 = parse_command({
            'type': 'pipeline.start',
            'projectId': str(pid),
            'commandId': str(uuid4()),
            'payload': {'scope': {'kind': 'group', 'groupId': str(group_id)}, 'cachePolicy': 'reuse'},
        })
        await generation.execute(cmd2, session=session)
        done2 = await _wait_pipeline(pipelines, pid, cmd2.commandId)
        assert done2['status'] == 'succeeded'
        statuses2 = {step['itemId']: step['status'] for step in done2['steps']}
        assert statuses2[str(left.id)] == 'cached'
        assert statuses2[str(right.id)] == 'cached'
        assert statuses2[str(merge.id)] == 'succeeded'
        # Left and right were NOT re-run.
        assert provider.calls.count('branch-left') == 1
        assert provider.calls.count('branch-right') == 1
        assert provider.calls.count('merge-v2') == 1

        # Force all re-runs everything.
        provider.arrived.clear()
        provider.barrier_ready.clear()
        cmd3 = parse_command({
            'type': 'pipeline.start',
            'projectId': str(pid),
            'commandId': str(uuid4()),
            'payload': {'scope': {'kind': 'group', 'groupId': str(group_id)}, 'cachePolicy': 'force_all'},
        })
        await generation.execute(cmd3, session=session)
        done3 = await _wait_pipeline(pipelines, pid, cmd3.commandId)
        assert done3['status'] == 'succeeded'
        assert provider.calls.count('branch-left') == 2
        assert provider.calls.count('branch-right') == 2
        assert provider.calls.count('merge-v2') == 2
    finally:
        await pipelines.close()
        await generation.close()


@pytest.mark.anyio
async def test_pipeline_partial_failure_skips_downstream_and_retry_reuses_succeeded(project):
    store, pid, session = project
    provider = StubProvider(fail_prompts={'step-a'})
    generation, pipelines, config = _make_runtime(project, provider)
    await generation.start()
    await pipelines.start()
    try:
        node_a, _ = _make_text_node(project, config, 'step-a')
        node_b, spec_b = _make_text_node(project, config, 'step-b')
        node_c, _ = _make_text_node(project, config, 'step-c')
        _link(project, node_a, node_b, spec_b)

        scope = {'kind': 'selection', 'itemIds': [str(node_a.id), str(node_b.id), str(node_c.id)]}
        start_cmd = parse_command({
            'type': 'pipeline.start',
            'projectId': str(pid),
            'commandId': str(uuid4()),
            'payload': {'scope': scope},
        })
        await generation.execute(start_cmd, session=session)
        failed = await _wait_pipeline(pipelines, pid, start_cmd.commandId)
        assert failed['status'] == 'failed'
        statuses = {step['itemId']: step['status'] for step in failed['steps']}
        assert statuses == {str(node_a.id): 'failed', str(node_b.id): 'skipped', str(node_c.id): 'succeeded'}

        # Clear failure and retry: step-c must be reused, only step-a and step-b execute.
        provider.fail_prompts.clear()
        retry_cmd = parse_command({
            'type': 'pipeline.retry',
            'projectId': str(pid),
            'commandId': str(uuid4()),
            'payload': {'executionId': str(start_cmd.commandId)},
        })
        await generation.execute(retry_cmd, session=session)
        recovered = await _wait_pipeline(pipelines, pid, start_cmd.commandId)
        assert recovered['status'] == 'succeeded'
        assert provider.calls.count('step-c') == 1
        assert provider.calls.count('step-a') == 2
        assert provider.calls.count('step-b') == 1
    finally:
        await pipelines.close()
        await generation.close()


@pytest.mark.anyio
async def test_pipeline_pause_resume_and_idempotent_replay(project):
    store, pid, session = project
    gate = asyncio.Event()
    provider = StubProvider(gate=gate)
    generation, pipelines, config = _make_runtime(project, provider)
    await generation.start()
    await pipelines.start()
    try:
        node_a, _ = _make_text_node(project, config, 'first-step')
        node_b, spec_b = _make_text_node(project, config, 'second-step')
        _link(project, node_a, node_b, spec_b)

        scope = {'kind': 'from_node', 'itemId': str(node_a.id)}
        cmd_id = uuid4()
        start_cmd = parse_command({
            'type': 'pipeline.start',
            'projectId': str(pid),
            'commandId': str(cmd_id),
            'payload': {'scope': scope},
        })
        receipt1 = await generation.execute(start_cmd, session=session)
        # Idempotent replay with same commandId and payload returns same execution.
        receipt2 = await generation.execute(start_cmd, session=session)
        assert receipt1.pipelineExecutionId == receipt2.pipelineExecutionId

        # Conflicting payload with same commandId is rejected.
        conflict_cmd = parse_command({
            'type': 'pipeline.start',
            'projectId': str(pid),
            'commandId': str(cmd_id),
            'payload': {'scope': scope, 'cachePolicy': 'force_all'},
        })
        with pytest.raises(ProjectError) as exc:
            await generation.execute(conflict_cmd, session=session)
        assert exc.value.code == 'command_conflict'

        # Request pause while step A is in-flight; release gate so step A finishes and pipeline pauses before B.
        pause_cmd = parse_command({
            'type': 'pipeline.pause',
            'projectId': str(pid),
            'commandId': str(uuid4()),
            'payload': {'executionId': str(cmd_id)},
        })
        await generation.execute(pause_cmd, session=session)
        gate.set()
        paused = await _wait_pipeline(pipelines, pid, cmd_id, targets=('paused',))
        assert paused['status'] == 'paused'
        assert provider.calls == ['first-step']

        resume_cmd = parse_command({
            'type': 'pipeline.resume',
            'projectId': str(pid),
            'commandId': str(uuid4()),
            'payload': {'executionId': str(cmd_id)},
        })
        await generation.execute(resume_cmd, session=session)
        done = await _wait_pipeline(pipelines, pid, cmd_id, targets=('succeeded',))
        assert done['status'] == 'succeeded'
        assert provider.calls == ['first-step', 'second-step']
    finally:
        await pipelines.close()
        await generation.close()


@pytest.mark.anyio
async def test_pipeline_cancel_marks_pending_steps_cancelled(project):
    store, pid, session = project
    gate = asyncio.Event()
    provider = StubProvider(gate=gate)
    generation, pipelines, config = _make_runtime(project, provider)
    await generation.start()
    await pipelines.start()
    try:
        node_a, _ = _make_text_node(project, config, 'cancel-a')
        node_b, spec_b = _make_text_node(project, config, 'cancel-b')
        _link(project, node_a, node_b, spec_b)

        cmd_id = uuid4()
        start_cmd = parse_command({
            'type': 'pipeline.start',
            'projectId': str(pid),
            'commandId': str(cmd_id),
            'payload': {'scope': {'kind': 'from_node', 'itemId': str(node_a.id)}},
        })
        await generation.execute(start_cmd, session=session)
        cancel_cmd = parse_command({
            'type': 'pipeline.cancel',
            'projectId': str(pid),
            'commandId': str(uuid4()),
            'payload': {'executionId': str(cmd_id)},
        })
        await generation.execute(cancel_cmd, session=session)
        gate.set()
        cancelled = await _wait_pipeline(pipelines, pid, cmd_id, targets=('cancelled',))
        assert cancelled['status'] == 'cancelled'
        statuses = {step['itemId']: step['status'] for step in cancelled['steps']}
        assert statuses[str(node_b.id)] == 'cancelled'
        assert 'cancel-b' not in provider.calls
    finally:
        await pipelines.close()
        await generation.close()

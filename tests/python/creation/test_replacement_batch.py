"""Exercise a planned graph through the same commands used by the CLI."""
import asyncio
import json
import runpy
import subprocess
import sys
from uuid import UUID, uuid4

from PIL import Image
import pytest

from opendirector.application.media_tools.creation_tool_assets import CreationToolAssets
from opendirector.domain.creation.commands import parse_command
from opendirector.infrastructure.model_configs import ModelConfigs
from opendirector.installation import builtin_skills
from test_creation_canvas_service import project, send, ver
from test_pipeline import _make_runtime, StubProvider


def build_files(project, tmp_path):
    store, pid, session = project
    video, audio, portrait = (tmp_path / name for name in ('source.mp4', 'audio.m4a', 'portrait.png'))
    subprocess.run(['ffmpeg', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=320x192:r=24',
                    '-frames:v', '192', '-pix_fmt', 'yuv420p', str(video)], check=True)
    subprocess.run(['ffmpeg', '-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=523',
                    '-t', '8', str(audio)], check=True)
    Image.new('RGB', (256, 256), 'red').save(portrait)
    importer = CreationToolAssets(store)
    source, sound, picture = [importer.import_file(pid, uuid4(), path.name, path.read_bytes(), session)
                              for path in (video, audio, portrait)]
    sources = {}
    for key, start in [('A', 0), ('B', 85)]:
        path = tmp_path / f'{key}.mp4'
        subprocess.run(['ffmpeg', '-v', 'error', '-i', str(video), '-vf',
                        f'trim=start_frame={start}:end_frame={start+107},setpts=PTS-STARTPTS', str(path)], check=True)
        sources[key] = importer.import_file(pid, uuid4(), path.name, path.read_bytes(), session)['id']
    config = ModelConfigs(store.local.repository).save('video', 'http://127.0.0.1:8000/v1',
        'MiniMaxAI/MiniMax-H3', '', connection_type='self_hosted', protocol='vllm_omni', auth_mode='none',
        capability_auto_check=False)
    plan = dict(totalFrames=192, sourceOnly=[], delivery=dict(fps=24, width=320, height=192),
        segments=[dict(id='A', source=[0, 107], rawFrames=107, portraits=[1], shot='room',
                       guide=dict(segment='B', frames=[0, 21])),
                  dict(id='B', source=[85, 192], rawFrames=107, portraits=[1], shot='room')],
        timeline=[dict(source=[0, 96], owner='generated', segment='A', keep=[0, 96]),
                  dict(source=[96, 192], owner='generated', segment='B', keep=[11, 107])])
    inputs = dict(modelConfigId=config['id'], seed=0, sources=sources,
                  portraits=[picture['id']], soundtrack=sound['id'], master=source['id'], locale='en-US')
    build = runpy.run_path(str(builtin_skills() / 'character-replacement/scripts/build_canvas_batch.py'))['build']
    snapshot = store.snapshot(pid).model_dump(mode='json')
    prompts = dict(A='First turn', B='Second turn')
    paths = []
    for name, value in [('snapshot', snapshot), ('plan', plan), ('prompts', prompts), ('inputs', inputs)]:
        path = tmp_path / f'{name}.json'
        path.write_text(json.dumps(value), encoding='utf-8')
        paths.append(path)
    directory = tmp_path / 'commands'
    subprocess.run([sys.executable, builtin_skills() / 'character-replacement/scripts/build_canvas_batch.py',
                    *paths, '--directory', directory], check=True)
    files = {path.name: json.loads(path.read_text(encoding='utf-8')) for path in directory.iterdir()}
    assert store.snapshot(pid).model_dump(mode='json') == snapshot
    return files, build, snapshot, plan, prompts, inputs, source


@pytest.mark.cpu
@pytest.mark.requires_ffmpeg
def test_build_and_publish_guided_replacement(project, tmp_path):
    store, pid, session = project
    files, build, snapshot, plan, prompts, inputs, source = build_files(project, tmp_path)
    for name in ('batch.json', 'publish.json'):
        command = parse_command(json.loads(json.dumps(files[name])))
        receipt = store.execute(command, session=session)
        assert receipt.status == 'applied', receipt
        assert store.execute(command, session=session) == receipt
    saved = store.snapshot(pid)
    group = next(item for item in saved.canvasItems if item.kind == 'group')
    assert group.runPlan.execution_order() == tuple(UUID(files['identities.json']['items'][key]) for key in ('B', 'A'))
    assert len(saved.references) == 5 and not saved.jobs
    assert all(item.position.y >= 504 and item.position.y + item.height <= group.height
               for item in saved.canvasItems if item.parentId == group.id and item.id != group.runPlanItemId)
    start = parse_command(files['pipeline-start.json']).payload
    assert start.scope.groupId == group.id and start.cachePolicy == 'reuse'
    assert files['pipeline-plan.json'] == files['pipeline-start.json']['payload']
    _, pipelines, _ = _make_runtime(project, StubProvider())
    preview = asyncio.run(pipelines.plan(pid, start.scope))
    assert not preview['issues'], preview['issues']
    assert not store.snapshot(pid).jobs
    bad = dict(inputs, sources=dict(inputs["sources"], A=source['id']))
    with pytest.raises(ValueError, match='107 frames'):
        build(snapshot, plan, prompts, bad)
    plan['timeline'][1]['keep'] = [10, 106]
    with pytest.raises(ValueError, match='offsets'):
        build(snapshot, plan, prompts, inputs)


@pytest.mark.cpu
@pytest.mark.requires_ffmpeg
def test_publication_and_retries_keep_the_planned_guide(project, tmp_path):
    store, pid, session = project
    files = build_files(project, tmp_path)[0]
    assert store.execute(parse_command(files['batch.json']), session=session).status == 'applied'
    publication = parse_command(files['publish.json'])
    wrong = json.loads(json.dumps(files['publish.json']))
    wrong['commandId'] = str(uuid4())
    wrong['payload']['plan']['entries'][0]['step']['sourceFrames'] = [21, 0]
    rejected = store.execute(parse_command(wrong), session=session)
    assert rejected.status == 'rejected' and rejected.issues[0].code == 'reference_invalid'
    assert store.execute(publication, session=session).status == 'applied'
    saved = store.snapshot(pid)
    spec = next(s for s in saved.generationSpecs if s.parameters.h3Segment)
    guide = next(r for r in saved.references if r.id == spec.parameters.h3Segment.guideReferenceId)
    for frames in ([21, 0], None):
        change = spec.model_dump(mode='json')
        if frames:
            change['parameters']['h3Segment']['sourceFrames'] = frames
        else:
            del change['parameters']['h3Segment']
        assert send(store, pid, 'generationSpec.update', session=session,
                    versions=[ver('generation_spec', spec)], spec=change).status == 'rejected'
    assert send(store, pid, 'reference.remove', session=session, versions=[ver('reference', guide)],
                referenceId=guide.id).status == 'rejected'
    assert store.snapshot(pid).generationSpecs == saved.generationSpecs
    assert send(store, pid, 'generationSpec.update', session=session, versions=[ver('generation_spec', spec)],
                spec=spec.model_copy(update={'prompt': 'A revised line'})).status == 'applied'
    from opendirector.domain.creation.pipeline import compile_pipeline
    from opendirector.domain.creation.plan_guides import GUIDE_MISMATCH, submission_matches
    from opendirector.domain.creation.generation import ResolvedReference
    from opendirector_api.localization import localized_error_for_language

    scope = parse_command(files['pipeline-start.json']).payload.scope
    assert not compile_pipeline(store.snapshot(pid), scope).issues
    reversed_segment = spec.parameters.h3Segment.model_copy(update={'sourceFrames': (21, 0)})
    stale = spec.model_copy(update={'parameters': spec.parameters.model_copy(update={'h3Segment': reversed_segment})})
    snapshot = saved.model_copy(update={'generationSpecs': tuple(
        stale if s.id == spec.id else s for s in saved.generationSpecs)})
    issue, = compile_pipeline(snapshot, scope).issues
    assert issue.message == GUIDE_MISMATCH and issue.code == 'reference_invalid'
    assert 'frame order' in localized_error_for_language('en-US', chinese=issue.message, code=issue.code, status=409)
    assert localized_error_for_language('zh-CN', chinese=issue.message, code=issue.code, status=409) == GUIDE_MISMATCH
    source = next(a for a in saved.assets if a.kind == 'video')
    from opendirector.application.creation.creation_canvas import asset_ref
    donor = next(item for item in saved.canvasItems if item.id == guide.source.id)
    resolved = ResolvedReference(referenceId=guide.id, role='reference', asset=asset_ref(source),
                                 metadata=source.metadata, sourceVersion=ver('canvas_item', donor))
    assert submission_matches(saved, spec, (resolved,), issue.itemId)
    assert not submission_matches(saved, stale, (resolved,), None)
    assert not submission_matches(saved, spec, (resolved.model_copy(update={'sourceVersion': None}),), issue.itemId)

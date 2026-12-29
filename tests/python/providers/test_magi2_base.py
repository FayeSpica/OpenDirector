"""Offline contract tests for the open MAGI-2 Base vLLM-Omni adapter."""
import asyncio
import base64
import io
import json
from email.parser import BytesParser
from email.policy import default
from uuid import uuid4

import httpx
import pytest
from PIL import Image

from generation_helpers import new_project, prepared
from opendirector.application.creation.creation_generation import CreationGeneration
from opendirector.application.media_tools.creation_tool_assets import CreationToolAssets
from opendirector.domain.projects import ProjectError
from opendirector.infrastructure.model_configs import ModelConfigs
from opendirector.integrations.magi2_base import prepare
from opendirector.integrations.providers import GenerationProviders

pytestmark = pytest.mark.cpu


@pytest.mark.parametrize('count,mode', [(0, 'first_frame'), (1, 'reference'), (2, 'reference'), (1, 'first_frame')])
def test_accepted_multipart_and_recovery(tmp_path, count, mode):
    project = new_project(tmp_path)
    projects, owner, session = project
    configs = ModelConfigs(tmp_path)
    model = configs.save('video', 'http://localhost:19000/v1', '/models/sm2', '',
                         connection_type='self_hosted', video_adapter='magi2_base')
    assert model['inputRules']['videoModes'] == ['reference', 'first_frame']
    assets = CreationToolAssets(projects)
    ids, images = [], []
    for name in ['red', 'blue'][:count]:
        out = io.BytesIO()
        Image.new('RGB', (320, 320), name).save(out, 'PNG')
        images.append(out.getvalue())
        ids.append(assets.import_file(owner, uuid4(), name+'.png', images[-1], session)['id'])
    runner = CreationGeneration(projects, configs)
    task, _, config = prepared(runner, project, model, prompt='Scene', references=ids, roles=['first_frame'] if mode == 'first_frame' else [],
        parameters=dict(videoMode=mode, resolution='540P', aspectRatio='4:3', durationSeconds=4,
                        seed=0, magi2=dict(fps=12.5, steps=8)))
    posts = []

    def handle(request):
        if request.method == 'POST':
            posts.append(request)
            assert request.url.path == '/v1/videos'
            message = BytesParser(policy=default).parsebytes(
                b'Content-Type: '+request.headers['content-type'].encode()+b'\r\n\r\n'+request.content)
            fields = [(p.get_param('name', header='content-disposition'), p.get_payload(decode=True))
                      for p in message.iter_parts()]
            form = dict(fields)
            assert [v for k, v in fields if k == 'input_references'] == images
            assert 'input_reference' not in form
            assert [form[k] for k in ('prompt','seconds','size','seed','fps','num_inference_steps')] == [
                b'Scene', b'4', b'832x624', b'0', b'12.5', b'8']
            if not count:
                assert 'extra_params' not in form
            elif mode == 'reference':
                extra = json.loads(form['extra_params'])
                assert extra['first_frame'] is False
                assert extra['reference_groups'] == [{'image': i} for i in range(count)]
            else:
                assert json.loads(form['extra_params']) == {'first_frame': 0}
            return httpx.Response(200, json={'id': 'known'})
        if request.url.path.endswith('/content'):
            return httpx.Response(200, content=b'fixture')
        return httpx.Response(200, json={'status': 'completed'})

    async def submitted(remote):
        task['externalTaskId'] = remote

    async def run():
        provider = GenerationProviders(runner.store, httpx.MockTransport(handle), poll_interval=0)
        for _ in range(2):
            assert await provider.generate(config, task, submitted) == ('mp4', b'fixture')
        assert len(posts) == 1
    asyncio.run(run())


def plan(kinds, **options):
    result = dict(uploads=[dict(kind=k, assetId=str(i), name=str(i), mime=k, data=bytes([i]), durationMs=3000)
                           for i, k in enumerate(kinds)])
    prepare(dict(videoMode='reference', prompt='Scene', parameters=dict(
        fps=25, size='1280x720', duration=4, conditions=json.dumps(options))), result, [])
    return result


def test_mixed_conditions_and_edit():
    groups = [dict(video=0, audio='track'), dict(image=1), dict(video=1, audio=0), dict(audio=1)]
    assert plan(['image','video','audio','video','image','audio'], first_frame=0,
                reference_groups=groups)['magiExtra'] == dict(first_frame=0, reference_groups=groups)
    assert plan(['audio'])['magiExtra']['reference_groups'] == [dict(audio=0)]
    assert plan(['video'])['magiExtra']['reference_groups'] == [dict(video=0)]
    edit = plan(['video','audio','image'], source_video=0, source_audio=0,
                video_noise_mask={'noise': 1, 'alpha': [[0,1]]}, audio_noise_mask=[0]*176,
                edit_region=[0,0,64,64], edit_feather_px=4)
    assert [k for k, _ in edit['magiFiles']] == ['source_video','source_audio','input_references',
                                                 'video_noise_mask','audio_noise_mask']
    assert edit['magiExtra']['edit_region'] == [0,0,64,64]


@pytest.mark.parametrize('options', [
    dict(first_frame=True), dict(first_frame=1), dict(reference_groups=[]),
    dict(reference_groups=[dict(image=0),dict(image=0)]), dict(reference_groups=[dict(audio='track')]),
    dict(source_video=0), dict(video_noise_mask=0), dict(edit_region=[0,0,1,1]), dict(unknown=True)])
def test_invalid_groups_and_edits(options):
    with pytest.raises(ProjectError):
        plan(['image'], **options)


def test_edit_source_real_file_and_precheck(tmp_path):
    from test_tool_tasks import mp4
    project = new_project(tmp_path)
    projects, owner, session = project
    configs = ModelConfigs(tmp_path)
    model = configs.save('video', 'http://localhost:19000/v1', 'local', '',
                         connection_type='self_hosted', video_adapter='magi2_base')
    payload = mp4(seconds=3)
    asset = CreationToolAssets(projects).import_file(owner, uuid4(), 'edit.mp4', payload, session)
    runner = CreationGeneration(projects, configs)
    for index in [1, 0]:
        options = dict(source_video=index, video_noise_mask=[[0, 1], [0, 0]])
        args = dict(parameters=dict(videoMode='reference', magi2=dict(conditions=json.dumps(options))),
                    references=[asset['id']])
        if index:
            with pytest.raises(ProjectError):
                prepared(runner, project, model, **args)
            continue
        task, _, config = prepared(runner, project, model, **args)
        from opendirector.integrations.reference_inputs import generation_references
        result = generation_references(runner.store, task, config)
        source, mask = result['magiFiles']
        assert source[0] == 'source_video' and source[1][1] == payload
        assert mask[0] == 'video_noise_mask' and json.loads(mask[1][1]) == options['video_noise_mask']
        assert task['parameters']['size'] == '1280x720'
        assert task['parameters']['duration'] == 10


@pytest.mark.parametrize('opts', [
    dict(source_video=0, video_noise_mask=[[1], [0, 0]]),
    dict(source_video=0, video_noise_mask=True),
    dict(source_video=0, video_noise_mask=0, edit_region=[1000,0,320,100]),
    dict(source_video=0, audio_noise_mask=[0]*175),
    dict(source_video=0, video_noise_mask=0, first_frame=0),
])
def test_invalid_masks(opts):
    with pytest.raises(ProjectError):
        plan(['video', 'image'], **opts)


def test_per_kind_indices_and_paired_audio_limits():
    result = dict(uploads=[dict(kind=k, name=k, assetId=str(uuid4()), mime=k, data=b'x', durationMs=ms)
                           for k, ms in [('audio', 500), ('video', 2000), ('audio', 3000)]])
    with pytest.raises(ProjectError):
        prepare(dict(videoMode='reference', prompt='Scene'), result, [])
    groups = [{'video': 0, 'audio': 0}, {'audio': 1}]
    prepare(dict(videoMode='reference', prompt='Scene',
                 parameters=dict(conditions=json.dumps({'reference_groups': groups}))), result, [])
    assert result['magiExtra']['reference_groups'] == groups
    with pytest.raises(ProjectError):
        plan(['video'], source_video=0, video_noise_mask=[0, 1])


@pytest.mark.parametrize('kind', ['image', 'video', 'audio'])
def test_reference_limits(kind):
    with pytest.raises(ProjectError):
        plan([kind] * (51 if kind == 'image' else 11))


def test_large_reference_fields_and_edit_source():
    uploads = [dict(kind=k, assetId=str(i), name=str(i), mime=k, data=b'x', durationMs=6000)
               for i, k in enumerate(['image'] * 50 + ['video'] * 11 + ['audio'] * 10)]
    result = dict(uploads=uploads, images=list(map(str, range(50))),
                  videos=list(map(str, range(11))), audios=list(map(str, range(10))))
    task = dict(prompt='Scene', parameters=dict(fps=25, duration=30, size='1280x720',
                conditions=json.dumps(dict(source_video=0, video_noise_mask=0))))
    prepare(task, result, [])
    assert [key for key, _ in result['magiFiles']] == ['source_video', 'video_noise_mask']
    assert json.loads(result['magiFields']['video_reference']) == [{'video_url': str(i)} for i in range(1, 11)]
    assert len(result['magiExtra']['reference_groups']) == 70
    result['images'][0] = 'x' * 1024**2
    with pytest.raises(ProjectError) as exc:
        prepare(task, result, [])
    assert exc.value.code == 'magi2_reference_size'


@pytest.mark.parametrize('image_count', [8, 9])
def test_thirty_second_mixed_request(tmp_path, image_count):
    from test_creation_artifacts import wav
    from test_tool_tasks import mp4

    project = new_project(tmp_path)
    projects, owner, session = project
    configs = ModelConfigs(tmp_path)
    model = configs.save('video', 'http://localhost:19000/v1', 'local', '',
                         connection_type='self_hosted', video_adapter='magi2_base')
    files = {}
    for i in range(image_count):
        out = io.BytesIO()
        Image.new('RGB', (320, 320), (i, 0, 0)).save(out, 'PNG')
        files[f'{i}.png'] = out.getvalue()
    for i in range(2):
        files[f'{i}.mp4'] = mp4(30, size=f'{64 + 2*i}x36')
        files[f'{i}.wav'] = wav(30, rate=6000 + i)
    assets = CreationToolAssets(projects)
    ids = [assets.import_file(owner, uuid4(), name, data, session)['id'] for name, data in files.items()]
    runner = CreationGeneration(projects, configs)
    task, _, config = prepared(runner, project, model, references=ids, parameters=dict(
        videoMode='reference', resolution='720P', aspectRatio='16:9', durationSeconds=30,
        seed=42, magi2=dict(fps=25, steps=16)))
    groups = [{'image': i} for i in range(image_count)] + [
        {'video': 0}, {'audio': 0}, {'video': 1}, {'audio': 1}]

    def handle(request):
        if request.method == 'POST':
            message = BytesParser(policy=default).parsebytes(
                b'Content-Type: '+request.headers['content-type'].encode()+b'\r\n\r\n'+request.content)
            parts = [(p.get_param('name', header='content-disposition'), p.get_payload(decode=True))
                     for p in message.iter_parts()]
            form = dict(parts)
            assert [form[key] for key in ('seconds', 'size', 'fps')] == [b'30', b'1280x720', b'25']
            assert json.loads(form['extra_params']) == dict(first_frame=False, reference_groups=groups)
            if image_count == 8:
                assert [v for k, v in parts if k == 'input_references'] == list(files.values())
            else:
                assert 'input_references' not in form
                for kind, suffix in [('image', '.png'), ('video', '.mp4'), ('audio', '.wav')]:
                    items = json.loads(form[kind + '_reference'])
                    assert [base64.b64decode(item[kind + '_url'].split(',')[1]) for item in items] == [
                        data for name, data in files.items() if name.endswith(suffix)]
            return httpx.Response(200, json={'id': 'mixed'})
        if request.url.path.endswith('/content'):
            return httpx.Response(200, content=b'fixture')
        return httpx.Response(200, json={'status': 'completed'})

    async def submitted(remote):
        assert remote == 'mixed'

    provider = GenerationProviders(runner.store, httpx.MockTransport(handle), poll_interval=0)
    assert asyncio.run(provider.generate(config, task, submitted)) == ('mp4', b'fixture')


def test_mixed_upload_budget(tmp_path, monkeypatch):
    from opendirector.integrations import reference_inputs

    model = ModelConfigs(tmp_path).save('video', 'http://localhost:19000/v1', 'local', '',
        connection_type='self_hosted', video_adapter='magi2_base')
    mib = 1024**2
    assert model['inputRules']['requestBytes'] == 100 * mib
    encoded = []
    monkeypatch.setattr(reference_inputs, 'data_uri', lambda data, mime: encoded.append(len(data)) or 'unused')
    clip = bytes(45 * mib)
    inputs = {key: (clip, dict(id=key, fingerprint=key, name=key+'.mp4', type='video/mp4', durationMs=3000))
              for key in ('a', 'b')}
    task = dict(kind='video', projectId='p', prompt='Scene', videoMode='reference', referenceIds=['a', 'b', 'c'])
    for extra in (0, 1):
        encoded.clear()
        inputs['c'] = (bytes(10 * mib + extra), dict(id='c', fingerprint='c', name='sound.wav', type='audio/wav', durationMs=3000))
        if extra:
            task['referenceIds'].append('unread')
            with pytest.raises(ProjectError, match='100 MB') as error:
                reference_inputs.generation_references(None, task, model, overrides=inputs)
            assert error.value.status == 413
            assert encoded == [len(clip), len(clip)]
        else:
            assert len(reference_inputs.generation_references(None, task, model, overrides=inputs)['magiFiles']) == 3
            assert encoded == [len(clip), len(clip), 10 * mib]


def test_grouped_audio_edit_and_saved_remote_job(tmp_path):
    import subprocess
    from test_creation_artifacts import wav
    from test_tool_tasks import mp4

    project = new_project(tmp_path)
    projects, owner, session = project
    configs = ModelConfigs(tmp_path)
    model = configs.save('video', 'http://localhost:19000/v1', 'local', '',
                         connection_type='self_hosted', video_adapter='magi2_base')
    movie = tmp_path / 'track.mp4'
    subprocess.run(['ffmpeg', '-v', 'error', '-f', 'lavfi', '-i', 'color=s=64x48:r=25',
                    '-f', 'lavfi', '-i', 'anullsrc', '-t', '3', '-c:v', 'mpeg4', '-c:a', 'aac', str(movie)], check=True)
    files = {'track.mp4': movie.read_bytes(), 'silent.mp4': mp4(3), 'sound.wav': wav(3), 'source.mp4': mp4(4)}
    assets = CreationToolAssets(projects)
    ids = [assets.import_file(owner, uuid4(), name, data, session)['id'] for name, data in files.items()]
    runner = CreationGeneration(projects, configs)
    groups = [dict(video=0, audio='track'), dict(video=1, audio=0)]
    opts = dict(reference_groups=groups, source_video=2, video_noise_mask=0)
    parameters = dict(videoMode='reference', durationSeconds=4, magi2=dict(conditions=json.dumps(opts)))
    with pytest.raises(ProjectError, match='音轨'):
        prepared(runner, project, model, references=[ids[1], ids[0], *ids[2:]], parameters=parameters)
    task, _, config = prepared(runner, project, model, references=ids, parameters=parameters)
    calls = []

    def handle(request):
        calls.append(request.method)
        if request.method == 'POST':
            message = BytesParser(policy=default).parsebytes(
                b'Content-Type: '+request.headers['content-type'].encode()+b'\r\n\r\n'+request.content)
            parts = [(p.get_param('name', header='content-disposition'), p.get_payload(decode=True))
                     for p in message.iter_parts()]
            form = dict(parts)
            assert [v for k, v in parts if k == 'input_references'] == list(files.values())[:3]
            assert form['source_video'] == files['source.mp4']
            assert json.loads(form['video_noise_mask']) == 0
            assert json.loads(form['extra_params']) == dict(first_frame=False, reference_groups=groups)
            return httpx.Response(200, json={'id': 'grouped'})
        if request.url.path.endswith('/content'):
            return httpx.Response(200, content=files['source.mp4'])
        assert request.url.path == '/v1/videos/grouped'
        return httpx.Response(200, json={'status': 'completed'})

    async def submitted(remote):
        task.update(status='running', phase='poll', externalTaskId=remote)
        runner.checkpoint(owner, task, None)

    async def run():
        provider = GenerationProviders(runner.store, httpx.MockTransport(handle), poll_interval=0)
        await provider.generate(config, task, submitted)
        restored = runner.task(runner.get_job(owner, task['id']))
        assert restored['externalTaskId'] == 'grouped'
        assert await provider.generate(config, restored, submitted) == ('mp4', files['source.mp4'])
        assert calls == ['POST', 'GET', 'GET', 'GET', 'GET']

    asyncio.run(run())

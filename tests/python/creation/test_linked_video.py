from uuid import uuid4

import pytest
from opendirector.infrastructure.linked_videos import LinkedVideo

from opendirector.application.library.creation_assets import CreationAssets
from opendirector.infrastructure.creation_projects import CreationProjects
from opendirector.infrastructure.local_projects import LocalProjects
from test_creation_canvas_service import project, send
from test_creation_api import api, create
from opendirector.domain.projects import ProjectError

pytestmark = pytest.mark.cpu


def test_linked_video_descriptor(project, tmp_path):
    store, pid, session = project
    aid = uuid4()
    ref = dict(assetId=aid, revision=1, fingerprint='sha256:' + 'a'*64, kind='video')
    item = dict(id=uuid4(), projectId=pid, kind='video', title='synthetic.mp4',
                binding=dict(role='material', objectRef=ref))
    descriptor = LinkedVideo(projectId=pid, assetId=aid, fingerprint=ref['fingerprint'], size=500)
    store.stage_linked_video(pid, descriptor, session)
    store.stage_linked_video(pid, descriptor, session)
    assert not store.snapshot(pid).assets
    operation = dict(type='canvas.show', payload=dict(item=item))
    result = send(store, pid, 'creation.batch', session=session, operations=[operation])
    assert result.status == 'applied', result
    reopened = CreationProjects(LocalProjects(tmp_path))
    snapshot = reopened.snapshot(pid)
    assert snapshot.canvasItems[0].binding.objectRef.assetId == aid
    assert snapshot.assets[0].path == f'assets/{aid}'
    assert snapshot.assets[0].provenance.source == 'manual'
    assert reopened.linked_video_ids(snapshot) == [str(aid)]
    assert 'linkedVideoSize' not in reopened.records(pid)[0].command.model_dump_json()
    assert set(reopened.records(pid)[0].command.payload.operations[0].payload.model_dump()) == {'item'}
    folder, _ = reopened._published_manifest(pid)
    sidecar = folder / 'extensions' / 'linked-media' / f'{aid}.json'
    before = sidecar.read_bytes()
    assert b'path' not in before
    nid = item['id']
    result = send(reopened, pid, 'creation.batch', session=session,
        versions=[dict(objectType='canvas_item', id=nid, revision=1)], operations=[
            dict(type='canvas.update', payload=dict(itemId=nid, title='Offline edit')),
            dict(type='canvas.move', payload=dict(items=[dict(itemId=nid, position=dict(x=321, y=45))]))])
    assert result.status == 'applied'
    again = CreationProjects(LocalProjects(tmp_path))
    edited = again.snapshot(pid)
    assert edited.canvasItems[0].title == 'Offline edit' and edited.canvasItems[0].position.x == 321
    assert edited.canvasItems[0].binding == snapshot.canvasItems[0].binding
    assert edited.assets == snapshot.assets and sidecar.read_bytes() == before
    assert again.linked_video_ids(edited) == [str(aid)]
    assert not list(tmp_path.rglob(f'assets/{aid}'))
    with pytest.raises(ProjectError):
        CreationAssets(reopened).open_media(pid, aid)


def test_upload_same_synthetic_video_alongside_link(project, tmp_path):
    from hashlib import sha256
    import subprocess
    import shutil
    from test_creation_assets import import_asset

    if not shutil.which('ffmpeg') or not shutil.which('ffprobe'):
        pytest.skip('requires local FFmpeg')
    source = tmp_path / 'test.mp4'
    subprocess.run(['ffmpeg', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=64x64:rate=12',
                    '-t', '1', '-c:v', 'libx264', str(source)], check=True)
    data = source.read_bytes()
    store, pid, session = project
    ref = dict(assetId=uuid4(), revision=1, fingerprint='sha256:' + sha256(data).hexdigest(), kind='video')
    item = dict(id=uuid4(), projectId=pid, kind='video', title=source.name,
                binding=dict(role='material', objectRef=ref))
    store.stage_linked_video(pid, LinkedVideo(projectId=pid, assetId=ref['assetId'],
        fingerprint=ref['fingerprint'], size=len(data)), session)
    result = send(store, pid, 'canvas.show', session=session, item=item)
    assert result.status == 'applied'
    uploaded, _, _ = import_asset(project, source.name, data)
    assert uploaded.provenance.source == 'upload'
    assert uploaded.fingerprint == ref['fingerprint'] and uploaded.id != ref['assetId']
    source.unlink()
    reopened = CreationProjects(LocalProjects(tmp_path))
    stream, _ = CreationAssets(reopened).open_media(pid, uploaded.id)
    with stream:
        assert stream.read() == data
    assert len(reopened.snapshot(pid).assets) == 2

def test_staging_is_scoped_immutable_and_does_not_authorize_paths(project):
    from pydantic import ValidationError
    store, pid, session = project
    descriptor = LinkedVideo(projectId=pid, assetId=uuid4(), fingerprint='sha256:' + 'a'*64, size=42)
    with pytest.raises(ValidationError):
        LinkedVideo.model_validate({**descriptor.model_dump(), 'path': 'untrusted.mp4'})
    with pytest.raises(ProjectError):
        store.stage_linked_video(pid, descriptor, str(uuid4()))
    with pytest.raises(ProjectError):
        store.stage_linked_video(pid, descriptor.model_copy(update={'projectId': uuid4()}), session)
    store.stage_linked_video(pid, descriptor, session)
    with pytest.raises(ProjectError):
        store.stage_linked_video(pid, descriptor.model_copy(update={'size': 20}), session)
    assert store.linked_video(pid, descriptor.assetId) == descriptor
    assert store.linked_video_ids(store.snapshot(pid)) == []
    ref = dict(assetId=descriptor.assetId, kind='video', revision=1, fingerprint='sha256:' + 'b'*64)
    item = dict(id=uuid4(), projectId=pid, kind='video', title='mismatch.mp4',
                binding=dict(role='material', objectRef=ref))
    assert send(store, pid, 'canvas.show', session=session, item=item).status == 'rejected'
    assert not store.snapshot(pid).assets

def test_link_metadata_is_projected_outside_v2_snapshot(api):
    client, _ = api
    path, created, _ = create(client)
    pid = created['projectId']
    aid = str(uuid4())
    assert client.post(path + '/open-canvas').is_success
    url = f'{path}/linked-videos/{aid}'
    link = dict(projectId=pid, assetId=aid, size=1024, fingerprint='sha256:' + 'c'*64)
    assert client.put(url, json={**link, 'path': 'untrusted.mp4'}).status_code in (400, 422)
    assert client.put(url, json=link).is_success
    assert client.get(path + '/canvas').json()['linkedVideoIds'] == []
    ref = dict(assetId=aid, revision=1, kind='video', fingerprint=link['fingerprint'])
    item = dict(id=str(uuid4()), projectId=pid, kind='video', title='clip.mp4',
                binding=dict(role='material', objectRef=ref))
    command = dict(type='canvas.show', commandId=str(uuid4()), projectId=pid, payload=dict(item=item))
    receipt = client.post(path + '/commands', json=command).json()
    assert receipt['status'] == 'applied'
    assert client.post(path + '/commands', json=command).json() == receipt
    for response in [client.get(path + '/canvas'), client.post(path + '/open-canvas')]:
        view = response.json()
        assert view['linkedVideoIds'] == [aid]
        assert view['snapshot']['formatVersion'] == 2
        assert 'linkedVideoIds' not in view['snapshot']
        assert view['snapshot']['assets'][0]['path'] == f'assets/{aid}'
    assert client.get(f'{path}/assets/{aid}/content').status_code == 409

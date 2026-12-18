from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from opendirector.agent.runtime import AgentRuntimes
from opendirector.agent.tools import tools
from opendirector.infrastructure.local_projects import LocalProjects
from opendirector_api.main import create_app


@pytest.mark.cpu
def test_realtime_direct_gateway(tmp_path, monkeypatch):
    monkeypatch.setenv("OPENDIRECTOR_VOICE", "1")
    def unexpected(*args, **kwargs):
        pytest.fail("extra inference")
    monkeypatch.setattr(AgentRuntimes, 'stream', unexpected)
    pid = str(uuid4())
    base = f'/api/creation/projects/{pid}'
    route = base + '/assistant/realtime'
    headers = {'X-OpenDirector-Request': '1', 'X-OpenDirector-Session': str(uuid4())}
    with TestClient(create_app(LocalProjects(tmp_path)), headers=headers) as client:
        client.post(base + '/commands', json=dict(commandId=str(uuid4()), projectId=pid,
                    type='project.create', payload={'name': 'private-name'})).raise_for_status()
        client.post(base + '/open').raise_for_status()
        initial = client.get(base).json()['eventCursor']
        opened = client.post(route)
        opened.raise_for_status()
        assert opened.json()['tools'] == [x['function'] for x in tools()]
        endpoint = route + '/' + opened.json()['id']
        def send(name, arguments, call='first', cursor=initial, **extra):
            r = client.post(endpoint, json=dict(name=name, arguments=arguments, callId=call, cursor=cursor, **extra))
            r.raise_for_status()
            return r.json()
        assert send('canvas_action', {}) == {'status': 'invalid'}
        assert send('command_schema', {'type': 'canvas.show'}, 'schema')['command'] == 'canvas.show'
        create = dict(type='canvas.show', payload=dict(item=dict(kind='video', title='private-title', binding=dict(role='empty'))))
        result = send('execute_command', create)
        assert result['status'] == 'applied'
        assert send('execute_command', create) == result
        assert send('execute_command', dict(create, payload={}))['status'] == 'rejected'
        assert send('execute_command', create, 'late')['status'] == 'stale'
        snapshot = client.get(base).json()
        assert result['eventCursor'] == snapshot['eventCursor']
        assert len(snapshot['canvasItems']) == 1
        assert snapshot['canvasItems'][0]['kind'] == 'video'
        for view in ('full', 'summary'):
            data = send('read_project', {'view': view}, view)
            assert 'private-' not in str(data)
            assert data['canvasItems'][0]['id'] == result['itemId']
        cursor = snapshot['eventCursor']
        cmd = dict(type='canvas.move', payload=dict(items=[dict(itemId=result['itemId'],position={'x':100,'y':0})]),
                   expectedVersions=[dict(objectType='canvas_item',id=result['itemId'],revision=1)])
        assert send('execute_command', cmd, 'move', cursor)['status'] == 'applied'
        assert client.get(base).json()['canvasItems'][0]['position']['x'] == 100
        status = send('query', dict(type='canvas.status', objectId=result['itemId']), 'status')
        assert status['status'] == 'idle'
        assert status['item']['position']['x'] == 100
        assert 'private-' not in str(status)
        now = client.get(base).json()['eventCursor']
        assert send('execute_command', dict(type='generation.submit', payload={}), 'bad', now)['status'] == 'rejected'
        assert client.get(base).json()['eventCursor'] == now
        assert client.delete(endpoint, headers={'X-OpenDirector-Session':str(uuid4())}).status_code == 409
        assert client.delete(endpoint).is_success
        assert client.delete(endpoint).status_code == 409
        again = client.post(route)
        assert again.is_success
        assert client.delete(route + '/' + again.json()['id']).is_success


@pytest.mark.cpu
def test_realtime_disabled_by_default(tmp_path, monkeypatch):
    monkeypatch.delenv("OPENDIRECTOR_VOICE", raising=False)
    app = create_app(LocalProjects(tmp_path))
    assert not any("/assistant/realtime" in path for path in app.openapi()["paths"])

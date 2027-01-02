"""Isolated MiniMax UI fixture: production adapters, all provider HTTP mocked.

Run like creation_server.py. No real keys, GPU, or provider requests are used.
"""
import os
from pathlib import Path
import runpy
import subprocess
import sys
import tempfile

import httpx
import uvicorn

root = Path(tempfile.mkdtemp(prefix='opendirector-creation-minimax-'))
os.environ['OPENDIRECTOR_ROOT'] = str(root)
sys.argv.extend(['--root', str(root), '--empty-models'])

from opendirector.infrastructure.model_configs import ModelConfigs
from opendirector.application.creation import creation_generation
from opendirector.application.library.voice_library import VoiceLibrary
from opendirector.integrations.providers import GenerationProviders
from opendirector.integrations.capability_probe import CapabilityProbe
from opendirector_api import main

configs = ModelConfigs(root)
for model in ('speech-2.8-hd', 'speech-2.6-hd'):
    configs.save('audio', 'https://api.minimax.cn/v1', model, 'fixture-only-not-a-real-key',
        protocol='openai', connection_type='api', auth_mode='bearer', capability_auto_check=False)

audio = subprocess.run(['ffmpeg', '-v', 'error', '-f', 'lavfi', '-i', 'anullsrc=r=24000:cl=mono',
    '-t', '0.3', '-threads', '1', '-f', 'mp3', 'pipe:1'], capture_output=True, check=True).stdout
calls = []


def provider(request):
    import json
    if request.url.host == 'api.minimax.cn' and request.url.path == '/v1/get_voice':
        return httpx.Response(200, json=dict(base_resp=dict(status_code=0), system_voice=[
            dict(voice_id='male-qn-qingse', voice_name='Narrator')]))
    if request.url.host == 'api.minimax.cn' and request.url.path == '/v1/t2a_v2':
        calls.append(json.loads(request.content))
        return httpx.Response(200, json=dict(base_resp=dict(status_code=0),
            data=dict(status=2, audio='https://93.184.215.14/fixture.mp3')))
    if str(request.url) == 'https://93.184.215.14/fixture.mp3':
        assert 'authorization' not in request.headers
        return httpx.Response(200, content=audio, headers={'content-type': 'audio/mpeg'})
    raise AssertionError(f'Unmocked provider request: {request.method} {request.url}')


class MockedProviders(GenerationProviders):
    def __init__(self, store):
        super().__init__(store, transport=httpx.MockTransport(provider), retry_delays=(0, 0))


creation_generation.GenerationProviders = MockedProviders
original_voices = VoiceLibrary.__init__


def voices(self, configs, transport=None):
    original_voices(self, configs, transport=httpx.MockTransport(provider))


VoiceLibrary.__init__ = voices
original_probe = CapabilityProbe.__init__


def probe(self, *args, **kwargs):
    kwargs['transport'] = httpx.MockTransport(lambda request: httpx.Response(404))
    original_probe(self, *args, **kwargs)


CapabilityProbe.__init__ = probe
original_app = main.create_app


def create_app(store, **kwargs):
    kwargs['generation_provider'] = None
    return original_app(store, **kwargs)


main.create_app = create_app
original_run = uvicorn.run


def run(app, **kwargs):
    @app.get('/api/minimax-delivery-test-health')
    def health():
        return dict(isolated=True, provider='httpx-mock', calls=calls, root=str(root))
    original_run(app, **kwargs)


uvicorn.run = run
runpy.run_path(str(Path(__file__).with_name('creation_server.py')), run_name='__main__')

"""Exercise the installed deployment API with miniature weights and simulated GPU and real CPU ComfyUI."""
from contextlib import suppress
import hashlib
import json
import os
import sys
import time
from tempfile import TemporaryDirectory
import socket
import subprocess
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Event, Thread, Timer
from unittest.mock import patch

import httpx
import uvicorn
from fastapi.testclient import TestClient
from filelock import FileLock, Timeout

from opendirector import local_hardware
from opendirector.local_comfyui import catalog
from opendirector.local_comfyui.errors import ComfyUIError
from opendirector.local_comfyui.models import moss
from opendirector.local_comfyui.image_runtime import MossManager
from opendirector.workspace_directories import ensure_private
from opendirector_api.main import create_app


def deploy(root: Path, desktop: Path):
    files = {item.path: item.path.encode() for item in moss.ARTIFACTS}
    artifacts = tuple(catalog.Artifact(name, len(data), hashlib.sha256(data).hexdigest())
                      for name, data in files.items())
    received = []

    class FixtureServer(BaseHTTPRequestHandler):
        def do_GET(self):
            if self.path == '/v1/models':
                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(b'{"object":"list","data":[{"id":"smoke-chat","object":"model"}]}')
                return
            path = self.path.partition('/resolve/' + moss.REVISION + '/')[2]
            if self.path.startswith('/lvladikov/MOSS-SFT-Distill-4step-LoRA/resolve/') and self.path.endswith('/' + moss.LORA.filename):
                path = moss.LORA.path
            data = files.get(path)
            probe = self.headers.get('Range') == 'bytes=0-0'
            if not data or not probe and self.headers.get('Range') != f'bytes=0-{len(data)-1}':
                self.send_error(404)
                return
            size = len(data)
            if probe:
                data = data[:1]
            self.send_response(206)
            self.send_header('Content-Length', str(len(data)))
            self.send_header('Content-Range', f'bytes 0-{len(data)-1}/{size}')
            self.end_headers()
            if not probe:
                received.append(path)
            self.wfile.write(data)

    gpu = local_hardware.NvidiaGpu(uuid='GPU-smoke', name='NVIDIA', vram_mb=24576, driver='580.0')
    workspace = root / '工程 data'
    with ThreadingHTTPServer(('127.0.0.1', 0), FixtureServer) as server, patch.dict(
        os.environ, OPENDIRECTOR_DESKTOP_DATA=str(root), OPENDIRECTOR_ROOT=str(workspace),
        OPENDIRECTOR_DESKTOP_EXECUTABLE=str(desktop),
        OPENDIRECTOR_LOCAL_MOSS_ARGS='--cpu', HF_HOME=str(root / 'weights'),
        HF_ENDPOINT=f'http://127.0.0.1:{server.server_port}'
    ), patch.object(MossManager, 'check_cuda'), patch.object(local_hardware, 'nvidia_gpus', return_value=(gpu,)), patch.multiple(moss, ARTIFACTS=artifacts, LORA=artifacts[-1]):
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            exercise(workspace, artifacts, received)
        finally:
            server.shutdown()
            thread.join()


def exercise(workspace, weights, received):
    url = '/api/local-models/recipes/' + moss.RECIPE_ID
    headers = {'X-OpenDirector-Request': '1'}
    app = create_app()
    with socket.socket() as listener:
        listener.bind(('127.0.0.1', 0))
        listener.listen()
        base = f'http://127.0.0.1:{listener.getsockname()[1]}'
        engine, _ = app.state.local_engines.resolve(moss.RECIPE_ID)
        installer = engine.manager.installer
        layout = installer.layout
        assert layout.root == workspace.resolve() / '.opendirector/local-inference/local-moss-sft'
        assert not layout.source.exists() and not layout.python.exists()
        inference = ensure_private(layout.root.parent)
        (inference / 'download-sources.toml').write_text('[sources.comfyui-portable]\nmirrors = []\n', encoding='utf-8')
        server = uvicorn.Server(uvicorn.Config(app, log_level='warning', timeout_graceful_shutdown=15))
        thread = Thread(target=server.run, kwargs={'sockets': [listener]}, daemon=True)
        thread.start()
        try:
            setup_seconds = 900
            launch_seconds = engine.manager.start_timeout + 30
            print(f'MOSS smoke: portable from GitHub, setup {setup_seconds}s, launch {launch_seconds}s', flush=True)
            subprocess.run(['node', Path(__file__).with_name('smoke-moss.mjs'), base,
                            os.environ['HF_ENDPOINT'] + '/v1', str(setup_seconds), str(launch_seconds)],
                           check=True, timeout=setup_seconds + launch_seconds + 60)
            record = httpx.get(base + url, headers=headers).raise_for_status().json()['deployment']
            supervisor = engine.manager.supervisor
            port = supervisor.running().port
            nodes = httpx.get(f'http://127.0.0.1:{port}/object_info', timeout=60).raise_for_status().json()
            for family in ('moss_image', 'minimax_h3'):
                assert any(family in node.get('python_module', '') for node in nodes.values()), family
            stopped = httpx.post(base + url + '/actions', headers=headers, timeout=60,
                                 json={'deploymentId': moss.RECIPE_ID, 'action': 'stop'}).raise_for_status()
            assert stopped.json()['deployment']['state'] == 'stopped'
            supervisor.require_stopped()
        except Exception:
            print(engine.manager.supervisor.log_tail())
            raise
        finally:
            server.should_exit = True
            thread.join(60)
            if thread.is_alive():
                raise RuntimeError('The first desktop API did not shut down before the restart test')
        assert record['state'] == 'ready' and record['configId'] and record['accelerated'], record
        subprocess.run([layout.python, '-s', '-X', 'utf8', '-c', '''
import ctypes, sys, torch, torchvision, torchaudio
from pathlib import Path
for dll in ('msvcp140.dll', 'msvcp140_atomic_wait.dll', 'vcruntime140_threads.dll'):
    name = ctypes.create_unicode_buffer(32768)
    handle = ctypes.c_void_p(ctypes.WinDLL(dll)._handle)
    assert ctypes.windll.kernel32.GetModuleFileNameW(handle, name, len(name))
    assert Path(name.value).samefile(Path(sys.executable).with_name(dll)), name.value
    print('App-local runtime:', dll)
print(sys.version, torch.__version__, torch.version.cuda)
assert sys.version_info[:2] == (3, 13) and torch.version.cuda == '13.0'
'''], check=True)
        assert sorted(received) == sorted(item.path for item in weights), received
        assert all((layout.models / item.path).read_bytes() == item.path.encode() for item in weights)
        print('MOSS fresh deployment reached ready with installed packages and verified fixture weights')

    with TestClient(create_app(), headers=headers) as client:
        command = {'action': 'start', 'deploymentId': moss.RECIPE_ID, 'accelerated': True}
        restarted = client.post(url + '/actions', json=command).raise_for_status().json()['deployment']
        assert restarted['state'] == 'ready' and restarted['configId'] == record['configId'], restarted
        assert len(received) == len(weights)
        stopped = client.post(url + '/actions', json={'deploymentId': moss.RECIPE_ID, 'action': 'stop'}).raise_for_status()
        assert stopped.json()['deployment']['state'] == 'stopped'
        supervisor.require_stopped()
        print('MOSS restart retained the connection and reused weights')


def stalled_app(**kwargs):
    app = create_app(**kwargs)
    engine, _ = app.state.local_engines.resolve(moss.RECIPE_ID)
    installer = engine.manager.installer
    opened = Event()
    installer.on_output = lambda line: opened.set() if line == 'holding' else None

    def stall(**kwargs):
        child = "import time; f = open('probe.part', 'x'); print('holding', flush=True); time.sleep(60)"
        try:
            installer._run([sys.executable, '-I', '-B', '-c', child])
        except ComfyUIError:
            if not installer.cancel.is_set():
                raise
            Path('probe.part').rename('released.part')

    installer.ensure_runtime = stall
    engine.install_framework(engine.framework_id)
    assert opened.wait(15)
    return app


def quit_during_install(root: Path):
    workspace = root / 'workspace'
    env = {k: v for k, v in os.environ.items() if not k.startswith('OPENDIRECTOR_')}
    env.update(HOME=str(root), USERPROFILE=str(root), OPENDIRECTOR_ROOT=str(workspace),
               OPENDIRECTOR_DESKTOP_DATA=str(root), HF_HOME=str(root / 'weights'), HF_HUB_CACHE=str(root / 'weights/hub'))
    lock = FileLock(workspace / '.opendirector/local-inference/manager.lock', timeout=0)
    for mode in ('stall', 'relaunch'):
        command = [sys.executable, '-I', '-B', '-X', 'utf8', __file__, '--host', mode]
        with subprocess.Popen(command, cwd=root, env=env, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                              text=True, encoding='utf-8') as host:
            timeout = Timer(120, host.kill)
            timeout.start()
            try:
                host.stdin.write('{"type":"initialize","version":1,"port":0}\n')
                host.stdin.flush()
                assert json.loads(host.stdout.readline())['type'] == 'starting'
                ready = json.loads(host.stdout.readline())
                assert ready['type'] == 'ready' and Path(ready['workspace']) == workspace, ready
                with suppress(Timeout), lock:
                    raise AssertionError('Desktop Host did not acquire manager.lock')
                if mode == 'stall':
                    assert (root / 'probe.part').is_file()
            finally:
                timeout.cancel()
                start = time.monotonic()
                try:
                    output, _ = host.communicate('{"type":"shutdown","requestId":1}\n', timeout=20)
                except subprocess.TimeoutExpired:
                    host.kill()
                    raise
                elapsed = time.monotonic() - start
        assert host.returncode == 0 and json.loads(output) == {'type': 'shutdown-complete'}, output
        assert elapsed < 20 and (root / 'released.part').is_file(), elapsed
        with lock:
            print(f'MOSS Host {mode} shutdown-complete in {elapsed:.3f}s, file and manager.lock released', flush=True)


sys.stdout.reconfigure(encoding='utf-8')
if sys.argv[1] == '--host':
    from opendirector_api import desktop

    app_factory = stalled_app if sys.argv[2] == 'stall' else create_app
    with patch.object(desktop, 'runtime_check', return_value={}), patch.object(desktop, 'create_app', app_factory):
        desktop.main()
    sys.exit(0)

with TemporaryDirectory() as directory:
    quit_during_install(Path(directory).resolve())

with TemporaryDirectory() as directory:
    deploy(Path(directory), Path(sys.argv[1]).resolve(strict=True))

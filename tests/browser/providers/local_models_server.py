"""Isolated deployment UI fixture. Never installs a runtime or downloads weights."""
import argparse
from pathlib import Path
import tempfile
import sys

import uvicorn
from opendirector.infrastructure.local_projects import LocalProjects
from opendirector_api.main import create_app
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'python' / 'providers'))
from test_local_models import FakeBackend


parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--port', type=int, default=8042)
args = parser.parse_args()
root = Path(tempfile.mkdtemp(prefix='opendirector-local-models-'))
backend = FakeBackend(root)
app = create_app(LocalProjects(root), local_inference_backend=backend)


@app.post('/api/local-model-test/hold')
async def hold():
    backend.hold_download.clear()
    return {'held': True}


@app.post('/api/local-model-test/release')
async def release():
    backend.hold_download.set()
    return {'held': False}


@app.post('/api/local-model-test/hold-startup')
async def hold_startup():
    backend.hold_ready.clear()
    return {'held': True}


@app.post('/api/local-model-test/release-startup')
async def release_startup():
    backend.hold_ready.set()
    return {'held': False}


uvicorn.run(app, host='127.0.0.1', port=args.port)

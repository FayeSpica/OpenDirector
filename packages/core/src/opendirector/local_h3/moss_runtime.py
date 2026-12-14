"""Windows MOSS deployment using the managed ComfyUI installer and supervisor."""
import json
from pathlib import Path

import httpx

from opendirector import local_hardware
from opendirector.domain.providers.local_models import local_error
from opendirector.local_h3 import catalog, hardware, moss
from opendirector.local_h3.client import ComfyUIClient
from opendirector.local_h3.errors import LocalH3Error
from opendirector.local_h3.installer import Installer, _base_dir, _read_json
from opendirector.local_h3.manager import LocalH3Manager
from opendirector.local_h3.supervisor import Running, Supervisor


class MossInstaller(Installer):
    all_files = moss.ARTIFACTS
    capabilities = (catalog.Capability('t2i', moss.ARTIFACTS[:-1]),)
    common = ()
    artifact_url = staticmethod(moss.url)

    def model_files(self, capabilities=None, reference=False):
        if capabilities and set(capabilities) == {'accelerated'}:
            return [moss.LORA]
        return list(self.all_files if capabilities and 'accelerated' in capabilities else self.all_files[:-1])

    def check_device(self) -> None:
        if not self.platform_ok or not any(
            hardware._driver_major(gpu.driver) >= hardware.MIN_DRIVER_MAJOR
            for gpu in local_hardware.nvidia_gpus() or ()
        ):
            raise local_error('local_moss_cuda')


class MossManager(LocalH3Manager):
    installer: MossInstaller

    def __init__(self, root: Path | None = None):
        installer = MossInstaller(root or _base_dir() / 'local-moss-sft')
        supervisor = Supervisor(installer, port=18288, extra_args_env='OPENDIRECTOR_LOCAL_MOSS_ARGS')
        super().__init__(installer=installer, supervisor=supervisor)

    @property
    def accelerated(self) -> bool:
        return _read_json(self.layout.state).get('accelerated', True) is True

    @property
    def removed(self) -> bool:
        return _read_json(self.layout.state).get('enabledCapabilities') == []

    def remove(self, *, models: bool, framework: bool) -> None:
        self.uninstall(models=models, framework=framework)
        self.installer._write_enabled(set())

    def status(self, capabilities=None) -> dict:
        running = self.supervisor.running() if self.layout.root.is_dir() else None
        return self.installer.status(
            running=bool(running), port=running.port if running else None,
            pid=running.pid if running else None,
        ).as_dict()

    def client(self) -> ComfyUIClient:
        if not self.installer.platform_ok:
            raise local_error('local_moss_cuda')
        if not self.installer.status().installed:
            raise local_error('local_model_runtime')
        return super().client()

    def start(self, accelerated: bool | None = None) -> Running:
        mode = self.accelerated if accelerated is None else accelerated
        self.installer.check_device()
        if not self.installer.status().installed:
            raise local_error('local_model_runtime')
        if self.supervisor.running():
            if mode != self.accelerated:
                raise local_error('local_model_busy')
            return self.supervisor.start()
        try:
            self.installer._run([self.layout.python, '-s', '-c',
                                 'import torch, sys; sys.exit(0 if torch.cuda.is_available() else 1)'])
        except (LocalH3Error, OSError):
            raise local_error('local_moss_cuda') from None
        if mode:
            try:
                self.installer.ensure_models(capabilities=['accelerated'])
            except (LocalH3Error, OSError, httpx.HTTPError) as error:
                raise local_error('local_model_download') from error
        running = self.supervisor.start()
        try:
            state = _read_json(self.layout.state)
            state['accelerated'] = mode
            temporary = self.layout.state.with_suffix('.tmp')
            temporary.write_text(json.dumps(state), encoding='utf-8')
            temporary.replace(self.layout.state)
        except OSError:
            self.stop()
            raise local_error('local_model_state') from None
        return running

    def connection(self, capabilities=None, *, require_running=True) -> dict:
        running = self.supervisor.running()
        if not running:
            raise local_error('local_model_stopped')
        return {'kind': 'image', 'url': f'http://127.0.0.1:{running.port}', 'modelId': moss.MODEL_ID,
                'localCapabilities': ['t2i', 'accelerated'] if self.accelerated else ['t2i']}

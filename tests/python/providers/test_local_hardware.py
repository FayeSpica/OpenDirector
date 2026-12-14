import subprocess

import pytest

from opendirector import local_hardware
from opendirector.infrastructure.local_inference import LocalInferenceBackend
from opendirector.local_h3 import hardware, supervisor

pytestmark = pytest.mark.cpu


def test_discrete_gpus_keep_their_own_identity_and_memory(monkeypatch, tmp_path):
    def query(args, **kwargs):
        assert '--query-gpu=uuid,name,memory.total,driver_version' in args
        return subprocess.CompletedProcess(args, 0, 'GPU-A, Small, 8151, 580.1\nGPU-B, Large, 24576, 590.2\n')

    monkeypatch.setattr(subprocess, 'run', query)
    monkeypatch.setattr(local_hardware, 'host', lambda: local_hardware.Host('Windows', 'AMD64', 32 << 30))
    assert local_hardware.nvidia_gpus() == (
        local_hardware.NvidiaGpu('GPU-A', 'Small', 8151, '580.1'),
        local_hardware.NvidiaGpu('GPU-B', 'Large', 24576, '590.2'),
    )
    detected = hardware.checks(['t2v'], tmp_path)['detected']
    assert detected['gpu'] == 'Large'
    assert detected['driver'] == '590.2'
    assert detected['vramMb'] == 24576
    assert supervisor.low_vram_args() == []


@pytest.mark.parametrize('output,expected', [('', ()), ('GPU-A, GPU, N/A, 590', None), ('invalid', None)])
def test_distinguish_empty_inventory_from_invalid_output(monkeypatch, output, expected):
    monkeypatch.setattr(subprocess, 'run', lambda args, **kwargs: subprocess.CompletedProcess(args, 0, output))
    assert local_hardware.nvidia_gpus() == expected


@pytest.mark.parametrize('failure', [FileNotFoundError(), subprocess.TimeoutExpired('probe', 10),
                                     subprocess.CalledProcessError(1, 'probe')])
def test_probe_failures_are_unknown(monkeypatch, failure):
    def fail(*args, **kwargs):
        raise failure

    monkeypatch.setattr(subprocess, 'run', fail)
    assert local_hardware.nvidia_gpus() is None


def test_apple_unified_memory_reaches_device_response(monkeypatch, tmp_path):
    monkeypatch.setattr(local_hardware.platform, 'system', lambda: 'Darwin')
    monkeypatch.setattr(local_hardware.platform, 'machine', lambda: 'arm64')
    monkeypatch.setattr(local_hardware.platform, 'mac_ver', lambda: ('15.0', (), 'arm64'))
    monkeypatch.setattr(subprocess, 'check_output', lambda *args, **kwargs: b'34359738368\n')
    device = LocalInferenceBackend(tmp_path).device()
    assert device['memoryBytes'] == 32 << 30
    assert device['arch'] == 'arm64'
    assert device['platform'] == 'Darwin'


def test_h3_checks_the_destination_without_creating_it(monkeypatch, tmp_path):
    target = tmp_path / 'new' / 'models'
    monkeypatch.setattr(local_hardware, 'nvidia_gpus', lambda: ())
    assert hardware.checks(['t2v'], target)['detected']['diskFreeBytes'] > 0
    assert not target.exists()

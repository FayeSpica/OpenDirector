"""Bind infrastructure ports before tests construct application services.

Pytest loads this module before importing test modules. Capability markers are
registered here too, so a gate reads the same everywhere and `pytest -ra` always
explains why a case was skipped.
"""
import os
from pathlib import Path
import socket
import subprocess
import sys

import pytest

pytest_plugins = ['ci_hardware', 'ci_profile']

from opendirector.wiring import configure_runtime

configure_runtime()


def pytest_runtest_logreport(report):
    if (report.when != 'teardown' or sys.platform != 'linux'
            or os.getenv('OPENDIRECTOR_ORDER_PROBE') != '1'
            or os.getenv('OPENDIRECTOR_REAL_CLI_WORKER') == '1'):
        return
    result = subprocess.run(['ps', '-eo', 'pid=,ppid=,stat=,comm='], capture_output=True,
                            text=True, check=True, timeout=5)
    processes = [line.split(maxsplit=3) for line in result.stdout.splitlines()]
    opencode_pids = {pid for pid, _, _, command in processes if command == 'opencode'}
    survivors = [f'{command}(pid={pid},ppid={parent},state={state})'
                 for pid, parent, state, command in processes
                 if pid in opencode_pids or parent in opencode_pids]
    print(f'OpenCode processes after {report.nodeid}: {", ".join(survivors) or "none"}', flush=True)


@pytest.fixture(autouse=True)
def optional_capability_endpoint(monkeypatch):
    """Existing provider doubles predate discovery: never query real hosts.

    Capability tests supply their own transport, including the explicit HTTP
    transport used by the loopback integration test.
    """
    import httpx
    from opendirector.integrations.capability_probe import CapabilityProbe
    original = CapabilityProbe.__init__
    def initialize(self, *args, **kwargs):
        if kwargs.get('transport') is None:
            kwargs['transport'] = httpx.MockTransport(lambda request: httpx.Response(404))
        original(self, *args, **kwargs)
    monkeypatch.setattr(CapabilityProbe, '__init__', initialize)


@pytest.fixture
def public_cdn(monkeypatch):
    """Mocked downloads still validate DNS, without depending on public resolvers."""
    lookup = socket.getaddrinfo

    def resolve(host, port, *args, **kwargs):
        if host in {'cdn.test', 'cdn.example'}:
            return [(socket.AF_INET, socket.SOCK_STREAM, 6, '', ('93.184.216.34', port))]
        return lookup(host, port, *args, **kwargs)

    monkeypatch.setattr(socket, 'getaddrinfo', resolve)


@pytest.hookimpl(tryfirst=True)
def pytest_sessionstart(session):
    config = session.config
    if os.environ.pop('OPENDIRECTOR_KEEP_BASETEMP', '') == '1':
        base = Path(config.option.basetemp).resolve(strict=True)
        if not (base / '.order-probe-prefix-finished').is_file():
            raise pytest.UsageError('Split probe requires the completed prefix basetemp')
        config._tmp_path_factory._basetemp = base
        print('OpenCode split probe: retained prefix basetemp', flush=True)


def pytest_configure(config):
    config.addinivalue_line('markers', 'requires_ffmpeg: needs a local FFmpeg and ffprobe')
    config.addinivalue_line('markers', 'requires_posix: needs POSIX filesystem semantics (symlinks, shebang)')

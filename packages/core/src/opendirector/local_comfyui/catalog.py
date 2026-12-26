"""Shared ComfyUI portable distribution and weight descriptors."""
from __future__ import annotations

from collections.abc import Iterable
from dataclasses import dataclass

COMFYUI_VERSION = '0.49.0'


@dataclass(frozen=True)
class Artifact:
    path: str
    size: int
    sha256: str

    @property
    def filename(self) -> str:
        return self.path.rsplit('/', 1)[-1]


@dataclass(frozen=True)
class Capability:
    id: str
    artifacts: tuple[Artifact, ...]


EXTRACTOR = Artifact('ip7z/7zip/releases/download/26.06/7zr.exe', 600064,
                     'e80db2dad715a6c5adabe292d31ed54e11f4e9b99ca349827b50573b175891bc')
PORTABLE = Artifact(
    f'Comfy-Org/ComfyUI/releases/download/v{COMFYUI_VERSION}/ComfyUI_windows_portable_nvidia.7z',
    2061674932, 'e9b0c0ca2cb171082f814489e106e377aaa20034aa3a9acb3ffd32667e95405d')
MSVC = Artifact(
    'c2/6e/7ba5696e9d8c1bcb01352f06e441497c308e84f75aba598400646ab31ca7/'
    'msvc_runtime-14.51.36231-cp313-cp313-win_amd64.whl',
    2052033, 'f3c3ac4f733a774f6ae209567e533bfde6f72dc1c10977733bfe09ce01e5b624')
MSVC_LIBRARIES = ('msvcp140.dll', 'msvcp140_atomic_wait.dll', 'vcruntime140_threads.dll')
RUNTIME_ARTIFACTS = (PORTABLE, EXTRACTOR, MSVC)

EXTRA_BYTES = 12 * 1024 ** 3


def artifact_bytes(artifacts: Iterable[Artifact]) -> int:
    return sum(artifact.size for artifact in artifacts)


def supported_host(system: str, arch: str) -> bool:
    return system == 'Windows' and arch.lower() in ('amd64', 'x86_64', 'x64')

"""Read hardware facts on the inference host without loading an engine."""
from __future__ import annotations

import csv
import ctypes
import platform
import shutil
import subprocess
from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class Host:
    system: str
    arch: str
    memory_bytes: int | None


@dataclass(frozen=True)
class NvidiaGpu:
    uuid: str
    name: str
    vram_mb: int
    driver: str


def _windows_ram() -> int | None:
    class MemoryStatus(ctypes.Structure):
        _fields_ = [('length', ctypes.c_ulong), ('memory_load', ctypes.c_ulong),
                    ('total_phys', ctypes.c_ulonglong), ('avail_phys', ctypes.c_ulonglong),
                    ('total_page_file', ctypes.c_ulonglong), ('avail_page_file', ctypes.c_ulonglong),
                    ('total_virtual', ctypes.c_ulonglong), ('avail_virtual', ctypes.c_ulonglong),
                    ('avail_extended_virtual', ctypes.c_ulonglong)]

    status = MemoryStatus()
    status.length = ctypes.sizeof(MemoryStatus)
    if ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(status)):
        return int(status.total_phys)
    return None


def host() -> Host:
    system = platform.system()
    memory = None
    if system == 'Windows':
        memory = _windows_ram()
    elif system == 'Darwin':
        try:
            memory = int(subprocess.check_output(
                ['sysctl', '-n', 'hw.memsize'], timeout=2, stderr=subprocess.DEVNULL))
        except (OSError, ValueError, subprocess.SubprocessError):
            memory = None
    return Host(system, platform.machine(), memory)


def nvidia_gpus() -> tuple[NvidiaGpu, ...] | None:
    """None means the probe failed. An empty tuple means no GPUs were reported."""
    try:
        output = subprocess.run(
            ['nvidia-smi', '--query-gpu=uuid,name,memory.total,driver_version', '--format=csv,noheader,nounits'],
            capture_output=True, text=True, check=True, timeout=10)
        devices = []
        for row in csv.reader(output.stdout.splitlines(), skipinitialspace=True):
            if not row:
                continue
            uuid, name, memory, driver = (field.strip() for field in row)
            if not uuid or not name or not driver:
                return None
            devices.append(NvidiaGpu(uuid, name, int(memory), driver))
        return tuple(devices)
    except (OSError, ValueError, csv.Error, subprocess.SubprocessError):
        return None


def disk_free_bytes(path: Path) -> int:
    path = path.resolve()
    while not path.exists() and path != path.parent:
        path = path.parent
    return shutil.disk_usage(path).free

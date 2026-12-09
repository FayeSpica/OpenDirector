"""Hardware probe and requirement checks for the local H3 runtime."""
from __future__ import annotations

import ctypes
import os
import shutil
import subprocess
import sys
from dataclasses import dataclass
from pathlib import Path

from opendirector.local_h3 import catalog

MIN_VRAM_MB = 8 * 1024
RECOMMENDED_VRAM_MB = 16 * 1024
MIN_RAM_BYTES = 30 * 1024 ** 3
RECOMMENDED_RAM_BYTES = 64 * 1024 ** 3
MIN_DRIVER_MAJOR = 580


@dataclass(frozen=True)
class Gpu:
    name: str
    vram_mb: int
    driver: str


def _windows_ram() -> int:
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
    return 0


def total_ram_bytes() -> int:
    return _windows_ram() if os.name == 'nt' else 0


def gpu() -> Gpu | None:
    try:
        output = subprocess.run(
            ['nvidia-smi', '--query-gpu=name,memory.total,driver_version', '--format=csv,noheader,nounits'],
            capture_output=True, text=True, timeout=10)
    except (OSError, subprocess.SubprocessError):
        return None
    lines = [line.strip() for line in output.stdout.splitlines() if line.strip()]
    if not lines:
        return None
    parts = [part.strip() for part in lines[0].split(',')]
    if len(parts) != 3:
        return None
    try:
        vram = max(int(part.strip()) for line in lines for part in [line.split(',')[1]])
    except (ValueError, IndexError):
        return None
    return Gpu(parts[0], vram, parts[2])


def disk_free_bytes(root: Path) -> int:
    probe = root if root.exists() else root.parent
    try:
        return shutil.disk_usage(probe).free
    except OSError:
        return 0


def _gb(value: int) -> str:
    return f'{value / 1024 ** 3:.0f} GB'


def _driver_major(version: str) -> int:
    try:
        return int(version.split('.')[0])
    except (ValueError, IndexError):
        return 0


def checks(capabilities, root: Path) -> dict:
    """Detected values plus pass/fail rows for the selected capabilities."""
    detected_gpu = gpu()
    ram = total_ram_bytes()
    needed = catalog.install_bytes(capabilities)
    free = disk_free_bytes(root)
    rows = [
        {'id': 'os', 'ok': sys.platform == 'win32',
         'detected': 'Windows x64' if sys.platform == 'win32' else sys.platform,
         'required': 'Windows x64'},
        {'id': 'gpu', 'ok': detected_gpu is not None,
         'detected': detected_gpu.name if detected_gpu else '未检测到',
         'required': 'NVIDIA GeForce（驱动 ≥ 580）'},
        {'id': 'vram', 'ok': bool(detected_gpu and round(detected_gpu.vram_mb / 1024) >= 8),
         'detected': f'{detected_gpu.vram_mb / 1024:.0f} GB' if detected_gpu else '未知',
         'required': '≥ 8 GB（推荐 16 GB）'},
        {'id': 'ram', 'ok': ram >= MIN_RAM_BYTES,
         'detected': f'{ram / 1024 ** 3:.1f} GB' if ram else '未知',
         'required': '≥ 30 GB（推荐 64 GB）'},
        {'id': 'disk', 'ok': free >= needed,
         'detected': _gb(free) if free else '未知',
         'required': f'≥ {_gb(needed)}'},
        {'id': 'driver', 'ok': bool(detected_gpu and _driver_major(detected_gpu.driver) >= MIN_DRIVER_MAJOR),
         'detected': detected_gpu.driver if detected_gpu else '未知',
         'required': f'≥ {MIN_DRIVER_MAJOR}'},
    ]
    return {
        'ok': all(row['ok'] for row in rows),
        'detected': {'gpu': detected_gpu.name if detected_gpu else None,
                     'vramMb': detected_gpu.vram_mb if detected_gpu else None,
                     'driver': detected_gpu.driver if detected_gpu else None,
                     'ramBytes': ram, 'diskFreeBytes': free},
        'required': {'vramMb': MIN_VRAM_MB, 'recommendedVramMb': RECOMMENDED_VRAM_MB,
                     'ramBytes': MIN_RAM_BYTES, 'recommendedRamBytes': RECOMMENDED_RAM_BYTES,
                     'driverMajor': MIN_DRIVER_MAJOR, 'diskBytes': needed},
        'checks': rows,
    }

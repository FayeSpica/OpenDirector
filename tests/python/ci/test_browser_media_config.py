from pathlib import Path
import re

import pytest
import yaml


pytestmark = [pytest.mark.cpu, pytest.mark.ready]
ROOT = Path(__file__).resolve().parents[3]
BROWSER_JOBS = {
    '.github/workflows/release-checks.yml': ('browser',),
    '.github/workflows/nightly.yml': ('browser-extended', 'browser-production'),
}
DESKTOP_FETCH = ROOT / 'apps/desktop/scripts/ffmpeg-win/fetch.ps1'
DESKTOP_FFMPEG_ASSETS = {
    'x64': (
        'OpenDirector-v0.1.11-win-x64-unsigned.exe',
        'app-64.7z',
        '7ae4bc219cd822b6484c46dda61a2eec1a1bf590f273caa8f297260e358d59d0',
    ),
    'arm64': (
        'OpenDirector-v0.1.11-win-arm64-unsigned.exe',
        'app-arm64.7z',
        '139134f2398b1e4f43c314c21ad03d123b3a81a0e2fd588a11f6be412d0ff27e',
    ),
}
DESKTOP_FFMPEG_RUNTIME_FILES = (
    'ffmpeg.exe',
    'ffprobe.exe',
    'avcodec-60.dll',
    'avdevice-60.dll',
    'avfilter-9.dll',
    'avformat-60.dll',
    'avutil-58.dll',
    'postproc-57.dll',
    'swresample-4.dll',
    'swscale-7.dll',
    'LICENSE.BtbN.txt',
    'LICENSE.ffmpeg.txt',
    'LICENSE.ffprobe.txt',
)


def browser_jobs():
    for workflow, names in BROWSER_JOBS.items():
        jobs = yaml.safe_load((ROOT / workflow).read_text(encoding='utf-8'))['jobs']
        for name in names:
            yield workflow, name, jobs[name]


def test_browser_jobs_use_linux_media_before_dependency_install():
    for workflow, name, job in browser_jobs():
        steps = job['steps']
        media_steps = [
            index for index, step in enumerate(steps)
            if step.get('uses') == './.github/actions/linux-media'
        ]
        assert len(media_steps) == 1, f'{workflow} {name} must use linux-media once'
        media = steps[media_steps[0]]
        assert media.get('name') == 'Ensure browser media tools'
        install_steps = [
            index for index, step in enumerate(steps)
            if step.get('name') == 'Install locked dependencies'
        ]
        assert install_steps, f'{workflow} {name} must install dependencies'
        assert media_steps[0] < min(install_steps)
        assert all(
            step.get('uses') != './.github/actions/browser-media'
            for step in steps
        )


def test_fixed_archive_browser_media_mechanism_is_removed():
    assert not (ROOT / '.github/actions/browser-media').exists()
    assert not (ROOT / 'scripts/ci/ensure-browser-media.sh').exists()
    for path in list((ROOT / '.github/workflows').glob('*.yml')) + list(
        (ROOT / '.github/actions').rglob('*.yml')
    ):
        assert 'browser-media' not in path.read_text(encoding='utf-8'), path


def test_linux_media_verifies_ffmpeg_ffprobe_libx264_and_sha256():
    action = yaml.safe_load(
        (ROOT / '.github/actions/linux-media/action.yml').read_text(encoding='utf-8')
    )
    scripts = '\n'.join(
        step.get('run', '') for step in action['runs']['steps']
    )
    assert 'packages=(ffmpeg)' in scripts
    assert 'Acquire::ForceHash=SHA256' in scripts
    assert re.search(r'sha256sum\s+(?:-c|--check)', scripts)
    assert 'ffmpeg -version' in scripts
    assert 'ffprobe -version' in scripts
    assert "ffmpeg -hide_banner -encoders 2>&1 | grep 'libx264 '" in scripts


def test_ci_config_does_not_reintroduce_rotating_ffmpeg_builds_assets():
    paths = [
        path for path in (ROOT / '.github').rglob('*') if path.suffix in {'.yml', '.yaml'}
    ] + [path for path in (ROOT / 'scripts/ci').rglob('*') if path.is_file()] + [
        path for path in (ROOT / 'apps/desktop/scripts').rglob('*') if path.is_file()
    ]
    assert paths
    for path in paths:
        text = path.read_text(encoding='utf-8', errors='ignore')
        assert 'FFmpeg-Builds/FFmpeg-Builds' not in text, path
        assert 'BtbN/FFmpeg-Builds' not in text, path
        assert not re.search(r'autobuild-\d{4}-\d{2}-\d{2}', text), path


def test_desktop_windows_ffmpeg_fetch_uses_pinned_project_release_assets():
    script = DESKTOP_FETCH.read_text(encoding='utf-8')
    assert 'https://github.com/ThinkFlowLab/OpenDirector/releases/download/v0.1.11/' in script
    assert '$($selected.Asset)' in script
    assert 'curl.exe' in script
    assert 'Get-FileHash' in script
    assert '-Algorithm SHA256' in script
    assert 'ffmpeg-n6.1.2' not in script

    blocks = {
        match.group('arch'): match.group('body')
        for match in re.finditer(
            r'(?ms)^[ \t]*(?P<arch>x64|arm64)[ \t]*=[ \t]*@\{(?P<body>.*?)^[ \t]*\}',
            script,
        )
    }
    assert set(blocks) == {'x64', 'arm64'}
    for arch, (asset, inner, sha256) in DESKTOP_FFMPEG_ASSETS.items():
        body = blocks[arch]
        asset_match = re.search(r"Asset\s*=\s*'([^']+)'", body)
        inner_match = re.search(r"Inner\s*=\s*'([^']+)'", body)
        sha_match = re.search(r"Sha256\s*=\s*'([0-9a-f]{64})'", body)
        assert asset_match and asset_match.group(1) == asset, arch
        assert inner_match and inner_match.group(1) == inner, arch
        assert sha_match and sha_match.group(1) == sha256, arch


def test_desktop_windows_ffmpeg_fetch_extracts_and_verifies_runtime():
    script = DESKTOP_FETCH.read_text(encoding='utf-8')
    assert '7z.exe' in script
    assert 'PLUGINSDIR' in script
    assert 'resources/runtime/bin' in script
    assert 'Join-Path $destinationRoot ("bin.staging-' in script
    assert 'Copy-Item -LiteralPath $sourceBin -Destination $stagingBin -Recurse -Force' in script
    assert 'Move-Item -LiteralPath $targetBin -Destination $backupBin' in script
    assert 'Move-Item -LiteralPath $stagingBin -Destination $targetBin' in script
    assert '$path = Join-Path $targetBin $name' not in script
    assert '$path = Join-Path $stagingBin $name' in script
    for name in DESKTOP_FFMPEG_RUNTIME_FILES:
        assert name in script, name
    assert '-encoders' in script
    assert 'libx264' in script
    assert '-version' in script
    assert (
        script.index('Copy-Item -LiteralPath $sourceBin -Destination $stagingBin -Recurse -Force')
        < script.index('foreach ($name in $requiredFiles)')
        < script.index('-encoders')
        < script.index('Move-Item -LiteralPath $targetBin -Destination $backupBin')
        < script.index('Move-Item -LiteralPath $stagingBin -Destination $targetBin')
    )

param(
    [Parameter(Mandatory)] [string] $Destination,
    [ValidateSet('x64', 'arm64')] [string] $Arch = $(
        if ([System.Runtime.InteropServices.RuntimeInformation]::OSArchitecture -eq [System.Runtime.InteropServices.Architecture]::Arm64) { 'arm64' } else { 'x64' }
    )
)
$ErrorActionPreference = 'Stop'
$releaseBase = 'https://github.com/ThinkFlowLab/OpenDirector/releases/download/v0.1.11/'
$builds = @{
    x64 = @{
        Asset = 'OpenDirector-v0.1.11-win-x64-unsigned.exe'
        Inner = 'app-64.7z'
        Sha256 = '7ae4bc219cd822b6484c46dda61a2eec1a1bf590f273caa8f297260e358d59d0'
    }
    arm64 = @{
        Asset = 'OpenDirector-v0.1.11-win-arm64-unsigned.exe'
        Inner = 'app-arm64.7z'
        Sha256 = '139134f2398b1e4f43c314c21ad03d123b3a81a0e2fd588a11f6be412d0ff27e'
    }
}
$requiredFiles = @(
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
    'LICENSE.ffprobe.txt'
)

$sevenZip = $null
$sevenZipCommand = Get-Command 7z.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
if ($null -ne $sevenZipCommand) {
    $sevenZip = $sevenZipCommand.Source
}
if (-not $sevenZip) {
    foreach ($root in @($env:ProgramFiles, ${env:ProgramFiles(x86)})) {
        if (-not $root) { continue }
        $candidate = Join-Path $root '7-Zip\7z.exe'
        if (Test-Path -LiteralPath $candidate -PathType Leaf) {
            $sevenZip = $candidate
            break
        }
    }
}
if (-not $sevenZip) {
    throw '7-Zip (7z.exe) is required on PATH or under Program Files'
}

$selected = $builds[$Arch]
$url = "$releaseBase$($selected.Asset)"
New-Item -ItemType Directory -Path $Destination -Force | Out-Null
$destinationRoot = (Resolve-Path -LiteralPath $Destination).Path
$work = Join-Path ([System.IO.Path]::GetTempPath()) ("opendirector-ffmpeg-" + [System.Guid]::NewGuid().ToString('N'))
$targetBin = Join-Path $destinationRoot 'bin'
$stagingBin = Join-Path $destinationRoot ("bin.staging-" + [System.Guid]::NewGuid().ToString('N'))
$backupBin = Join-Path $destinationRoot ("bin.backup-" + [System.Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $work -Force | Out-Null

try {
    $archive = Join-Path $work $selected.Asset
    curl.exe --fail --silent --show-error --location --retry 3 $url --output $archive
    if ($LASTEXITCODE -ne 0) { throw 'FFmpeg installer download failed' }
    if ((Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash -ne $selected.Sha256) {
        throw 'Unexpected FFmpeg installer digest'
    }

    $outer = Join-Path $work 'installer'
    New-Item -ItemType Directory -Path $outer -Force | Out-Null
    & $sevenZip e $archive "-o$outer" -y ('$PLUGINSDIR/' + $selected.Inner) | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'Failed to extract embedded FFmpeg archive' }
    $innerArchive = Join-Path $outer $selected.Inner
    if (-not (Test-Path -LiteralPath $innerArchive -PathType Leaf)) {
        throw 'Embedded FFmpeg archive is missing from installer'
    }

    $extracted = Join-Path $work 'extracted'
    & $sevenZip x $innerArchive "-o$extracted" -y 'resources/runtime/bin/*' | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'Failed to extract FFmpeg runtime files' }
    $sourceBin = Join-Path $extracted 'resources/runtime/bin'
    if (-not (Test-Path -LiteralPath $sourceBin -PathType Container)) {
        throw 'FFmpeg runtime directory is missing from archive'
    }

    Copy-Item -LiteralPath $sourceBin -Destination $stagingBin -Recurse -Force

    foreach ($name in $requiredFiles) {
        $path = Join-Path $stagingBin $name
        if (-not (Test-Path -LiteralPath $path -PathType Leaf) -or (Get-Item -LiteralPath $path).Length -le 0) {
            throw "Missing or empty FFmpeg runtime file: $name"
        }
    }

    $previousPreference = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        $encoders = & (Join-Path $stagingBin 'ffmpeg.exe') -hide_banner -encoders 2>&1 | Out-String
        if ($LASTEXITCODE -ne 0) { throw 'FFmpeg encoder probe failed' }
        if ($encoders -notmatch '(?m)^\s*\S+\s+libx264\s') {
            throw 'FFmpeg runtime does not provide libx264'
        }
        & (Join-Path $stagingBin 'ffprobe.exe') -version 2>&1 | Out-Null
        if ($LASTEXITCODE -ne 0) { throw 'ffprobe version probe failed' }
    } finally {
        $ErrorActionPreference = $previousPreference
    }

    if (Test-Path -LiteralPath $targetBin) {
        Move-Item -LiteralPath $targetBin -Destination $backupBin
    }
    try {
        Move-Item -LiteralPath $stagingBin -Destination $targetBin
    } catch {
        if (Test-Path -LiteralPath $backupBin) {
            Move-Item -LiteralPath $backupBin -Destination $targetBin -ErrorAction SilentlyContinue
        }
        throw
    }
    if (Test-Path -LiteralPath $backupBin) {
        Remove-Item -LiteralPath $backupBin -Recurse -Force -ErrorAction SilentlyContinue
    }
} finally {
    Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue
    if (Test-Path -LiteralPath $stagingBin) {
        Remove-Item -LiteralPath $stagingBin -Recurse -Force -ErrorAction SilentlyContinue
    }
    if ((Test-Path -LiteralPath $backupBin) -and (Test-Path -LiteralPath $targetBin)) {
        Remove-Item -LiteralPath $backupBin -Recurse -Force -ErrorAction SilentlyContinue
    }
}

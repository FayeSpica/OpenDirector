#!/bin/bash
set -euo pipefail
scripts=$(cd "$(dirname "$0")" && pwd)
cd "${1:?expected license output directory}"
while read -r _ file; do
  port=${file%%-*}
  version=${file#*-}
  version=${version%%_*}
  case "$port" in
    aom) url="https://aomedia.googlesource.com/aom/+/refs/tags/v$version" ;;
    libvpx) url="https://chromium.googlesource.com/webm/libvpx/+/refs/tags/v$version" ;;
    libopus) url="https://raw.githubusercontent.com/xiph/opus/v$version" ;;
    libvmaf) url="https://raw.githubusercontent.com/Netflix/vmaf/v$version" ;;
    openjpeg) url="https://raw.githubusercontent.com/uclouvain/openjpeg/v$version" ;;
    x264)
      [[ "$version" == 0.165.3222 ]]
      url=https://raw.githubusercontent.com/mirror/x264/b35605ace3ddf7c1a5d67a2eb553f034aef41d55 ;;
    *) continue ;;
  esac
  mkdir -p "$port"
  while read -r _ dest; do
    [[ $dest == "$port/"* ]] || continue
    src="$url/${dest##*/}"
    if [[ "$url" == https://*.googlesource.com/* ]]; then
      curl -fsSL --retry 3 --max-time 45 "$src?format=TEXT" -o "$dest.b64"
      base64 -D -i "$dest.b64" -o "$dest"
      rm "$dest.b64"
    else
      curl -fsSL --retry 3 --max-time 45 "$src" -o "$dest"
    fi
  done < "$scripts/notices.sha256"
done < "$scripts/ports.sha256"
shasum -a 256 -c "$scripts/notices.sha256"

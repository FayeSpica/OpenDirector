#!/usr/bin/env bash
set -euo pipefail

check_media_tools() {
  ffmpeg -version &&
    ffprobe -version &&
    ffmpeg -hide_banner -encoders 2>&1 | grep 'libx264 '
}

prune_cached_archives() {
  local archive filename checksum
  local -a packages=() archives=()
  local -A approved=()
  for archive in "$BROWSER_APT_ARCHIVES"/*.deb; do
    filename=${archive##*/}
    if [[ -f "$archive" && ! -L "$archive" &&
          "$filename" =~ ^([a-z0-9][a-z0-9.+-]*)_[a-zA-Z0-9.+:%~-]+_[a-z0-9-]+\.deb$ ]]; then
      packages+=("${BASH_REMATCH[1]}")
      archives+=("$archive")
    else
      rm -f -- "$archive"
    fi
  done
  if (( ! ${#archives[@]} )); then return; fi

  while read -r filename checksum; do
    approved["$filename:$checksum"]=1
  done < <(
    { apt-cache show "${packages[@]}" 2>/dev/null || true; } |
      awk '
        BEGIN { RS = ""; FS = "\n" }
        {
          package = version = arch = hash = ""
          for (i = 1; i <= NF; i++) {
            if ($i ~ /^Package: /) package = substr($i, 10)
            if ($i ~ /^Version: /) version = substr($i, 10)
            if ($i ~ /^Architecture: /) arch = substr($i, 15)
            if ($i ~ /^SHA256: /) hash = substr($i, 9)
          }
          gsub(/:/, "%3a", version)
          if (package && version && arch && hash) print package "_" version "_" arch ".deb", hash
        }
      '
  )
  for archive in "${archives[@]}"; do
    filename=${archive##*/}
    if ! checksum=$(sha256sum -- "$archive") ||
        [[ ! ${approved[$filename:${checksum%% *}]+present} ]]; then
      rm -f -- "$archive"
    fi
  done
}

if check_media_tools; then
  exit 0
fi

install=(sudo apt-get install --yes --no-install-recommends ffmpeg)
if [[ -n "${BROWSER_APT_ARCHIVES:-}" ]]; then
  [[ ! -L "$BROWSER_APT_ARCHIVES" ]]
  mkdir -p -- "$BROWSER_APT_ARCHIVES"
  shopt -s nullglob
  archives=("$BROWSER_APT_ARCHIVES"/*.deb)
  if (( ${#archives[@]} )) && ! apt-cache show ffmpeg >/dev/null 2>&1; then
    sudo apt-get update
  fi
  prune_cached_archives
  install+=(-o "Dir::Cache::archives=$BROWSER_APT_ARCHIVES" -o APT::Keep-Downloaded-Packages=true)
fi
if ! "${install[@]}"; then
  sudo apt-get update
  if [[ -n "${BROWSER_APT_ARCHIVES:-}" ]]; then prune_cached_archives; fi
  "${install[@]}"
fi
check_media_tools

#!/bin/bash
set -euo pipefail
mkdir -p "${1:?pass a prefix directory}"
prefix=$(cd "$1" && pwd)
export MACOSX_DEPLOYMENT_TARGET=13.0
export PKG_CONFIG_PATH="$prefix/lib/pkgconfig:${PKG_CONFIG_PATH:-}"
export CFLAGS="-O2 -fPIC"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cd "$work"

build() (
  local hash=$1 url=$2 archive=${2##*/}
  shift 2
  curl -fsSL --retry 3 "$url" -o "$archive"
  echo "$hash  $archive" | shasum -a 256 -c -
  tar xf "$archive"
  cd "${archive%.tar.*}"
  mkdir -p "$prefix/share/licenses/${archive%.tar.*}"
  cp COPYING "$prefix/share/licenses/${archive%.tar.*}/"
  # Apple ld no longer accepts this legacy Vorbis 1.3.7 flag.
  if [[ "$archive" == libvorbis-* ]]; then
    sed -i '' 's/ -force_cpusubtype_ALL//g' configure
  fi
  ./configure --prefix="$prefix" --disable-shared --enable-static "$@"
  make -j4
  make install
)

build 78f1179b838d025e9c26e8fef33f8092f65611444ffa1bfc0cfac6a33511a05a \
  https://github.com/libass/libass/releases/download/0.17.4/libass-0.17.4.tar.xz --enable-fontconfig &
ass=$!
build 478ffd68a0f5dde8ef6ca989b7f035b5a0a22c599142e5cd3ff7b03bbebe5f2b \
  https://download.videolan.org/pub/videolan/libbluray/1.3.4/libbluray-1.3.4.tar.bz2 \
  --disable-bdjava-jar --disable-examples --disable-doxygen-doc --without-libxml2 &
bluray=$!
build c4d91be36fc8e54deae7575241e03f4211eb102afb3fc0775fbbc1b740016705 \
  https://downloads.xiph.org/releases/ogg/libogg-1.3.5.tar.xz
build b33cc4934322bcbf6efcbacf49e3ca01aadbea4114ec9589d1b1e9d20f72954b \
  https://downloads.xiph.org/releases/vorbis/libvorbis-1.3.7.tar.xz --disable-docs --disable-examples
build ebdf77a8f5c0a8f7a9e42323844fa09502b34eb1d1fece7b5f54da41fe2122ec \
  https://downloads.xiph.org/releases/theora/libtheora-1.2.0.tar.xz --disable-doc --disable-examples
wait "$ass"
wait "$bluray"

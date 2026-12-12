#!/bin/bash
# Usage: bash build.sh NEW_MEDIA_DIRECTORY. Requires pkg-config, cmake, meson, ninja and Xcode CLT.
set -euo pipefail
[[ $(uname -sm) == 'Darwin arm64' && $# == 1 ]] || exit 2
scripts=$(cd "$(dirname "$0")" && pwd)
mkdir "$1"
output=$(cd "$1" && pwd)
work=$(mktemp -d /tmp/od-ffmpeg.XXXXXXXX)
trap 'rm -rf "$work"' EXIT
cd "$work"
unset PKG_CONFIG_PATH CPATH C_INCLUDE_PATH CPLUS_INCLUDE_PATH LIBRARY_PATH CMAKE_PREFIX_PATH
export MACOSX_DEPLOYMENT_TARGET=13.0
curl -fsSL --retry 3 https://mirrors.tuna.tsinghua.edu.cn/macports/distfiles/ffmpeg/ffmpeg-6.1.1.tar.xz -o source.tar.xz ||
  curl -fsSL --retry 3 https://ffmpeg.org/releases/ffmpeg-6.1.1.tar.xz -o source.tar.xz
echo '8684f4b00f94b85461884c3719382f1261f0d9eb3d59640a1f4ac0873616f968  source.tar.xz' | shasum -a 256 -c -
tar xf source.tar.xz
bash "$scripts/deps.sh"
cp -R licenses "$output/"
cp -R "$scripts/licenses/" "$output/licenses/"
d=$PWD/local
a=$PWD/aux1/prefix
b=$PWD/aux2/prefix
export PKG_CONFIG_LIBDIR="$a/lib/pkgconfig:$b/lib/pkgconfig:$d/lib/pkgconfig"
cd ffmpeg-6.1.1
./configure --prefix="$PWD/out" --arch=arm64 --cc=/usr/bin/clang \
  --disable-static --enable-shared --install-name-dir=@loader_path \
  --disable-debug --disable-doc --disable-ffplay --enable-sdl2 --disable-autodetect \
  --enable-audiotoolbox --enable-avfoundation --enable-appkit --enable-coreimage \
  --enable-videotoolbox --enable-securetransport --enable-zlib --enable-bzlib --enable-lzma \
  --enable-iconv --enable-gpl --enable-libvmaf --enable-libbluray \
  --enable-libopenjpeg --enable-libopus --enable-libmp3lame --enable-libx264 \
  --enable-libx265 --enable-libvpx --enable-libwebp --enable-libass --enable-libfreetype --enable-fontconfig \
  --enable-libtheora --enable-libvorbis --enable-libsnappy --enable-libaom \
  --enable-libvidstab --enable-libzimg --enable-libsvtav1 --enable-libharfbuzz \
  --enable-libkvazaar --enable-version3 --pkg-config-flags=--static \
  --enable-postproc --enable-neon --enable-runtime-cpudetect \
  --extra-cflags="-I$a/include -I$b/include -I$d/include -Wno-error=incompatible-function-pointer-types" \
  --extra-ldflags="-L$a/lib -L$b/lib -L$d/lib -Wl,-dead_strip" --extra-libs="-lc++ -liconv"
make -j8
make install
cp COPYING.GPLv3 LICENSE.md "$output/licenses/"
cp out/bin/{ffmpeg,ffprobe} "$output/"
for f in out/lib/*.dylib; do
  [[ -L "$f" ]] && continue
  name=$(basename "$f" | cut -d. -f1,2)
  cp "$f" "$output/$name.dylib"
done
for f in "$output"/{*.dylib,ffmpeg,ffprobe}; do
  strip -x "$f"
  codesign --force --sign - "$f"
done
"$output/ffmpeg" -version
"$output/ffprobe" -version

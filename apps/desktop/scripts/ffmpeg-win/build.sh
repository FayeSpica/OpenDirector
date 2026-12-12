#!/bin/bash
# Run in the pinned FFmpeg-Builds win64-gpl-6.1 cross toolchain.
set -euo pipefail
cd /tmp
source_tree() {
  mkdir "$1"
  curl -fsSL --retry 3 "https://codeload.github.com/$2/tar.gz/$3" | tar xz -C "$1" --strip-components=1
}

source_tree ffmpeg FFmpeg/FFmpeg fefdb609d0d7b84aea06cb0874c3cbf24f7f2b56
source_tree svt AOMediaCodec/SVT-AV1 59645eea34e2815b627b8293aa3af254eddd0d69
source_tree zvbi zapping-vbi/zvbi 3785481f51f41a49e28f2b7f6fd5bd9187d24ae1
source_tree x265 Multicorewareinc/x265 e9b88125dc21393b3fd8d68e98083bdfb89778a8
jobs=$(nproc)
# The current 6.1 image omits these two codecs. Restore both before configure.
(
  cd zvbi
  ./autogen.sh
  ./configure --host="$FFBUILD_TOOLCHAIN" --prefix="$FFBUILD_PREFIX" --disable-shared --enable-static \
    --without-doxygen --without-x --disable-dvb --disable-bktr --disable-nls --disable-proxy
  make -C src -j"$jobs"
  make -C src install
  make SUBDIRS=. install
)
cmake -S svt -B svt/build -DCMAKE_TOOLCHAIN_FILE="$FFBUILD_CMAKE_TOOLCHAIN" \
  -DCMAKE_INSTALL_PREFIX="$FFBUILD_PREFIX" -DCMAKE_BUILD_TYPE=MinSizeRel -DCMAKE_POLICY_VERSION_MINIMUM=3.5 \
  -DBUILD_SHARED_LIBS=OFF -DBUILD_TESTING=OFF -DBUILD_APPS=OFF -DSVT_AV1_LTO=OFF
cmake --build svt/build -j "$jobs"
cmake --install svt/build

# Link to the exact multibit DLL provided by the pinned pillow-heif wheel.
# FFmpeg uses the versioned API table, not the private static x265 archive.
cp x265/source/x265.h "$FFBUILD_PREFIX/include/"
printf '#define X265_BUILD 217\n' > "$FFBUILD_PREFIX/include/x265_config.h"
printf 'EXPORTS\nx265_api_get_217\n' > x265.def
"$DLLTOOL" -d x265.def -D libx265-217-276e7d75772a32bd086b54d54e01fd11.dll -l "$FFBUILD_PREFIX/lib/libodx265.a"
sed -i 's/-lx265/-lodx265/g' "$FFBUILD_PREFIX/lib/pkgconfig/x265.pc"
cd ffmpeg
flags=${FF_CONFIGURE/--disable-libzvbi/--enable-libzvbi}
flags=${flags/--disable-libsvtav1/--enable-libsvtav1}
# Keep the original decoders and protocol surface.
flags=${flags/--enable-librsvg/}
flags=${flags/--enable-lcms2/}
flags=${flags/--enable-libsnappy/}
./configure --prefix=/tmp/stage --pkg-config-flags=--static $FFBUILD_TARGET_FLAGS $flags \
  --enable-shared --disable-static --disable-ffplay --disable-doc --enable-lto=auto \
  --extra-cflags="$FF_CFLAGS -Os -ffunction-sections -fdata-sections" --extra-cxxflags="$FF_CXXFLAGS" \
  --extra-libs="$FF_LIBS" --extra-ldflags="$FF_LDFLAGS -Wl,--gc-sections" \
  --cc="$CC" --cxx="$CXX" --ar="$AR" --ranlib="$RANLIB" --nm="$NM" || { tail -80 ffbuild/config.log; exit 1; }
sed -i -E '/^CFLAGS=/s/-O3/-Os/g' ffbuild/config.mak
make -j"$jobs"
make install
cp /tmp/stage/bin/{ffmpeg.exe,ffprobe.exe,*.dll} /out/
cp COPYING.GPLv3 /out/LICENSE.BtbN.txt
"${FFBUILD_CROSS_PREFIX}objdump" -p /out/avcodec-60.dll | grep 'DLL Name:' | tee /tmp/imports
grep -F 'libx265-217-276e7d75772a32bd086b54d54e01fd11.dll' /tmp/imports
du -sh /out/*

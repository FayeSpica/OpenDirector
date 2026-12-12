#!/bin/bash
# The single-depth archive lacks Main 10 and Main 12. Build all three
# variants into one library so the H.265 encoder keeps its pixel formats.
set -euo pipefail
export MACOSX_DEPLOYMENT_TARGET=13.0
prefix="$PWD/local"
fetch() {
  local file=${1##*/}
  curl -fsSL --retry 3 "https://mirrors.tuna.tsinghua.edu.cn/macports/distfiles/$1" -o "$file"
  echo "$2  $file" | shasum -a 256 -c -
  tar xf "$file"
}
fetch lame/lame-3.100.tar.gz ddfe36cab873794038ae2c1210557ad34857a4b6bdc515785d1da9e175b1da1e
fetch x265/x265_4.2.tar.gz 40b1ea0453e0309f0eba934e0ddf533f8f6295966679e8894e8f1c1c8d5e1210
(
  cd lame-3.100
  ./configure --prefix="$prefix" --disable-shared --disable-frontend --disable-decoder --disable-dependency-tracking
  make -j4
  make install
)
for depth in 12 10 8; do
  flags=(-DHIGH_BIT_DEPTH=ON -DEXPORT_C_API=OFF)
  if [[ $depth == 12 ]]; then flags+=(-DMAIN12=ON); fi
  if [[ $depth == 8 ]]; then flags=(-DEXTRA_LIB="x265_main10.a;x265_main12.a" -DLINKED_10BIT=ON -DLINKED_12BIT=ON); fi
  cmake -S x265_4.2/source -B "x265-$depth" -G Ninja -DCMAKE_POLICY_VERSION_MINIMUM=3.5 -DCMAKE_BUILD_TYPE=Release -DENABLE_SHARED=OFF -DENABLE_CLI=OFF "${flags[@]}"
  ninja -C "x265-$depth" -j5
done
/usr/bin/libtool -static -o local/lib/libx265.a x265-{8,10,12}/libx265.a
cp x265_4.2/source/x265.h x265-8/x265_config.h local/include/
sed "s|^prefix=.*|prefix=$prefix|" x265-8/x265.pc > local/lib/pkgconfig/x265.pc
mkdir -p licenses/{x265,lame}
cp x265_4.2/COPYING licenses/x265/
cp lame-3.100/{COPYING,LICENSE} licenses/lame/

#!/bin/bash
set -euo pipefail
mkdir -p "${1:?pass a prefix directory}"
prefix=$(cd "$1" && pwd)
export MACOSX_DEPLOYMENT_TARGET=13.0
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cd "$work"

fetch() {
  local name=$1 sha=$2 url=$3
  curl -fsSL --retry 3 "$url" -o "$name.tar"
  echo "$sha  $name.tar" | shasum -a 256 -c -
  mkdir "$name"
  tar xf "$name.tar" -C "$name" --strip-components 1
  mkdir -p "$prefix/share/licenses/$name"
  for license in "$name"/COPYING "$name"/LICENSE*; do
    if [[ -f "$license" ]]; then cp "$license" "$prefix/share/licenses/$name/"; fi
  done
}

fetch snappy 90f74bc1fbf78a6c56b3c4a082a05103b3a56bb17bca1a27e052ea11723292dc https://github.com/google/snappy/archive/refs/tags/1.2.2.tar.gz
fetch vidstab 9001b6df73933555e56deac19a0f225aae152abbc0e97dc70034814a1943f3d4 https://github.com/georgmartius/vid.stab/archive/refs/tags/v1.1.1.tar.gz
fetch zimg a9a0226bf85e0d83c41a8ebe4e3e690e1348682f6a2a7838f1b8cbff1b799bcf https://github.com/sekrit-twc/zimg/archive/refs/tags/release-3.0.5.tar.gz
fetch kvazaar ca30575026d2f1a1201af4b94697bb0fcd05913388008631dc3332bae94122bd https://github.com/ultravideo/kvazaar/releases/download/v2.3.1/kvazaar-2.3.1.tar.xz
fetch svt 5be046efd5d5a5012e919249ee9e5791c9957f79f9d006d697882f02ad014f56 https://gitlab.com/AOMediaCodec/SVT-AV1/-/archive/v1.8.0/SVT-AV1-v1.8.0.tar.gz

cmake_static() {
  local name=$1
  shift
  cmake -S "$name" -B "$name-build" -G Ninja \
    -DCMAKE_POLICY_VERSION_MINIMUM=3.5 -DCMAKE_BUILD_TYPE=Release \
    -DCMAKE_INSTALL_PREFIX="$prefix" -DBUILD_SHARED_LIBS=OFF "$@"
  cmake --build "$name-build" -j4
  cmake --install "$name-build"
}
cmake_static snappy -DSNAPPY_BUILD_BENCHMARKS=OFF -DSNAPPY_BUILD_TESTS=OFF
cmake_static vidstab -DUSE_OMP=OFF
(cd kvazaar && ./configure --disable-shared --enable-static --prefix="$prefix" && make -j4 && make install)
cmake_static svt -DBUILD_APPS=OFF -DBUILD_DEC=OFF -DEXCLUDE_HASH=ON
# The zimg tag lacks a generated configure script. Build its portable and ARM sources.
cat > zimg/CMakeLists.txt <<'CMAKE'
cmake_minimum_required(VERSION 3.10)
project(zimg VERSION 3.0.5 LANGUAGES CXX)
file(GLOB_RECURSE sources src/zimg/*.cpp)
list(FILTER sources EXCLUDE REGEX "/x86/")
add_library(zimg STATIC ${sources})
target_compile_definitions(zimg PRIVATE ZIMG_ARM)
target_include_directories(zimg PRIVATE src/zimg)
target_compile_features(zimg PRIVATE cxx_std_14)
install(TARGETS zimg ARCHIVE DESTINATION lib)
install(FILES src/zimg/api/zimg.h DESTINATION include)
set(prefix "${CMAKE_INSTALL_PREFIX}")
set(exec_prefix "${prefix}")
set(libdir "${prefix}/lib")
set(includedir "${prefix}/include")
set(VERSION "${PROJECT_VERSION}")
set(STL_LIBS "-lc++")
configure_file(zimg.pc.in zimg.pc @ONLY)
install(FILES "${CMAKE_CURRENT_BINARY_DIR}/zimg.pc" DESTINATION lib/pkgconfig)
CMAKE
cmake_static zimg

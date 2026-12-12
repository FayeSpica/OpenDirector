#!/bin/bash
# Run from an empty build directory on Apple Silicon.
set -euo pipefail
scripts=$(cd "$(dirname "$0")" && pwd)
prefix="$PWD/local"
unset PKG_CONFIG_PATH CPATH C_INCLUDE_PATH CPLUS_INCLUDE_PATH LIBRARY_PATH CMAKE_PREFIX_PATH
export MACOSX_DEPLOYMENT_TARGET=13.0
export PKG_CONFIG_LIBDIR="$prefix/lib/pkgconfig"
mkdir -p "$prefix/lib/pkgconfig" "$prefix/include" licenses

# MacPorts ships arm64 archives built for Darwin 22 (macOS 13).
download() {
  local hash=$1 path=$2 file=${2##*/}
  curl -fsSL --retry 2 --connect-timeout 10 "https://mirrors.tuna.tsinghua.edu.cn/macports/$path" -o "$file" ||
    curl -fsSL --retry 3 "https://${path%%/*}.macports.org/${path#*/}" -o "$file"
  echo "$hash  $file" | shasum -a 256 -c -
}

bash "$scripts/aux2.sh" "$PWD/aux2/prefix" &
aux2=$!
while read -r hash file; do
  port=${file%%-*}
  download "$hash" "packages/$port/$file"
  mkdir -p "ports/$port" "licenses/$port"
  tar xf "$file" -C "ports/$port"
  root="ports/$port/opt/local"
  cp -R "$root/include/" "$prefix/include/"
  cp -L "$root"/lib/*.a "$prefix/lib/"
  for pc in "$root"/lib/pkgconfig/*.pc; do
    sed "s|/opt/local|$prefix|g" "$pc" > "$prefix/lib/pkgconfig/${pc##*/}"
  done
  find "$root" -type f \( -iname 'license*' -o -iname 'copying*' -o -iname 'patents*' \) \
    -exec cp {} "licenses/$port/" \;
done < "$scripts/ports.sha256"
bash "$scripts/encoders.sh"

# SDK zlib has no .pc file in this isolated search path. libpng already specifies -lz.
sed -i '' '/^Requires.private: zlib$/d' "$prefix"/lib/pkgconfig/libpng*.pc
download 0550350666d427c74daeb85d5ac7bb353acba5f76956395995311a9c6f063289 distfiles/freetype/freetype-2.13.3.tar.xz
download 620e3468faec2ea8685d32c46a58469b850ef63040b3565cde05959825b48227 distfiles/harfbuzz/harfbuzz-10.2.0.tar.xz
download 9f5cae93f4fffc1fbc05ae99cdfc708cd60dfd6612ffc0512827025c026fa541 distfiles/fontconfig/fontconfig-2.17.1.tar.xz
for font in freetype-2.13.3 harfbuzz-10.2.0 fontconfig-2.17.1; do
  tar xf "$font.tar.xz"
  mkdir "licenses/$font"
  if [[ $font == freetype-* ]]; then
    cp "$font/LICENSE.TXT" "$font/docs/FTL.TXT" "$font/docs/GPLv2.TXT" "licenses/$font/"
  else
    cp "$font/COPYING" "licenses/$font/"
  fi
done

export CFLAGS="-Os -I$prefix/include" CXXFLAGS="-Os -I$prefix/include" LDFLAGS="-L$prefix/lib"
(
  cd freetype-2.13.3
  ./configure --prefix="$prefix" --disable-shared --with-zlib=yes --with-bzip2=yes \
    --with-harfbuzz=no --with-brotli=no --with-png=yes \
    LIBPNG_CFLAGS="-I$prefix/include" LIBPNG_LIBS="-L$prefix/lib -lpng16 -lz"
  make -j6
  make install
)
(
  cd harfbuzz-10.2.0
  meson setup out --prefix="$prefix" --default-library=static --buildtype=minsize \
    -Dglib=disabled -Dgobject=disabled -Dicu=disabled -Dgraphite2=disabled \
    -Dtests=disabled -Ddocs=disabled -Dutilities=disabled -Dfreetype=enabled
  ninja -C out -j5 install
) &
harfbuzz=$!
(
  cd fontconfig-2.17.1
  ./configure --prefix="$prefix" --disable-shared --disable-docs --disable-nls \
    --disable-cache-build --with-default-fonts=/System/Library/Fonts --with-add-fonts=/Library/Fonts
  make -j4
  make install
)
wait "$harfbuzz"
bash "$scripts/aux1.sh" "$PWD/aux1/prefix"
wait "$aux2"
cp -R aux1/prefix/share/licenses/ aux2/prefix/share/licenses/ licenses/

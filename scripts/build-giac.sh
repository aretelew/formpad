#!/bin/bash
# Builds Giac, the computer algebra system behind solve(), to WebAssembly and
# copies it into public/giac/<hash>/, writing that folder's path to
# lib/giac/engineUrl.ts.
#
# Giac is GPL-3.0-or-later; its source is GeoGebra's mirror,
# https://github.com/geogebra/giac. The compiler flags are those of that
# repository's build.gradle (emccCompileWasm, emccGiacJsWasm), linked here as
# an ES module.
#
# Needs, in GIAC_SRC (default lab/giac-build):
#   git clone --depth 1 https://github.com/geogebra/giac.git lab/giac-build
#   git clone --depth 1 https://github.com/emscripten-core/emsdk.git lab/giac-build/emsdk
#   (cd lab/giac-build/emsdk && ./emsdk install 4.0.7 && ./emsdk activate 4.0.7)
# emsdk needs Python 3.10 or newer: set EMSDK_PYTHON if python3 is older.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SRC="${GIAC_SRC:-$ROOT/lab/giac-build}"
EMCC="$SRC/emsdk/upstream/emscripten/emcc"
OBJ="$SRC/build/objs/giac-wasm.js"
OUT="$SRC/build/binaries/formpad"
[ -x "$EMCC" ] || { echo "No emcc at $EMCC: see the comment at the top of $0." >&2; exit 1; }
mkdir -p "$OBJ" "$OUT"
cd "$SRC"

# An object is rebuilt when its source is newer, or any header, or this
# script, which holds the flags.
NEWEST_SHARED=$(ls -t src/giac/headers/* "$ROOT/scripts/build-giac.sh" | head -1)

compile() {
  local f=$1 b
  b=$(basename "$f" .cc)
  [ -f "$OBJ/$b.o" ] && [ "$OBJ/$b.o" -nt "$f" ] && [ "$OBJ/$b.o" -nt "$NEWEST_SHARED" ] && return 0
  "$EMCC" -DIN_GIAC -DGIAC_GENERIC_CONSTANTS -DHAVE_CONFIG_H -fwasm-exceptions \
    '-DVERSION="1.2.4-SNAPSHOT"' -Dgammaf=tgammaf -s ALLOW_MEMORY_GROWTH=1 \
    -s WASM=1 -s NO_EXIT_RUNTIME=1 -s PRECISE_I64_MATH=1 -Oz -DHAVE_UNISTD_H \
    -DGIAC_GGB -DTIMEOUT -DEMCC2 -Isrc/giac/headers -c "$f" -o "$OBJ/$b.o" 2> "$OBJ/$b.log" \
    || { echo "Failed to compile $b:" >&2; tail -20 "$OBJ/$b.log" >&2; return 1; }
  echo "compiled $b"
}
export -f compile
export EMCC OBJ NEWEST_SHARED
ls src/giac/cpp/*.cc | xargs -P "$(sysctl -n hw.ncpu 2>/dev/null || nproc)" -I{} bash -c 'compile {}'

"$EMCC" "$OBJ"/*.o src/giac.js/prebuilt/libmpfr.a src/giac.js/prebuilt/libgmp.a \
  --js-library src/giac.js/js/time.js -DGIAC_GGB -Oz -fwasm-exceptions \
  -s "EXPORTED_FUNCTIONS=['_caseval']" -s "EXPORTED_RUNTIME_METHODS=['cwrap']" \
  -s ALLOW_MEMORY_GROWTH=1 -s INITIAL_MEMORY=67108864 \
  -s MODULARIZE=1 -s EXPORT_ES6=1 -s EXPORT_NAME=createGiac -s ENVIRONMENT=web,worker,node \
  -o "$OUT/giac.mjs"

# A folder per build, so browsers can cache its files forever.
HASH=$(cat "$OUT/giac.mjs" "$OUT/giac.wasm" | shasum | cut -c1-10)
rm -rf "$ROOT/public/giac"
mkdir -p "$ROOT/public/giac/$HASH"
cp "$OUT/giac.mjs" "$OUT/giac.wasm" "$ROOT/public/giac/$HASH/"
COMMIT=$(git -C "$SRC" rev-parse HEAD 2>/dev/null || echo unknown)
cat > "$ROOT/public/giac/$HASH/SOURCE.txt" <<EOF
Giac, a free computer algebra system, built to WebAssembly by scripts/build-giac.sh.
(c) B. Parisse, R. De Graeve and contributors. License: GPL-3.0-or-later.
Source: https://github.com/geogebra/giac at commit $COMMIT
EOF
cat > "$ROOT/lib/giac/engineUrl.ts" <<EOF
// Written by scripts/build-giac.sh: the folder in public/ holding this build of Giac.
export const GIAC_ENGINE_DIR = '/giac/$HASH/';
EOF
echo "Giac is in public/giac/$HASH/"

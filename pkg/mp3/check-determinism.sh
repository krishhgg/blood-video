#!/usr/bin/env bash
# Compiles the decoder as package.blood does, for this machine, and fails if
# 1. it contains a fused multiply-add, which rounds differently from separate steps, or
# 2. it uses a system function that is not on the list below. None of them does arithmetic.
set -euo pipefail
cd "$(dirname "$0")"
allowed='memcpy memmove memset memcmp bzero __memcpy_chk __memmove_chk __memset_chk __stack_chk_fail __stack_chk_guard __chkstk_darwin'

out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
flags=$(grep 'c_flags: \[.*\]' package.blood | grep -o '"[^"]*"' | tr -d '"' | tr '\n' ' ')
[ -n "$flags" ]
clang $flags -Ivendor/minimp3 -S -o "$out/mp3.s" c/mp3.c
clang -c -o "$out/mp3.o" "$out/mp3.s"

failed=0
# arm64 fmadd and fmla (also `fmla.2d`), x86-64 vfmadd.
if grep -nE '^[[:space:]]*(fn?m(add|sub)|fml[as]|vfn?m(add|sub)[0-9a-z]*)[.[:space:]]' "$out/mp3.s"; then
    echo "fused multiply-add found" >&2
    failed=1
fi
# macOS puts one underscore before every C name.
prefix=''
[ "$(uname -s)" = Darwin ] && prefix=_
nm -P "$out/mp3.o" | awk -v prefix="$prefix" '$2 == "U" { name = $1; if (prefix != "" && index(name, prefix) == 1) name = substr(name, 2); print name }' >"$out/used"
unknown=$(grep -vxF "$(printf '%s\n' $allowed)" "$out/used" || true)
if [ -n "$unknown" ]; then
    echo "system functions that are not on the list:" $unknown >&2
    failed=1
fi
[ "$failed" = 0 ] && echo "no fused multiply-add, $(wc -l <"$out/used" | tr -d ' ') known system functions"
exit "$failed"

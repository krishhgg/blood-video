#!/usr/bin/env bash
# Fails if any engine C file compiles to a fused multiply-add on arm64, which would
# make results differ from x86-64. Needs clang with the AArch64 target.
set -euo pipefail
cd "$(dirname "$0")"

check_one() {
    local asm
    asm=$(clang --target=aarch64-linux-gnu -std=c11 -D_GNU_SOURCE -O2 -w -S -o - "$1") || return 1
    if grep -qE '^\s*f(n?madd|n?msub|mla|mls)\s' <<<"$asm"; then
        echo "fused multiply-add in $1" >&2
        return 1
    fi
}
export -f check_one

printf '%s\0' c/engine.c c/dtoa.c vendor/fdlibm/*.c | xargs -0 -n1 -P4 bash -c 'check_one "$0"'
echo "no fused multiply-add"

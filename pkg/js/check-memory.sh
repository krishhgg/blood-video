#!/usr/bin/env bash
# Runs fixtures/host-check.c under the address, leak and undefined behaviour sanitizers. For Linux: Apple's Clang has
# no leak sanitizer. Needs Clang's runtime libraries.
set -euo pipefail
cd "$(dirname "$0")"
export CC=${BLOOD_CC:-clang}
out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
sanitize="-fsanitize=address,undefined -fno-sanitize-recover=all -fno-omit-frame-pointer -g"
flags="$(sed -n '/c_flags: \[/,/\]/p' package.blood | grep -o '"[^"]*"' | tr -d '"' | tr '\n' ' ') $sanitize"
export out flags sanitize
compile() { "$CC" $flags -c -o "$out/${1//\//_}.o" "$1"; }
export -f compile
sed -n '/c_sources: \[/,/\]/p' package.blood | grep -o '"[^"]*"' | tr -d '"' | xargs -n1 -P4 bash -c 'compile "$0"'
export ASAN_OPTIONS=detect_leaks=1

# First prove that this setup finds a leak at all.
echo 'int main(void) { *(void *volatile *)__builtin_alloca(8) = __builtin_malloc(9); return 0; }' >"$out/leak.c"
"$CC" $sanitize -o "$out/leak" "$out/leak.c"
if "$out/leak" 2>"$out/leak.txt" || ! grep -q "detected memory leaks" "$out/leak.txt"; then
    echo "the leak sanitizer does not work here" >&2
    exit 1
fi
"$CC" $sanitize -Wl,--wrap=malloc,--wrap=calloc,--wrap=realloc,--wrap=JS_WriteObject -o "$out/host-check" fixtures/host-check.c "$out"/*.o \
    -lm -pthread
"$out/host-check"
bundles=$(sed -n '/BUNDLES\[\] = {/,/^};/p' fixtures/host-check.c | grep -c '^    "')
seq 0 $((bundles - 1)) | xargs -n1 -P4 "$out/host-check"

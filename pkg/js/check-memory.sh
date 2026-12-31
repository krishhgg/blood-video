#!/usr/bin/env bash
# Runs fixtures/host-check.c under the address, leak and undefined behaviour sanitizers, and fixtures/cache-check.c and
# fixtures/desk-check.c under these and the thread sanitizer. For Linux: Apple's Clang has no leak sanitizer. Needs Clang's runtime libraries.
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
compile_all() {
    sed -n '/c_sources: \[/,/\]/p' package.blood | grep -o '"[^"]*"' | tr -d '"' | xargs -n1 -P4 bash -c 'compile "$0"'
}
compile_all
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
"$CC" $sanitize -o "$out/cache-check" fixtures/cache-check.c "$out"/*.o -lm -pthread
"$out/cache-check"
"$CC" $sanitize -o "$out/desk-check" fixtures/desk-check.c "$out"/*.o -lm -pthread
"$out/desk-check"
bundles=$(sed -n '/BUNDLES\[\] = {/,/^};/p' fixtures/host-check.c | grep -c '^    "')
seq 0 $((bundles - 1)) | xargs -n1 -P4 "$out/host-check"

# Again, now for threads that use the same memory without a lock. First prove that this is found at all.
flags="${flags/"$sanitize"/-fsanitize=thread -g}"
cat >"$out/race.c" <<'C'
#include <pthread.h>
volatile int n;
void *add(void *p) { for (int i = 0; i < 100000; i++) n++; return p; } /* the sanitizer can miss a race that happens once */
int main(void) { pthread_t t; pthread_create(&t, 0, add, 0); add(0); pthread_join(t, 0); return 0; }
C
"$CC" -fsanitize=thread -g -o "$out/race" "$out/race.c" -pthread
if "$out/race" 2>"$out/race.txt" || ! grep -q "data race" "$out/race.txt"; then
    echo "the thread sanitizer does not work here" >&2
    exit 1
fi
compile_all # over the objects from before
"$CC" -fsanitize=thread -g -o "$out/cache-check" fixtures/cache-check.c "$out"/*.o -lm -pthread
"$out/cache-check"
"$CC" -fsanitize=thread -g -o "$out/desk-check" fixtures/desk-check.c "$out"/*.o -lm -pthread
"$out/desk-check"

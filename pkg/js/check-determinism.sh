#!/usr/bin/env bash
# Compiles the engine's C files as package.blood does, for this machine, and fails if
# 1. one contains a fused multiply-add, which rounds differently from separate steps, or
# 2. together they use a system function that is not on the list below, or
# 3. our scalbn is not exact.
# Before you add a function here, make sure that it cannot change a result, or that a standard allows one result only
# for every input, subnormal ones too. Add the second kind to fixtures/math-sweep.js, because systems have bugs.
set -euo pipefail
cd "$(dirname "$0")"

# Operations of IEEE 754: sqrt, abs, and rounding to a whole number. lrint follows the rounding mode, which nothing
# here changes. Only the memory statistics use round.
exact='sqrt fabs floor ceil trunc round lrint'
# The C standard requires the exact value: C11 F.10.7.1, F.10.3.12 and F.10.3.4.
# scalbn is not here. F.10.3.13 leaves results that underflow open, and macOS rounds some of them twice.
exact+=' fmod modf frexp'
memory='malloc calloc realloc free malloc_usable_size malloc_size
    malloc_trim memcpy memmove memset memcmp memchr bcmp bzero strlen strcmp strchr strrchr strstr
    __memcpy_chk __memmove_chk __memset_chk memset_pattern16'
# Debug dumps and error messages. Numbers in JavaScript strings come from QuickJS's own dtoa.c.
text='printf fprintf vfprintf snprintf vsnprintf puts putc fputc putchar fwrite stdout stderr __stdoutp __stderrp
    __snprintf_chk __vsnprintf_chk'
failure='abort __assert_fail __assert_rtn __errno_location __error __stack_chk_fail __stack_chk_guard __chkstk_darwin'
# The host supplies the clocks, the UTC offset and the random bytes, so these stay unused.
replaced='clock_gettime gettimeofday mach_absolute_time mach_timebase_info localtime_r
    syscall open read close arc4random_buf'
# Atomics.wait, the size of the thread's stack, and the wait at a desk (c/desk.c). What wakes a thread there changes no answer.
threads='pthread_once pthread_mutex_init pthread_mutex_lock pthread_mutex_unlock pthread_mutex_destroy
    pthread_cond_init pthread_cond_signal pthread_cond_broadcast pthread_cond_wait pthread_cond_timedwait pthread_cond_destroy
    pthread_cond_timedwait_relative_np pthread_condattr_init pthread_condattr_setclock pthread_condattr_destroy
    pthread_self pthread_getattr_np pthread_attr_getstack pthread_attr_destroy
    pthread_get_stackaddr_np pthread_get_stacksize_np'
# The compiler's own long double steps, for one line of e_hypot.c. Its result is always NaN, or is thrown away.
compiler='__addtf3 __subtf3 __extenddftf2 __trunctfdf2'
allowed="$exact $memory $text $failure $replaced $threads $compiler"

out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
# The quoted strings of one list in package.blood.
list() { sed -n "/$1: \[/,/\]/p" package.blood | grep -o '"[^"]*"' | tr -d '"'; }
flags=$(list c_flags | tr '\n' ' ')
sources=$(list c_sources)
[ -n "$flags" ] && [ -n "$sources" ]
export out flags

compile() {
    local name="$out/${1//\//_}"
    clang $flags -S -o "$name.s" "$1"
    clang -c -o "$name.o" "$name.s"
}
export -f compile
xargs -n1 -P4 bash -c 'set -e; compile "$0"' <<<"$sources"

failed=0
# arm64 fmadd and fmla (also `fmla.2d`), x86-64 vfmadd.
if grep -nE '^[[:space:]]*(fn?m(add|sub)|fml[as]|vfn?m(add|sub)[0-9a-z]*)[.[:space:]]' "$out"/*.s; then
    echo "fused multiply-add found" >&2
    failed=1
fi

# macOS puts one underscore before every C name.
prefix=''
[ "$(uname -s)" = Darwin ] && prefix=_
for object in "$out"/*.o; do nm -P "$object"; done |
    awk -v prefix="$prefix" '
        { name = $1; if (prefix != "" && index(name, prefix) == 1) name = substr(name, 2) }
        $2 == "U" || $2 == "w" || $2 == "v" { used[name]; next }
        { defined[name] }
        END { for (name in used) if (!(name in defined)) print name }' | sort >"$out/used"
[ -s "$out/used" ]
# __aarch64_*: the compiler's atomic operations.
unknown=$(grep -v '^__aarch64_' "$out/used" | grep -vxF "$(printf '%s\n' $allowed)" || true)
if [ -n "$unknown" ]; then
    echo "system functions that are not on the list:" >&2
    for name in $unknown; do echo "  $name"; done >&2
    failed=1
fi
clang $flags -o "$out/scalbn-check" fixtures/scalbn-check.c "$out/c_scalbn.c.o"
"$out/scalbn-check" || failed=1

[ "$failed" = 0 ] && echo "$(wc -l <<<"$sources" | tr -d ' ') files: no fused multiply-add, $(wc -l <"$out/used" | tr -d ' ') known system functions"
exit "$failed"

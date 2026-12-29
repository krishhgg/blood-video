#!/usr/bin/env bash
# profile.sh BUNDLE COMPOSITION [FRAMES]: where the time of a frame goes in the native engine. See ../README.md.
# Runs the bundle once for the frame times and, at the same time, once with the sampler for the parts.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
bundle=$(cd "$(dirname "$1")" && pwd)/$(basename "$1")
frames=${3:-300}
export CC=${BLOOD_CC:-clang}
out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
export out
cd "$here/../../../pkg/js"
# The flags of the package, and frame pointers so that the sampler can read the C stack.
flags="$(sed -n '/c_flags: \[/,/\]/p' package.blood | grep -o '"[^"]*"' | tr -d '"' | tr '\n' ' ') -g1 -fno-omit-frame-pointer -mno-omit-leaf-frame-pointer ${PROFILE_CFLAGS:-}"
[[ $(uname) == Darwin ]] && flags="$flags -D_DARWIN_C_SOURCE"
export flags
compile() { "$CC" $flags -Ic -c -o "$out/${1//\//_}.o" "$1"; }
export -f compile
{ sed -n '/c_sources: \[/,/\]/p' package.blood | grep -o '"[^"]*"' | tr -d '"' | grep -v '^c/engine.c$'; echo "$here/profile.c"; } |
    xargs -n1 -P4 bash -c 'compile "$0"'
"$CC" ${PROFILE_CFLAGS:-} -o "$out/profile" "$out"/*.o -lm -pthread
"$out/profile" "$bundle" "$2" "$frames" time "$out/time.txt" &
"$out/profile" "$bundle" "$2" "$frames" sample "$out/samples.txt"
wait $!
[[ -n ${PROFILE_KEEP:-} ]] && cp "$out/profile" "$out/time.txt" "$out/samples.txt" "$PROFILE_KEEP/"
python3 "$here/report.py" "$out/profile" "$bundle" "$out/time.txt" "$out/samples.txt"

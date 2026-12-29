#!/usr/bin/env bash
# Measures the scene in the system JavaScriptCore. Needs only macOS and the Xcode command line tools.
# Usage: ./run-jsc.sh [REPEATS] [OUTPUT.jsonl]. Then: node measure.mjs summarize OUTPUT.jsonl
set -euo pipefail
cd "$(dirname "$0")"
repeats=${1:-20}
output=${2:-out/jsc.jsonl}

[ "$(uname -s)" = Darwin ] || { echo "run-jsc.sh needs macOS" >&2; exit 1; }
mkdir -p out "$(dirname "$output")"
clang -O2 -Wall -o out/jsc jsc.c -framework JavaScriptCore

now_ns() { perl -MTime::HiRes=time -e 'printf "%d", time * 1e9'; }
# Processor use by every process, as a percentage of all cores.
busy() { ps -A -o %cpu= | awk -v n="$(sysctl -n hw.ncpu)" '{ s += $1 } END { printf "%.1f", s / n }'; }

echo "$(sysctl -n machdep.cpu.brand_string), $(sysctl -n hw.ncpu) cores, macOS $(sw_vers -productVersion)" >&2
: >"$output"
for ((run = 1; run <= repeats; run++)); do
    for config in "split 1" "split 4" "split 8" "split 16" "jump 150" "jump 1"; do
        read -r mode count <<<"$config"
        before=$(busy)
        start=$(now_ns)
        report=$(out/jsc "$mode" bundles/scene500.js "$count")
        wall=$(($(now_ns) - start))
        printf '{"engine":"jsc source","mode":"%s","count":%s,"run":%d,"busy_before_pct":%s,"load1":%s,"process_ns":%s,"report":%s}\n' \
            "$mode" "$count" "$run" "$before" "$(sysctl -n vm.loadavg | awk '{ print $2 }')" "$wall" "$report" >>"$output"
    done
done
echo "wrote $output" >&2

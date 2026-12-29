#!/usr/bin/env bash
# Run the tests tagged "hardware" and say how many ran and how many skipped themselves, and why.
# Skips do not fail this script. A failed test does, and so does finding no such test.
set -euo pipefail

status=0
output=$(blood test --tag hardware 2>&1) || status=$?
printf '%s\n' "$output"

total=$(printf '%s\n' "$output" | grep -E '(^| )executed=[0-9]+ ' | tail -n 1 || true)
number() { printf '%s\n' "$total" | sed -nE "s/.*(^| )$1=([0-9]+).*/\2/p"; }
executed=$(number executed) skipped=$(number skipped)
if [ "${executed:-0}" -eq 0 ] || [ -z "$skipped" ]; then
    echo "Hardware tests: none found"
    exit 1
fi
reasons=$(printf '%s\n' "$output" | sed -nE 's/^ *skip cases=[0-9]+: (SKIPPED: )?/ /p' | sort | uniq -c | sed -E 's/^ *([0-9]+) +/\1 x /' | paste -sd ';' - | sed 's/;/; /g')
echo "Hardware tests: $((executed - skipped)) ran, $skipped skipped${reasons:+ ($reasons)}"
exit "$status"

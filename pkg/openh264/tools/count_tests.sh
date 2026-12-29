#!/usr/bin/env bash
# Runs the tests that need Cisco's OpenH264 library, and says how many ran and how many were skipped.
# With BLOOD_VIDEO_TEST_OPENH264 set, a skipped test is an error.
set -uo pipefail

# Without stored results, because those do not depend on the library.
output=$(BLOOD_NO_VERDICT_CACHE=1 blood test pkg/openh264 --tag openh264 2>&1)
status=$?
printf '%s\n' "$output"

total=$(printf '%s\n' "$output" | grep -E ' passed=[0-9]+ failed=[0-9]+ skipped=[0-9]+' | tail -n 1)
if ! [[ $total =~ \ passed=([0-9]+)\ failed=([0-9]+)\ skipped=([0-9]+) ]]; then
    echo "OpenH264 tests: no result found"
    exit 1
fi
ran=$((BASH_REMATCH[1] + BASH_REMATCH[2])) skipped=${BASH_REMATCH[3]}
line="OpenH264 tests: $ran ran, $skipped skipped"
echo "$line"
if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then echo "$line" >> "$GITHUB_STEP_SUMMARY"; fi
if [ $((ran + skipped)) -eq 0 ]; then exit 1; fi
if [ -n "${BLOOD_VIDEO_TEST_OPENH264:-}" ] && [ "$skipped" -gt 0 ]; then
    echo "The library is there, so no test may be skipped."
    exit 1
fi
exit "$status"

#!/usr/bin/env bash
# Deterministically install pinned Blood toolchain in CI with SHA-256 verification
# on both fresh downloads and restored caches.
set -euo pipefail

ver="${BLOOD_VERSION:-0.0.23}"
cache_dir="${BLOOD_ARCHIVE_CACHE_DIR:-${HOME}/.cache/blood-ci}"
install_base="${RUNNER_TEMP:-${TMPDIR:-/tmp}}"
install_dir="${BLOOD_INSTALL_DIR:-${install_base}/blood-${ver}}"

download_tmp=""
extract_tmp=""

cleanup() {
  local rc=$?
  if [ -n "$extract_tmp" ] && [ -d "${extract_tmp}/install/std-store" ]; then
    find -P "${extract_tmp}/install/std-store" -type d -exec chmod u+w {} + 2>/dev/null || true
  fi
  if [ -n "$extract_tmp" ]; then
    rm -rf "$extract_tmp" || true
  fi
  if [ -n "$download_tmp" ]; then
    rm -rf "$download_tmp" || true
  fi
  return "$rc"
}
trap cleanup EXIT

detect_host() {
  local platform
  platform=$(uname -sm)
  case "$platform" in
    "Darwin arm64") printf '%s\n' "macos-arm64" ;;
    "Linux x86_64") printf '%s\n' "linux-x86_64" ;;
    "Linux aarch64") printf '%s\n' "linux-arm64" ;;
    *)
      printf 'Unsupported host platform for Blood %s: %s\n' "$ver" "$platform" >&2
      exit 1
      ;;
  esac
}

pinned_sha256_for() {
  local target_ver=$1
  local target_host=$2
  case "${target_ver}:${target_host}" in
    "0.0.23:linux-x86_64")
      printf '%s\n' "22bc7b4896607dfc0d69dab91db54416b94367b81646e77d12054f682866ec9a"
      ;;
    "0.0.23:linux-arm64")
      printf '%s\n' "d91624e00ac7560d213b17b6e0e44bd147710971a15a4fbd6985bf6efb506d7e"
      ;;
    "0.0.23:macos-arm64")
      printf '%s\n' "f211878a859e2c230a952092a10b07979783afc18d68ab321f4ea927c3e34355"
      ;;
    *)
      printf 'No pinned SHA-256 configured for Blood %s (%s)\n' "$target_ver" "$target_host" >&2
      exit 1
      ;;
  esac
}

sha256_of_file() {
  local file=$1
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$file" | awk '{print $1}' | tr '[:upper:]' '[:lower:]'
  elif command -v shasum >/dev/null 2>&1; then
    shasum -a 256 "$file" | awk '{print $1}' | tr '[:upper:]' '[:lower:]'
  else
    printf 'Neither sha256sum nor shasum is available on PATH\n' >&2
    exit 1
  fi
}

verify_archive_and_sums() {
  local archive_file=$1
  local sums_file=$2
  local archive_name=$3
  local expected_digest=$4

  [ -f "$archive_file" ] && [ ! -L "$archive_file" ] || return 1
  [ -f "$sums_file" ] && [ ! -L "$sums_file" ] || return 1

  local matched_lines line_count sums_digest actual_digest
  matched_lines=$(
    grep -E '^[0-9a-fA-F]{64}  ' "$sums_file" \
      | awk -v file="$archive_name" 'substr($0, 67) == file { print }' \
      || true
  )
  if [ -z "$matched_lines" ]; then
    return 1
  fi
  line_count=$(printf '%s\n' "$matched_lines" | wc -l | tr -d '[:space:]')
  if [ "$line_count" -ne 1 ]; then
    return 1
  fi

  sums_digest=$(printf '%s\n' "$matched_lines" | awk '{print $1}' | tr '[:upper:]' '[:lower:]')
  if [ "$sums_digest" != "$expected_digest" ]; then
    return 1
  fi

  actual_digest=$(sha256_of_file "$archive_file")
  if [ "$actual_digest" != "$expected_digest" ]; then
    return 1
  fi

  return 0
}

host=$(detect_host)
expected_sha256=$(pinned_sha256_for "$ver" "$host")
archive="blood-${ver}-${host}.tar.gz"
base_url="https://github.com/anomalyco/blood/releases/download/v${ver}"

mkdir -p "$cache_dir" "$install_base"
cached_archive="${cache_dir}/${archive}"
cached_sums="${cache_dir}/SHA256SUMS-${ver}.txt"

if verify_archive_and_sums "$cached_archive" "$cached_sums" "$archive" "$expected_sha256"; then
  printf 'Verified cached Blood %s archive (%s) via SHA-256\n' "$ver" "$host"
else
  if [ -e "$cached_archive" ] || [ -L "$cached_archive" ] || [ -e "$cached_sums" ] || [ -L "$cached_sums" ]; then
    printf 'Cached Blood %s archive failed SHA-256 verification; re-downloading\n' "$ver" >&2
    rm -f "$cached_archive" "$cached_sums"
  fi

  download_tmp=$(mktemp -d "${cache_dir}/.download.XXXXXX")
  curl --proto '=https' --tlsv1.2 -fsSL --retry 3 --retry-delay 2 \
    "${base_url}/${archive}" -o "${download_tmp}/${archive}"
  curl --proto '=https' --tlsv1.2 -fsSL --retry 3 --retry-delay 2 \
    "${base_url}/SHA256SUMS.txt" -o "${download_tmp}/SHA256SUMS.txt"

  if ! verify_archive_and_sums "${download_tmp}/${archive}" "${download_tmp}/SHA256SUMS.txt" "$archive" "$expected_sha256"; then
    printf 'SHA-256 verification failed for downloaded %s\n' "$archive" >&2
    exit 1
  fi

  mv -f "${download_tmp}/${archive}" "$cached_archive"
  mv -f "${download_tmp}/SHA256SUMS.txt" "$cached_sums"
  rm -rf "$download_tmp"
  download_tmp=""
  printf 'Downloaded and SHA-256 verified Blood %s archive (%s)\n' "$ver" "$host"
fi

extract_tmp=$(mktemp -d "${install_base}/blood-stage.XXXXXX")
mkdir -p "${extract_tmp}/install"
tar -xzf "$cached_archive" -C "${extract_tmp}/install"

if [ ! -f "${extract_tmp}/install/blood" ] || [ -L "${extract_tmp}/install/blood" ] || [ ! -x "${extract_tmp}/install/blood" ] || \
   [ ! -f "${extract_tmp}/install/std-store/sysroot.k2" ] || [ -L "${extract_tmp}/install/std-store/sysroot.k2" ] || [ ! -s "${extract_tmp}/install/std-store/sysroot.k2" ]; then
  printf 'Archive %s is missing blood binary or std-store/sysroot.k2\n' "$archive" >&2
  exit 1
fi

version_output=$("${extract_tmp}/install/blood" --version)
case "$version_output" in
  "blood ${ver}"|"blood ${ver} "*)
    ;;
  *)
    printf 'Expected Blood %s, got: %s\n' "$ver" "$version_output" >&2
    exit 1
    ;;
esac

if [ -e "$install_dir" ] || [ -L "$install_dir" ]; then
  if [ -d "${install_dir}/std-store" ]; then
    find -P "${install_dir}/std-store" -type d -exec chmod u+w {} + 2>/dev/null || true
  fi
  rm -rf "$install_dir"
fi

mv "${extract_tmp}/install" "$install_dir"
rm -rf "$extract_tmp"
extract_tmp=""

if [ -n "${GITHUB_PATH:-}" ]; then
  printf '%s\n' "$install_dir" >> "$GITHUB_PATH"
fi

printf 'Installed %s at %s\n' "$version_output" "$install_dir"

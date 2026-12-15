#!/usr/bin/env bash
# Host-local backup only. Never removes or overwrites a database or volume.
set -euo pipefail
umask 077
if [[ $# != 1 || ! -d "$1" || -L "$1" ]]; then
  echo 'Usage: backup-registry.sh EXISTING_PRIVATE_DIRECTORY' >&2
  exit 2
fi
out="$(realpath -e -- "$1")"
if [[ "$(stat -c %u "$out")" != "$(id -u)" || "$(stat -c %a "$out")" != 700 ]]; then
  echo 'Backup directory must be owned by operator with mode 0700' >&2
  exit 2
fi
cd "$(dirname "${BASH_SOURCE[0]}")/.."
docker compose exec -T db pg_isready -U registry -d sims_mod_health >/dev/null
temporary="$(mktemp "$out/.registry-XXXXXXXX.dump")"
trap 'rm -f -- "$temporary"' EXIT
docker compose exec -T db pg_dump -U registry -d sims_mod_health --format=custom --no-owner --no-acl > "$temporary"
test -s "$temporary"
docker compose exec -T db pg_restore --list < "$temporary" >/dev/null
digest="$(sha256sum "$temporary" | cut -d ' ' -f1)"
bytes="$(stat -c %s "$temporary")"
filename="registry-$(date -u +%Y%m%dT%H%M%SZ)-${digest:0:16}.dump"
# Hard-link in the same private directory: atomically publish, never overwrite.
ln -- "$temporary" "$out/$filename"
printf '%s\n' "$digest  $filename" > "$out/$filename.sha256"
printf '{"status":"backup_created","sha256":"%s","bytes":%s,"file":"%s"}\n' "$digest" "$bytes" "$filename"

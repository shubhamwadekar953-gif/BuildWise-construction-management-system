#!/usr/bin/env bash
# Backs up the bundled MongoDB and the uploaded files of one environment.
#   deploy/backup.sh [env-file]          default: .env
# BACKUP_DIR (default ./backups) and KEEP_DAYS (default 14) can be set in the environment.
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077

env_file=${1:-.env}
[ -f "$env_file" ] || { echo "Settings file $env_file not found" >&2; exit 1; }
setting() { sed -n "s/^$1=//p" "$env_file" | tail -n 1 | tr -d '\r'; }
[ -z "$(setting MONGODB_URI)" ] || { echo "$env_file uses an external MongoDB. Back it up with the provider's tools." >&2; exit 1; }

compose() { docker compose --env-file "$env_file" "$@"; }
db=$(setting MONGO_DB); db=${db:-buildwise}
root=${BACKUP_DIR:-backups}/$db
target=$root/$(date -u +%Y%m%dT%H%M%SZ)
partial=$target.partial
mkdir -p "$partial"

# Database and files must match, so the API is frozen for the few seconds this takes.
resume() { compose unpause api >/dev/null 2>&1 || true; }
trap 'resume; rm -rf "$partial"' EXIT
compose pause api >/dev/null
compose exec -T mongo mongodump --quiet --db "$db" --archive --gzip > "$partial/database.archive.gz"
compose run --rm --no-deps -T --entrypoint tar api -czf - -C /app uploads > "$partial/uploads.tar.gz"
resume

[ -s "$partial/database.archive.gz" ] || { echo "The database dump is empty" >&2; exit 1; }
gzip -t "$partial/database.archive.gz" "$partial/uploads.tar.gz"
echo "$db" > "$partial/DATABASE"
(cd "$partial" && sha256sum DATABASE database.archive.gz uploads.tar.gz > SHA256SUMS)
mv "$partial" "$target"

# Old backups go only after a new one succeeded.
find "$root" -mindepth 1 -maxdepth 1 -type d -name '20*Z' -mtime "+${KEEP_DAYS:-14}" -exec rm -rf {} +
echo "$target"

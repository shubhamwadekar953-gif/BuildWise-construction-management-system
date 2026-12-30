#!/usr/bin/env bash
# Replaces the database and uploaded files of one environment with a backup.
#   deploy/restore.sh <env-file> <backup-folder>
set -euo pipefail
[ $# -eq 2 ] || { echo "Usage: deploy/restore.sh <env-file> <backup-folder>" >&2; exit 1; }
backup=$(cd "$2" && pwd)
cd "$(dirname "$0")/.."
env_file=$1
[ -f "$env_file" ] || { echo "Settings file $env_file not found" >&2; exit 1; }
setting() { sed -n "s/^$1=//p" "$env_file" | tail -n 1 | tr -d '\r'; }
[ -z "$(setting MONGODB_URI)" ] || { echo "$env_file uses an external MongoDB. Restore it with the provider's tools." >&2; exit 1; }
(cd "$backup" && sha256sum --check --quiet SHA256SUMS)

compose() { docker compose --env-file "$env_file" "$@"; }
db=$(setting MONGO_DB); db=${db:-buildwise}
# Recorded by the backup, so that it can also be loaded under another name.
source_db=$(cat "$backup/DATABASE")
[ -n "$source_db" ] || { echo "The backup does not name its database" >&2; exit 1; }

echo "This ERASES database \"$db\" and all uploaded files of $env_file, then loads $backup."
read -r -p "Type the database name to continue: " answer
[ "$answer" = "$db" ] || { echo "Cancelled, nothing was changed."; exit 1; }

compose stop api
compose exec -T mongo mongosh --quiet "$db" --eval 'db.dropDatabase()' >/dev/null
compose exec -T mongo mongorestore --quiet --archive --gzip --nsFrom "$source_db.*" --nsTo "$db.*" < "$backup/database.archive.gz"
companies=$(compose exec -T mongo mongosh --quiet "$db" --eval 'db.companies.countDocuments()' | tr -d '[:space:]')
[ "$companies" -gt 0 ] || { echo "No companies found after loading the database. The API stays stopped." >&2; exit 1; }
compose run --rm --no-deps -T --user root --entrypoint sh api -c 'find /app/uploads -mindepth 1 -delete && tar -xzf - -C /app && chown -R node:node /app/uploads' < "$backup/uploads.tar.gz"
compose start api
echo "Restored. Sign in and check recent records before letting people back in."

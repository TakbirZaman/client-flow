#!/usr/bin/env bash
set -euo pipefail
umask 077
# Run from the project root. Output contains customer data: encrypt before offsite storage.
backup_dir=${1:?Usage: bash deploy/backup.sh /private/backup-directory}
mkdir -p "$backup_dir"
backup_dir=$(cd "$backup_dir" && pwd)
backup_stamp=$(date -u +%Y%m%dT%H%M%SZ)
compose=(docker compose --env-file .env.production -f compose.production.yml)
# Quiesce writers so DB metadata and uploaded files represent one consistent checkpoint.
"${compose[@]}" stop web worker
trap '"${compose[@]}" start web worker' EXIT
"${compose[@]}" exec -T postgres pg_dump -U clientflow -d clientflow -Fc > "$backup_dir/$backup_stamp.database.dump"
"${compose[@]}" run --rm --no-deps --entrypoint tar web -czf - -C /app/var/uploads . > "$backup_dir/$backup_stamp.uploads.tar.gz"
sha256sum "$backup_dir/$backup_stamp.database.dump" "$backup_dir/$backup_stamp.uploads.tar.gz" > "$backup_dir/$backup_stamp.sha256"
printf 'Backup complete: %s\n' "$backup_stamp"

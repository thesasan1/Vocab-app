#!/bin/sh
# One PostgreSQL backup (D-034): custom-format dump, verified, then old dumps pruned.
# Uses the standard libpq env: PGHOST, PGPORT, PGUSER, PGPASSWORD, PGDATABASE.
set -eu
DIR="${BACKUP_DIR:-/backups}"
KEEP_DAYS="${BACKUP_KEEP_DAYS:-14}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
FILE="$DIR/${PGDATABASE:-vocab}-$STAMP.dump"
mkdir -p "$DIR"

log() { printf '{"time":"%s","level":"%s","context":"backup","msg":"%s"}\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$1" "$2"; }

# Write to a temp name so a half-written file is never mistaken for a backup.
if ! pg_dump --format=custom --compress=6 --no-owner --file="$FILE.partial"; then
  rm -f "$FILE.partial"; log error "pg_dump failed"; exit 1
fi
# A dump that pg_restore can't list is not a backup.
if ! pg_restore --list "$FILE.partial" >/dev/null; then
  rm -f "$FILE.partial"; log error "dump failed verification"; exit 1
fi
mv "$FILE.partial" "$FILE"
log info "backup written: $(basename "$FILE") ($(du -h "$FILE" | cut -f1))"

# Retention: keep the last KEEP_DAYS days, but never delete the newest backup.
find "$DIR" -maxdepth 1 -name '*.dump' -type f -mtime "+$KEEP_DAYS" ! -name "$(basename "$FILE")" -print -delete | while read -r f; do log info "pruned $(basename "$f")"; done
rm -f "$DIR"/*.partial 2>/dev/null || true

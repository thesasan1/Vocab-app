#!/bin/sh
# Restores a backup made by backup.sh (D-034).
#   restore.sh /backups/vocab-20261201T023000Z.dump            -> into $PGDATABASE (needs CONFIRM=yes)
#   TARGET_DB=vocab_check restore.sh /backups/<file>.dump      -> into a fresh scratch database (safe drill)
set -eu
FILE="${1:?usage: restore.sh <file.dump>}"
[ -f "$FILE" ] || { echo "No such file: $FILE" >&2; exit 1; }
TARGET="${TARGET_DB:-${PGDATABASE:-vocab}}"
if [ "$TARGET" = "${PGDATABASE:-vocab}" ]; then
  [ "${CONFIRM:-}" = "yes" ] || { echo "This replaces the live database '$TARGET'. Stop the api first, then re-run with CONFIRM=yes." >&2; exit 1; }
  pg_restore --clean --if-exists --no-owner --single-transaction --dbname="$TARGET" "$FILE"
else
  dropdb --if-exists "$TARGET"
  createdb "$TARGET"
  pg_restore --no-owner --single-transaction --dbname="$TARGET" "$FILE"
fi
echo "Restored $(basename "$FILE") into $TARGET"

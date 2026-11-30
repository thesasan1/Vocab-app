#!/bin/sh
# Runs backup.sh every day at BACKUP_AT (HH:MM, UTC; default 02:30). D-034.
set -eu
AT="${BACKUP_AT:-02:30}"
[ "${BACKUP_ON_START:-false}" = "true" ] && sh /ops/backup.sh || true
while true; do
  now=$(date -u +%s)
  target=$(date -u -d "$(date -u +%Y-%m-%d) $AT:00" +%s)
  [ "$target" -le "$now" ] && target=$((target + 86400))
  printf '{"time":"%s","level":"info","context":"backup","msg":"next backup in %ss (%s UTC)"}\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$((target - now))" "$AT"
  sleep $((target - now))
  sh /ops/backup.sh || printf '{"time":"%s","level":"error","context":"backup","msg":"backup run failed"}\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)"
done

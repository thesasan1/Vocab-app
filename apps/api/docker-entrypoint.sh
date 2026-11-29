#!/bin/sh
set -e
# Apply pending migrations before starting (safe to run on every start; set RUN_MIGRATIONS=false to skip,
# e.g. when several replicas start at once and a release job migrates instead).
if [ "${RUN_MIGRATIONS:-true}" = "true" ]; then
  npx prisma migrate deploy
fi
exec "$@"

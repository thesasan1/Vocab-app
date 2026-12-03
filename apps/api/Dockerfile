# syntax=docker/dockerfile:1.7
# Build from the repository root:  docker build -f apps/api/Dockerfile -t vocab-api .
FROM node:22-bookworm-slim AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH
RUN corepack enable && apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /repo

FROM base AS build
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json tsconfig.base.json ./
COPY packages ./packages
COPY apps/api ./apps/api
RUN pnpm install --frozen-lockfile --filter @vocab/api... \
 && pnpm --filter @vocab/shared --filter @vocab/learning-engine build \
 && pnpm --filter @vocab/api build \
 && pnpm --filter @vocab/api deploy --legacy --prod /out \
 && cp -r apps/api/dist /out/dist \
 && cd /out && npx prisma generate

FROM base AS runtime
ENV NODE_ENV=production PORT=4000 STORAGE_DIR=/data/uploads
WORKDIR /app
COPY --from=build --chown=node:node /out ./
# Uploaded files (D-057); mount a volume here.
RUN mkdir -p /data/uploads && chown -R node:node /data
COPY --chmod=755 apps/api/docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
USER node
EXPOSE 4000
HEALTHCHECK --interval=15s --timeout=3s --start-period=20s --retries=5 CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||4000)+'/health/live').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
ENTRYPOINT ["docker-entrypoint.sh"]
CMD ["node", "dist/src/main.js"]

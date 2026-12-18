# syntax=docker/dockerfile:1.7
# One Dockerfile, several targets: api, worker, migrate, web.
#   docker build -f infra/docker/node.Dockerfile --target api .

ARG NODE_IMAGE=node:24-bookworm-slim
ARG BUN_IMAGE=oven/bun:1.4.2
ARG NGINX_IMAGE=nginxinc/nginx-unprivileged:1.29-alpine

FROM ${BUN_IMAGE} AS bun

# ─── Install dependencies (cached until a manifest or the lockfile changes) ───
FROM ${NODE_IMAGE} AS deps
COPY --from=bun /usr/local/bin/bun /usr/local/bin/bun
WORKDIR /repo
COPY package.json bun.lock turbo.json ./
COPY packages/config/package.json packages/config/
COPY packages/shared/package.json packages/shared/
COPY packages/db/package.json packages/db/
COPY packages/ai/package.json packages/ai/
COPY packages/tts/package.json packages/tts/
COPY apps/api/package.json apps/api/
COPY apps/worker/package.json apps/worker/
COPY apps/web/package.json apps/web/
COPY e2e/package.json e2e/
RUN --mount=type=cache,target=/root/.bun/install/cache bun install --frozen-lockfile

# ─── Build everything ───
FROM deps AS build
COPY . .
RUN bun run --cwd packages/db build \
 && bun run --cwd apps/api build \
 && bun run --cwd apps/worker build \
 && bun run --cwd apps/web build

# ─── Database migrations (one-shot) ───
FROM build AS migrate
WORKDIR /repo/packages/db
ENV NODE_ENV=production
CMD ["./node_modules/.bin/prisma", "migrate", "deploy"]

# ─── Small runtime base: Node only, non-root ───
FROM ${NODE_IMAGE} AS runtime
ENV NODE_ENV=production
# ffmpeg converts every voice to 48 kHz WAV and decodes reference clips (F05).
RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg poppler-utils python3-pil fonts-dejavu-core \
 && rm -rf /var/lib/apt/lists/*
# Shared file storage (ANIMATRIX_DATA_DIR): a named volume takes this owner on first use.
RUN mkdir -p /data && chown node:node /data
WORKDIR /app
USER node

FROM runtime AS api
COPY --from=build --chown=node:node /repo/apps/api/dist ./dist
EXPOSE 4000
HEALTHCHECK --interval=10s --timeout=3s --start-period=10s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:4000/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node", "--enable-source-maps", "dist/server.js"]

FROM runtime AS worker
COPY --from=build --chown=node:node /repo/apps/worker/dist ./dist
CMD ["node", "--enable-source-maps", "dist/index.js"]

# ─── Static web app behind nginx (also proxies /api to the API) ───
FROM ${NGINX_IMAGE} AS web
COPY infra/docker/nginx/ /etc/nginx/
COPY --from=build /repo/apps/web/dist /usr/share/nginx/html
EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=3s --retries=3 CMD wget -qO- http://127.0.0.1:8080/healthz || exit 1

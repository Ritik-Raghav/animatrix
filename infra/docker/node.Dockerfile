# syntax=docker/dockerfile:1.7
# One Dockerfile, several targets: api, worker, migrate, web, and for the GPU overlay
# (infra/docker-compose.gpu.yml) voice and worker-gpu.
#   docker build -f infra/docker/node.Dockerfile --target api .

ARG NODE_IMAGE=node:24-bookworm-slim
ARG BUN_IMAGE=oven/bun:1.4.2
ARG NGINX_IMAGE=nginxinc/nginx-unprivileged:1.29-alpine
ARG PYTHON_IMAGE=python:3.12-slim-bookworm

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
COPY packages/renderer/package.json packages/renderer/
COPY apps/api/package.json apps/api/
COPY apps/worker/package.json apps/worker/
COPY apps/web/package.json apps/web/
COPY e2e/package.json e2e/
RUN --mount=type=cache,target=/root/.bun/install/cache bun install --frozen-lockfile

# ─── Build everything ───
FROM deps AS build
COPY . .
RUN bun run --cwd packages/db generate \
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

# ─── GPU overlay: the local voice's Python environment ───
# PyTorch's CUDA 12.8 wheels carry their own CUDA libraries; the host only needs the NVIDIA driver
# and the NVIDIA Container Toolkit. The same pinned versions as the host install.
FROM ${PYTHON_IMAGE} AS pyenv
ENV VIRTUAL_ENV=/opt/voice PATH=/opt/voice/bin:$PATH
RUN python -m venv /opt/voice
COPY services/voice-server/requirements-torch.txt services/voice-server/requirements.txt /tmp/voice/
RUN --mount=type=cache,target=/root/.cache/pip \
    pip install -r /tmp/voice/requirements-torch.txt --index-url https://download.pytorch.org/whl/cu128 \
 && pip install -r /tmp/voice/requirements.txt
# Models live in a shared volume (HF_HOME), downloaded by the Local voice install.
# The same uid as the Node images' user, so the shared data volume stays writable for both.
RUN useradd --create-home --uid 1000 voice \
 && mkdir -p /models /data /outputs && chown voice:voice /models /data /outputs
ENV HF_HOME=/models HF_HUB_DISABLE_TELEMETRY=1

# The voice server: always on (no idle exit), the model loaded per job.
FROM pyenv AS voice
WORKDIR /srv
COPY services/voice-server/ ./voice-server/
COPY services/pipeline-py/animatrix_tools/ ./pipeline-py/animatrix_tools/
ENV PIPELINE_DIR=/srv/pipeline-py VOICE_OUTPUT_DIR=/outputs TTS_HOST=0.0.0.0 TTS_PORT=8765 VOICE_IDLE_EXIT=0
USER voice
EXPOSE 8765
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=3 \
  CMD ["python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8765/api/status', timeout=4)"]
CMD ["python", "voice-server/server.py"]

# The worker with the audio tools (voice checks, alignment, mixing) on the GPU.
FROM pyenv AS worker-gpu
RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg fonts-dejavu-core libstdc++6 \
 && rm -rf /var/lib/apt/lists/*
COPY --from=runtime /usr/local/bin/node /usr/local/bin/node
WORKDIR /app
COPY --from=build --chown=voice:voice /repo/apps/worker/dist ./dist
COPY --chown=voice:voice services/pipeline-py/ ./services/pipeline-py/
COPY --chown=voice:voice services/voice-server/ ./services/voice-server/
ENV NODE_ENV=production PIPELINE_PYTHON=/opt/voice/bin/python PIPELINE_DIR=/app/services/pipeline-py \
    VOICE_SERVER_DIR=/app/services/voice-server
USER voice
CMD ["node", "--enable-source-maps", "dist/index.js"]

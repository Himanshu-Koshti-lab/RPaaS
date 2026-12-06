# syntax=docker/dockerfile:1
# RPaaS: one image serving the API and the built React UI on PORT (default 4000).
#   docker build -t rpaas:1.9.0 .
# Configuration comes from environment variables only (see .env.example); nothing secret is baked in.

ARG NODE_VERSION=24

# ---- build: compile the UI (Vite) and the server (tsc) ----
FROM node:${NODE_VERSION}-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci
COPY client ./client
COPY server ./server
RUN npm run build \
 && npm prune --omit=dev

# ---- runtime ----
FROM node:${NODE_VERSION}-alpine
ENV NODE_ENV=production \
    PORT=4000 \
    EVIDENCE_DIR=/data/evidence
# tini as PID 1: node ignores SIGTERM when it is PID 1, so without it every pod stop waits for SIGKILL.
RUN apk add --no-cache tini
WORKDIR /app
COPY --from=build --chown=1000:1000 /app/package.json ./
COPY --from=build --chown=1000:1000 /app/node_modules ./node_modules
COPY --from=build --chown=1000:1000 /app/server/dist ./server/dist
COPY --from=build --chown=1000:1000 /app/client/dist ./client/dist
# Uploaded evidence images. Mount a volume here (a PersistentVolumeClaim in Kubernetes).
RUN mkdir -p /data/evidence && chown -R 1000:1000 /data
VOLUME ["/data"]
# Numeric UID (the image's "node" user) so Kubernetes runAsNonRoot can verify it.
USER 1000
EXPOSE 4000
HEALTHCHECK --interval=15s --timeout=3s --start-period=20s \
  CMD wget -qO- "http://127.0.0.1:${PORT}/api/health" >/dev/null || exit 1
ENTRYPOINT ["/sbin/tini", "--"]
# node directly (not npm start) so SIGTERM reaches the server.
CMD ["node", "server/dist/index.js"]

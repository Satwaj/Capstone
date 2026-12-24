# Workspace host for platforms without Kubernetes (Render, docker compose).
# Build context: the Sandbox folder.
FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends procps git ca-certificates tini && rm -rf /var/lib/apt/lists/*

WORKDIR /opt/template
COPY template/package*.json ./
RUN npm ci --no-audit --no-fund
WORKDIR /opt/agent
COPY agent/package*.json ./
RUN npm ci --omit=dev --no-audit --no-fund
WORKDIR /opt/host
COPY host/package*.json ./
RUN npm ci --omit=dev --no-audit --no-fund

COPY agent /opt/agent
COPY template /opt/template
COPY host /opt/host
RUN rm -f /opt/template/dockerfile /opt/template/.dockerignore && chmod +x /opt/host/bin/npm

# React, icons, charts and animation, ready for the browser.
RUN node prepare.js

# Compiled code, stored in the image. Only root can change it afterwards.
ENV NODE_COMPILE_CACHE=/opt/cache
RUN mkdir -m 1777 /opt/cache && node warm.js && chown -R root:root /opt/cache && chmod -R go-w,a+rX /opt/cache && rm -rf /var/sandboxes

ENV NODE_ENV=production MALLOC_ARENA_MAX=2
EXPOSE 8090
# Starts as root only to give each sandbox its own unprivileged Linux user.
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "--max-semi-space-size=2", "--max-old-space-size=96", "server.js"]

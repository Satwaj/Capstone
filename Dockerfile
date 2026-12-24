# One image for every backend service. Each deployment picks its entry point:
#   gateway/server.js (all services + frontend), Auth/server.js, Ai-orchestration/server.js,
#   Sandbox/server/server.js, Sandbox/router/server.js, notification/server.js
FROM node:24-alpine AS frontend
WORKDIR /build
COPY frontend/package*.json ./
RUN npm ci --no-audit --no-fund
COPY frontend .
RUN npm run build && gzip -9 -k dist/assets/*.js dist/assets/*.css

FROM node:24-alpine AS deps
WORKDIR /app
COPY package*.json ./
COPY shared/package.json shared/
COPY gateway/package.json gateway/
COPY Auth/package.json Auth/
COPY Ai-orchestration/package.json Ai-orchestration/
COPY notification/package.json notification/
COPY Sandbox/server/package.json Sandbox/server/
COPY Sandbox/router/package.json Sandbox/router/
RUN npm ci --omit=dev --no-audit --no-fund

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=deps /app ./
COPY package.json ./
COPY shared shared
COPY gateway gateway
COPY Auth Auth
COPY Ai-orchestration Ai-orchestration
COPY notification notification
COPY Sandbox/server Sandbox/server
COPY Sandbox/router Sandbox/router
COPY --from=frontend /build/dist frontend/dist
RUN mkdir /cache && chown node:node /cache
USER node
# Compiled code, stored in the image: the app then starts with far less CPU time.
ENV NODE_COMPILE_CACHE=/cache
RUN node gateway/warm.js
EXPOSE 3000
CMD ["node", "gateway/server.js"]

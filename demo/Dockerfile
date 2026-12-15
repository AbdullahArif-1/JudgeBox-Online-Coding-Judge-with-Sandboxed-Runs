FROM node:24-bookworm-slim AS web
WORKDIR /site
COPY frontend/package*.json ./
RUN npm ci --ignore-scripts --no-fund --no-audit
COPY frontend/ .
RUN npm run lint && npm run build:live

FROM node:24-bookworm-slim AS backend
WORKDIR /work
ADD .demo/db.tar .demo/bridge.tar ./
WORKDIR /work/backend
RUN npm ci --ignore-scripts --no-fund --no-audit && npm --prefix db ci --ignore-scripts --no-fund --no-audit && npm run build
COPY demo/*.mjs ./

FROM ubuntu:24.04 AS core
RUN apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends build-essential python3 procps psmisc && rm -rf /var/lib/apt/lists/*
WORKDIR /work
ADD --chown=1000:1000 .demo/core.tar ./
RUN mkdir build && chown 1000:1000 build
USER 1000:1000
RUN make build/judged
COPY demo/judge.sh /judge.sh
CMD ["bash","/judge.sh"]

FROM core AS verify
COPY --from=backend /usr/local /usr/local
COPY --from=backend --chown=1000:1000 /work/backend /work/backend
ENV JUDGEBOX_CORE=/work HOME=/tmp
WORKDIR /work/backend
CMD ["bash","-ec","make -C /work test && npm test && npm --prefix db test && timeout 90 node --test test/judge/*.test.js"]

FROM backend AS app
COPY --from=web /site/dist ./public
COPY docs/openapi.json ./public/openapi.json
USER node
CMD ["node","live.mjs"]

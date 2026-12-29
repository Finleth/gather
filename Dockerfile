FROM node:24-bookworm-slim

# Nest watch mode uses ps to stop the previous server on rebuild.
RUN apt-get update && apt-get install -y --no-install-recommends procps \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
RUN chown node:node /app
USER node
ENV NEXT_TELEMETRY_DISABLED=1

COPY --chown=node:node package.json package-lock.json ./
COPY --chown=node:node apps/api/package.json ./apps/api/
COPY --chown=node:node apps/web/package.json ./apps/web/
COPY --chown=node:node packages/shared/package.json ./packages/shared/
RUN --mount=type=cache,target=/home/node/.npm,uid=1000,gid=1000 npm ci --no-audit --no-fund

COPY --chown=node:node eslint.config.mjs vercel.json ./
COPY --chown=node:node packages/shared ./packages/shared
RUN npm run build:shared
COPY --chown=node:node apps ./apps
RUN mkdir -p apps/api/.gather/profile-photos
CMD ["npm", "run", "dev"]

# syntax=docker/dockerfile:1.7-labs
# HC Labs image for cook-01: the same runtime as Dockerfile.dev (nginx, then pm2
# runs backend, frontend and orchestrator from /app), built in stages so that
# - node_modules is its own layer, made from the manifests, the lockfile and the
#   Prisma schema only. With the registry build cache in hc-image.yml that layer
#   keeps its digest across hc tags while those files stay the same, so cook-01
#   stores it once for the running image and its rollback (Dockerfile.dev
#   rebuilt it on every tag: about 5 GB per version on disk).
# - the runtime has no compiler toolchain (g++, make, python3-pip) and no Next
#   build cache (apps/frontend/.next/cache, 555 MB in v2.26.1-hc5).
# A separate file keeps upstream's Dockerfile.dev untouched for rebases.
ARG NODE_IMAGE=node:22.23.4-bookworm-slim

FROM ${NODE_IMAGE} AS base
RUN npm --no-update-notifier --no-fund --global install pnpm@10.6.1 pm2
# pnpm hardlinks node_modules to its store and the dlx cache. Both live under
# /app so they ship in the node_modules layer: copied as separate layers the
# hardlinks break and the image doubles (3.3 GB more in a test build).
ENV npm_config_store_dir=/app/.pnpm-store \
    npm_config_cache_dir=/app/.pnpm-cache
WORKDIR /app

FROM base AS deps
RUN apt-get update && apt-get install -y --no-install-recommends \
    g++ \
    make \
    python3-pip \
    bash \
&& rm -rf /var/lib/apt/lists/*
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY --parents apps/*/package.json ./
# Install scripts: the root postinstall runs `prisma generate` (reads only the
# schema); the frontend one runs fetch-gtm.mjs (writes public/g.js only when
# NEXT_PUBLIC_GTM_ID is set; the build stage copies the source over it anyway).
COPY --parents libraries/nestjs-libraries/src/database/prisma/schema.prisma \
    apps/frontend/scripts/fetch-gtm.mjs ./
RUN pnpm install --frozen-lockfile

FROM deps AS build
ARG NEXT_PUBLIC_VERSION
ENV NEXT_PUBLIC_VERSION=$NEXT_PUBLIC_VERSION
COPY . /app
RUN NODE_OPTIONS="--max-old-space-size=4096" pnpm run build \
 && rm -rf apps/frontend/.next/cache

FROM base AS runtime
# ca-certificates and openssl came with the toolchain in Dockerfile.dev; Prisma
# and outbound HTTPS need them.
RUN apt-get update && apt-get install -y --no-install-recommends \
    bash \
    ca-certificates \
    nginx \
    openssl \
&& rm -rf /var/lib/apt/lists/*

RUN addgroup --system www \
 && adduser --system --ingroup www --home /www --shell /usr/sbin/nologin www \
 && mkdir -p /www \
 && chown -R www:www /www /var/lib/nginx

# The pm2 start runs `pnpm dlx prisma@6.5.0 db push`: the pnpm store and dlx
# cache (in /app) and the Prisma engines (/root/.cache/prisma) from the install
# keep that from downloading Prisma on every start.
COPY --link --from=deps /root/.cache /root/.cache
COPY --link --from=deps /app /app
COPY --link --from=build --exclude=node_modules --exclude=.pnpm-store --exclude=.pnpm-cache /app /app
COPY var/docker/nginx.conf /etc/nginx/nginx.conf

ARG NEXT_PUBLIC_VERSION
ENV NEXT_PUBLIC_VERSION=$NEXT_PUBLIC_VERSION
CMD ["sh", "-c", "nginx && pnpm run pm2"]

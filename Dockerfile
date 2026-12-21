# syntax=docker/dockerfile:1.7
# AnimalDex Next.js 13.4 standalone image (linux/amd64).
# Build off-VM (GitHub Actions). Runtime secrets are injected on the host — never baked in.
#
# Node/npm must match local lockfile generation:
#   Node 22.13.0 + npm 10.9.2 (lockfileVersion 3)
# Buildx supplies linux/amd64 via `platforms:` — do not hardcode FROM --platform.

ARG NODE_VERSION=22.13.0
ARG NPM_VERSION=10.9.2

# -----------------------------------------------------------------------------
# Dependencies
# -----------------------------------------------------------------------------
FROM node:${NODE_VERSION}-bookworm-slim AS deps
ARG NPM_VERSION
WORKDIR /app

RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates \
  && rm -rf /var/lib/apt/lists/* \
  && npm install -g "npm@${NPM_VERSION}" \
  && node -v && npm -v

COPY package.json package-lock.json .npmrc ./
# postinstall strips nested @types from solar-icon-set
RUN npm ci
RUN rm -rf node_modules/sharp node_modules/@img \
  && npm install --no-save --include=optional --os=linux --cpu=x64 sharp \
  && node -e "const sharp=require('sharp'); console.log(sharp.versions)"
# -----------------------------------------------------------------------------
# Builder
# -----------------------------------------------------------------------------
# builder-base holds only the toolchain and node_modules (no build args, no sources), so
# CI exports it to its layer cache on its own (target: builder-base) and an app-code change
# never rebuilds or re-copies node_modules.
FROM node:${NODE_VERSION}-bookworm-slim AS builder-base
ARG NPM_VERSION
WORKDIR /app

RUN npm install -g "npm@${NPM_VERSION}"

COPY --from=deps /app/node_modules ./node_modules

FROM builder-base AS builder

# ARK_STAMP_EMBED=1: `prebuild` (scripts/build-ark-bundle.mjs) stamps the Ark's code version into public/ark/embed.html,
# so the apps' panel asks for this build's scripts by their content hash, not by embed.html's file time (a cached
# `COPY public` layer keeps an older one while the code is rebuilt). The runner copies that stamped public/.
# ARK_WEBGPU_DEFAULT: the Ark's WebGPU flip (next.config.js: the browser's `three` is the node build; embed.html's
# default scene, stamped by `prebuild`). "0": the WebGL Ark, as before. Flip: "1" here (one line), or
# `--build-arg ARK_WEBGPU_DEFAULT=1`; roll back: "0" again (or the build arg), and rebuild. Nothing else changes.
ARG ARK_WEBGPU_DEFAULT=0
ENV NEXT_TELEMETRY_DISABLED=1 \
    NODE_ENV=production \
    ADEX_SEO_SSG_NO_REMOTE=1 \
    ARK_STAMP_EMBED=1 \
    ARK_WEBGPU_DEFAULT=$ARK_WEBGPU_DEFAULT \
    NODE_OPTIONS=--max-old-space-size=6144

# Public / non-secret values inlined into the client bundle at build time.
# Pass via --build-arg / GitHub Actions variables+secrets. Never server secrets.
ARG CANONICAL_URL=https://animaldex.app
ARG NEXT_PUBLIC_SITE_URL=https://animaldex.app
ARG SITE_URL=https://animaldex.app
ARG NEXT_PUBLIC_APP_URL=https://animaldex.app
ARG NEXT_PUBLIC_SUPABASE_URL=
ARG NEXT_PUBLIC_SUPABASE_ANON_KEY=
ARG NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=
ARG NEXT_PUBLIC_PADDLE_CLIENT_TOKEN=
ARG NEXT_PUBLIC_GA_MEASUREMENT_ID=
ARG NEXT_PUBLIC_INSTAGRAM_WEB_IMPORT_LIVE=
# "on" offers the voice call with the animal to signed-in readers (call-gate.ts).
ARG NEXT_PUBLIC_ANIMAL_CALLS=
ARG GOOGLE_ANALYTICS_ID=
# App Store Connect campaign provider token (pt=); store links omit it when empty.
ARG NEXT_PUBLIC_APP_STORE_PROVIDER_TOKEN=

ENV CANONICAL_URL=$CANONICAL_URL \
    NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL \
    SITE_URL=$SITE_URL \
    NEXT_PUBLIC_APP_URL=$NEXT_PUBLIC_APP_URL \
    NEXT_PUBLIC_SUPABASE_URL=$NEXT_PUBLIC_SUPABASE_URL \
    NEXT_PUBLIC_SUPABASE_ANON_KEY=$NEXT_PUBLIC_SUPABASE_ANON_KEY \
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=$NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY \
    NEXT_PUBLIC_PADDLE_CLIENT_TOKEN=$NEXT_PUBLIC_PADDLE_CLIENT_TOKEN \
    NEXT_PUBLIC_GA_MEASUREMENT_ID=$NEXT_PUBLIC_GA_MEASUREMENT_ID \
    NEXT_PUBLIC_INSTAGRAM_WEB_IMPORT_LIVE=$NEXT_PUBLIC_INSTAGRAM_WEB_IMPORT_LIVE \
    NEXT_PUBLIC_ANIMAL_CALLS=$NEXT_PUBLIC_ANIMAL_CALLS \
    GOOGLE_ANALYTICS_ID=$GOOGLE_ANALYTICS_ID \
    NEXT_PUBLIC_APP_STORE_PROVIDER_TOKEN=$NEXT_PUBLIC_APP_STORE_PROVIDER_TOKEN

COPY package.json package-lock.json .npmrc next.config.js tsconfig.json \
     postcss.config.js tailwind.config.js globals.d.ts ./
COPY public ./public
COPY src ./src
COPY scripts ./scripts
# (sig2's held rows: src/lib/ark-signature-held-rows.ts imports this one data file; the rest of data/ stays out.)
COPY data/ark/signature-holds.json ./data/ark/signature-holds.json

# .next/cache is a BuildKit cache mount (never in a layer) that CI carries between runs
# (buildkit-cache-dance). Only the type-check (.tsbuildinfo) and ESLint caches are kept: they
# cut "Linting and checking validity of types" from ~80 s to ~12 s and cannot change what the
# build emits. webpack, fetch-cache and images are dropped before and after every build, so
# compiled output and build-time data always come from a cold build (and the carried cache
# stays small: moving the 240 MB webpack cache cost more time than it saved).
RUN --mount=type=cache,id=next-cache,target=/app/.next/cache,sharing=locked \
  rm -rf .next/cache/webpack .next/cache/fetch-cache .next/cache/images \
  && NEXT_STATIC_WORKERS="$(nproc)" npm run build \
  && rm -rf .next/cache/webpack .next/cache/fetch-cache .next/cache/images \
  && rm -f .next/standalone/.env .next/standalone/.env.* \
  && find .next/standalone -name '.env*' -type f -delete

# -----------------------------------------------------------------------------
# ark-control: the Ark's live server for player control (docs/ark/live-server.md)
# -----------------------------------------------------------------------------
# The same image runs it with a second command (`node ark-control/dist/server.mjs`); it is built here, beside the Next
# build (BuildKit runs the two stages at once), from the same sources:
#   - the scene bundle, only for its code version (public/ark/ark-version.txt): ark-control's /health stamp is that
#     version, so the server and the pages it serves are one build's (the runner refuses an image where they differ);
#   - the server bundle (ark-control/build.mjs: one file, nothing but Node 22 needed at run time);
#   - the walkability atlases of both islands (lane PC-LIVE-TERRAIN's bake: wild = world v2, town = the launch set);
#   - ark-control/BUILD: the first 12 hex of the sha256 over the server bundle and the atlases. deploy-ark-control.sh
#     restarts the live server (which ends every session) only when it changed.
FROM builder-base AS ark-control-build
ENV NODE_ENV=production \
    NODE_OPTIONS=--max-old-space-size=2048
COPY package.json package-lock.json tsconfig.json tailwind.config.js postcss.config.js globals.d.ts ./
# (public/ark: embed.html, and the asset tables the scene imports as JSON, e.g. assets/v1/rocks/attach.json.)
COPY public/ark ./public/ark
COPY src ./src
COPY scripts ./scripts
COPY ark-control ./ark-control
COPY data/ark/signature-holds.json ./data/ark/signature-holds.json
# The town's atlas is baked for the zoo's open set the page draws (`ark-control/atlas-open-town.json`, `areas.ts`
# enclosuresIn of the snapshot's town animals; PC-FEEL 12-04): its pens, tanks and homes are the page's.
RUN node scripts/build-ark-bundle.mjs \
  && tr -d '[:space:]' < public/ark/ark-version.txt > ark-control/STAMP \
  && test -s ark-control/STAMP \
  && ARK_CONTROL_STAMP="$(cat ark-control/STAMP)" node ark-control/build.mjs \
  && node scripts/ark-control-bake-atlas.mjs --out ark-control/atlas --open-file ark-control/atlas-open-town.json \
  && test -s ark-control/atlas/atlas-wild.bin && test -s ark-control/atlas/atlas-town.bin \
  && node scripts/ark-control-bake-atlas.mjs --world v3 --out ark-control/atlas --open-file ark-control/atlas-open-town.json \
  && test -s ark-control/atlas/atlas-wild-v3.bin && test -s ark-control/atlas/atlas-town-v3.bin \
  && cat ark-control/dist/server.mjs ark-control/atlas/atlas-wild.bin ark-control/atlas/atlas-town.bin \
     ark-control/atlas/atlas-wild-v3.bin ark-control/atlas/atlas-town-v3.bin \
     | sha256sum | cut -c1-12 > ark-control/BUILD \
  && echo "ark-control stamp $(cat ark-control/STAMP) build $(cat ark-control/BUILD)"

# -----------------------------------------------------------------------------
# ark-world-data: the world's builds as data (src/ark-scene/runtime/world-data.ts, PERF 12-05)
# -----------------------------------------------------------------------------
# The jungle and the v3 walk grid's answers, worked out once by this build's places worker in headless Chromium (the
# engine the phones run) and shipped as public/ark/ark-world-<world>-<mode>-<math>.json, which the pages prime from.
# Beside the Next build (BuildKit runs the stages at once), from the same sources (the bundle's version is the web's, as
# ark-control-build's is). Never fails the image: without the file the pages build the world as before. Chromium lives
# in this stage only, never in the runner.
FROM builder-base AS ark-world-data
ENV NODE_ENV=production \
    NODE_OPTIONS=--max-old-space-size=2048
COPY package.json package-lock.json tsconfig.json tailwind.config.js postcss.config.js globals.d.ts ./
COPY public/ark ./public/ark
COPY src ./src
COPY scripts ./scripts
COPY data/ark/signature-holds.json ./data/ark/signature-holds.json
RUN mkdir -p /out \
  && (npx playwright-core install --with-deps --only-shell chromium \
      || echo "ark-world-data: no Chromium; pages build the world as before")
# ARK-SLOW (2026-12-20): also today's stable Google Chrome. The file's name carries the engine's math, and Playwright's
# pinned Chromium (153 on 12-20, math 13d47ad23a02ad) is not what visitors run: stable Chrome 159 asks for its own math's
# file (12a993cb389277) and got a 404, so every current Chrome built the jungle and the walk grid on the page. Both
# files are shipped (older and newer Chromes each find theirs); a failed install or run only leaves that one out.
RUN npx playwright-core install --with-deps chrome \
  || echo "ark-world-data: no stable Chrome; only Playwright's Chromium's file"
RUN node scripts/build-ark-bundle.mjs \
  && (node scripts/ark-world-data.mjs || echo "ark-world-data: Playwright's Chromium skipped") \
  && ([ ! -x /opt/google/chrome/chrome ] || ARK_CHROMIUM=/opt/google/chrome/chrome node scripts/ark-world-data.mjs || echo "ark-world-data: stable Chrome skipped") \
  && (cp public/ark/ark-world-*.json /out/ 2>/dev/null || true) \
  || echo "ark-world-data: skipped; pages build the world as before"

# -----------------------------------------------------------------------------
# Runner (minimal standalone)
# -----------------------------------------------------------------------------
FROM node:${NODE_VERSION}-bookworm-slim AS runtime-base
WORKDIR /app

# HOSTNAME=0.0.0.0: Next 13.5's standalone server is a single process that listens
# on HOSTNAME, so it must bind every interface for Docker's port mapping to reach
# it. (HOSTNAME=localhost was the Next 13.4 workaround for its worker proxy; on
# 13.5 it binds 127.0.0.1 inside the container and every request is reset.)
# Verified with the CI smoke paths, including the 308 Location headers.
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    NODE_OPTIONS=--dns-result-order=ipv4first

# ffmpeg: /admin/story-videos re-encodes low-frame-rate story videos to 30 fps
# before sharing (TikTok and Reels reject anything under ~24 fps).
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates ffmpeg \
  && rm -rf /var/lib/apt/lists/* \
  && ffmpeg -hide_banner -version | head -1 \
  && groupadd --system --gid 1001 nodejs \
  && useradd --system --uid 1001 --gid nodejs nextjs

# A local proof of the live server alone (`docker build --target ark-control-check`): runtime-base plus exactly the
# runner's ark-control files, the same user and the same command, without the Next build (which needs more memory than a
# laptop's Docker has). Never deployed; the runner below is the image. It must not be the last stage (the default target).
FROM runtime-base AS ark-control-check
COPY --from=ark-control-build --chown=nextjs:nodejs /app/ark-control/dist ./ark-control/dist
COPY --from=ark-control-build --chown=nextjs:nodejs /app/ark-control/atlas ./ark-control/atlas
COPY --from=ark-control-build --chown=nextjs:nodejs /app/ark-control/STAMP /app/ark-control/BUILD ./ark-control/
USER nextjs
CMD ["node", "ark-control/dist/server.mjs"]

# runtime-base (above) is cached on its own in CI (target: runtime-base).
FROM runtime-base AS runner

# Standalone server + traced deps
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
# Next standalone tracing can omit Sharp native runtime packages.
COPY --from=builder --chown=nextjs:nodejs /app/node_modules/sharp ./node_modules/sharp
COPY --from=builder --chown=nextjs:nodejs /app/node_modules/@img ./node_modules/@img

# Fail the image build if Sharp cannot load in the final runtime stage.
RUN node -e "const sharp=require('sharp'); console.log('runtime sharp', sharp.versions.sharp, 'vips', sharp.versions.vips)"
# Static assets and public files required beside standalone
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --from=builder --chown=nextjs:nodejs /app/public ./public
# The world's builds as data (the ark-world-data stage; empty when it was skipped).
COPY --from=ark-world-data --chown=nextjs:nodejs /out/ ./public/ark/
# ark-control (second command: node ark-control/dist/server.mjs). Its stamp must be the web's Ark code version.
COPY --from=ark-control-build --chown=nextjs:nodejs /app/ark-control/dist ./ark-control/dist
COPY --from=ark-control-build --chown=nextjs:nodejs /app/ark-control/atlas ./ark-control/atlas
COPY --from=ark-control-build --chown=nextjs:nodejs /app/ark-control/STAMP /app/ark-control/BUILD ./ark-control/
RUN test "$(cat ark-control/STAMP)" = "$(tr -d '[:space:]' < public/ark/ark-version.txt)" \
  || { echo "ark-control's stamp $(cat ark-control/STAMP) is not the web's Ark version $(cat public/ark/ark-version.txt)"; exit 1; }

# Belt-and-suspenders: never ship dotenv files into the final image
RUN rm -f .env .env.local .env.production .env.development \
  && find /app -name '.env*' -type f -delete \
  && find /app \! \( -user nextjs -group nodejs \) -exec chown -h nextjs:nodejs {} +
# (Same result as chown -R nextjs:nodejs /app, but it only touches the few paths COPY --chown
# left root-owned; chown -R copied every file up through overlayfs and took ~30 s.)

USER nextjs

EXPOSE 3000

CMD ["node", "server.js"]

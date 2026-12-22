# syntax=docker/dockerfile:1.7
# The Ark render image (lane RENDER-CLOUD): Playwright's Chromium + ffmpeg + the Ark scene bundle, built in CI at a
# pinned landing sha and pushed to Artifact Registry (asia-northeast3-docker.pkg.dev/animaldex-android/ark-render/render).
# It runs the repo's own render scripts unchanged apart from the shared launcher (scripts/ark-render/browser.mjs), so the render
# matches what the Mac made, at one known sha. CLOUD-RENDER (12-22): the default command is one task of a staged-film render
# (render-worker/stage-job.mjs: scripts/ark-story-director/stage.mjs, split by shots across the job's tasks).
#   ARK_GL=swiftshader  CPU WebGL (default)       ARK_GL=egl|vulkan  an NVIDIA GPU (Cloud Run L4)
ARG NODE_VERSION=22.13.0
FROM node:${NODE_VERSION}-bookworm-slim

ENV DEBIAN_FRONTEND=noninteractive \
    PLAYWRIGHT_BROWSERS_PATH=/ms-playwright \
    NODE_OPTIONS=--dns-result-order=ipv4first \
    NPM_CONFIG_UPDATE_NOTIFIER=false

RUN apt-get update && apt-get install -y --no-install-recommends \
      ffmpeg ca-certificates curl tini jq procps fonts-liberation fonts-noto-color-emoji \
      libvulkan1 mesa-vulkan-drivers vulkan-tools libegl1 libgles2 libgl1-mesa-dri libglx-mesa0 mesa-utils \
    && rm -rf /var/lib/apt/lists/*

# Cloud Run's L4 mounts the NVIDIA user-space libraries in /usr/local/nvidia/lib64 (LD_LIBRARY_PATH) but no vendor file:
# glvnd then picks Mesa's llvmpipe (CPU). This file makes ARK_GL=egl draw on the GPU ("NVIDIA L4/PCIe/SSE2"); without the
# NVIDIA library present glvnd skips it and falls back to Mesa, so the same image still runs on a plain CPU.
RUN mkdir -p /usr/share/glvnd/egl_vendor.d \
    && printf '{"file_format_version":"1.0.0","ICD":{"library_path":"libEGL_nvidia.so.0"}}\n' > /usr/share/glvnd/egl_vendor.d/10_nvidia.json

WORKDIR /app
COPY package.json package-lock.json .npmrc ./
RUN npm ci --no-audit --no-fund
# The Chromium build this playwright-core pins (the one ark-visual.yml and the Mac baselines use) and its system libraries.
RUN npx playwright-core install --with-deps chromium && rm -rf /var/lib/apt/lists/* \
    && chmod -R a+rX /ms-playwright

COPY tsconfig.json globals.d.ts .nvmrc tailwind.config.js postcss.config.js ./
COPY data ./data
COPY src ./src
COPY scripts ./scripts
COPY public/ark ./public/ark
COPY render-worker ./render-worker
# The packed Ark scene, its workers and ark-version.txt (the code version this image renders).
RUN node scripts/build-ark-bundle.mjs \
    && test -s public/ark/ark-town-worker.js && test -s public/ark/ark-scene.js && cat public/ark/ark-version.txt
RUN mkdir -p /work /app/.ark-golden && chown -R node:node /work /app/.ark-golden

ARG GIT_SHA=unknown
ENV GIT_SHA=${GIT_SHA} \
    ARK_GL=swiftshader \
    ARK_RENDER_HOME=/work \
    ARK_CLIPS_SOUND_CACHE=/work/sound-cache \
    PORT=8080
USER node
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "render-worker/stage-job.mjs"]

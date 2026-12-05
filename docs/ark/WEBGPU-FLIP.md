# The Ark's WebGPU flip: switch and roll back

PERF, 2026-12-06 (coordinator 70). Do not flip until RIG-FIX's readiness table is green.

## What the switch is

One build-time variable, `ARK_WEBGPU_DEFAULT`, defaults to `0` (the Dockerfile's `ARG ARK_WEBGPU_DEFAULT=0`).

- **The /ark pages (Next).** `next.config.js` makes the browser bundles' bare `three` the node build (`src/ark-scene/gpu/webgpu/three-shim.ts`). The scene's TSL ports are registered before it mounts (`gpu/load-ports.ts`). Browsers with WebGPU draw with it. Browsers without it draw on three's **WebGL2 backend**: the same node materials, not today's WebGL scene. See "The split" below.
- **The apps' panel (`public/ark/embed.html`).** `prebuild` (scripts/build-ark-bundle.mjs, `ARK_STAMP_EMBED=1` in the image) stamps `ARK_GPU_DEFAULT = "webgpu"`. Which scene the panel loads:
  - WebGPU (`ark-scene-webgpu.js`) where `navigator.gpu` exists and the screen is not a touch screen.
  - Today's WebGL scene (`ark-scene.js`) everywhere else.
  - `?gpu=legacy` or `?gpu=webgl`: the WebGL scene, whatever the default.
  - `?gpu=webgpu`: WebGPU where the browser has it.
  - `?gpu=webgl2`: three's WebGL2 backend.

## Flip (one push)

In `Dockerfile`, change `ARG ARK_WEBGPU_DEFAULT=0` to `ARG ARK_WEBGPU_DEFAULT=1`. Then build and deploy as usual: the manual GHCR build, then `deploy-selfhost.sh` (see the production deploy procedure).

Without a code change, build with `--build-arg ARK_WEBGPU_DEFAULT=1` instead.

## Roll back

Use either of these, then rebuild and redeploy:

- Revert that one-line commit (`git revert <sha>`).
- Build with `--build-arg ARK_WEBGPU_DEFAULT=0`.

Both bundles are built either way, so nothing else changes. The apps' panel also falls back per visit with `?gpu=legacy`.

Before rebuilding, the previous image can go back up through `deploy-selfhost.sh`, as for any bad deploy.

## The split (browsers without WebGPU)

The apps' panel already chooses per browser at runtime.

The /ark pages cannot choose yet. A flipped Next build holds only the node build of the scene, so browsers without WebGPU get three's WebGL2 backend: the same node materials. `?gpu=legacy` has no legacy scene to load there.

That backend's missing environment light (LOOK's repro: `look/tools/gl2-env-repro`) is fixed (PERF, 12-06). r170's `compileAsync` called `_renderTransparents` with its old signature. Every warm-up holding a transparent object threw before it put the renderer back to drawing, so the day sky's light, made as it loads, came out black. `gpu/webgpu/core.ts` now reads the old call and restores drawing after any throw. On forest_floor day, lit by the environment alone, the mean is 89.5 on WebGL2 and 90 on WebGPU (it was 1).

If the /ark pages ever need today's WebGL Ark for those browsers from the same build, it would take two scene graphs in one Next build: a webpack layer whose `three` is the shim, entered through one import, with everything below it in that layer. Next 13.5 uses layers itself (app router), so this needs a real `next build` to prove. It is not built.

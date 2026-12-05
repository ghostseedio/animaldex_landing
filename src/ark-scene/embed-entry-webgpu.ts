/**
 * WEBGPU (2026-12-05): the scene drawn by three's node renderer, `public/ark/ark-scene-webgpu.js`
 * (`scripts/build-ark-bundle.mjs`; `embed.html` loads it for `?gpu=webgpu` where the browser has WebGPU). The same scene
 * as `embed-entry.ts`, its `three` the node build (`gpu/webgpu/three-shim.ts`) and the looks' TSL ports registered first.
 */
import "@/ark-scene/gpu/webgpu/register";
import "@/ark-scene/embed-entry";

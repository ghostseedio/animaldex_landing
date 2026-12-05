/**
 * WEBGPU (the owner, 2026-12-05: "switch /ark to WebGPU now"): the pages that mount the scene from the site's own bundle
 * (/ark, its record view, the Ask's Ark panel) wait for this first. In the node build (`process.env.ARK_GPU`, set by
 * next.config.js for the browser, by scripts/build-ark-bundle.mjs for ark-scene-webgpu.js) it registers the ports and the
 * core's fixes (`gpu/webgpu/register.ts`) before any material is made; in the WebGL build it is nothing.
 */
export function arkGpuReady(): Promise<unknown> {
    return process.env.ARK_GPU === "webgpu" ? import("@/ark-scene/gpu/webgpu/register") : Promise.resolve();
}

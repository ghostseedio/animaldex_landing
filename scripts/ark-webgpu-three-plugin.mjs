/**
 * WEBGPU: the esbuild plugin that makes a bundle's bare `three` (its own imports and three's examples') the node build
 * with the stock names (src/ark-scene/gpu/webgpu/three-shim.ts); `three/webgpu`, `three/tsl` and `three/examples/...`
 * resolve as they are. Used by scripts/build-ark-bundle.mjs (ark-scene-webgpu.js) and scripts/ark-visual.mts --webgpu.
 */
import path from "node:path";

export function webgpuThreePlugin(root) {
    const threeShim = path.join(root, "src/ark-scene/gpu/webgpu/three-shim.ts");
    return {
        name: "ark-webgpu-three",
        setup(pluginBuild) {
            pluginBuild.onResolve({filter: /^three$/}, (args) => (args.importer === threeShim ? undefined : {path: threeShim}));
            // SPIKE (r187): the ports' r170 TSL names (`tsl-r187.ts`).
            const tslCompat = path.join(root, "src/ark-scene/gpu/webgpu/tsl-r187.ts");
            pluginBuild.onResolve({filter: /^three\/tsl$/}, (args) => (args.importer === tslCompat ? undefined : {path: tslCompat}));
        }
    };
}

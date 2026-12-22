/**
 * A far level for an instanced plant (ARK-SLOW 12-21, GPU pass; the owner approved "shrubs past ~80 m drawn as a cheap
 * version"). The wild island's shrubs were one instanced mesh of ~280 triangles each with no far level: from the
 * default overview 2,899 of them were drawn in full, 0.82 M triangles (18 % of the frame), a few pixels each.
 *
 * Two instanced meshes over the same instances: the full shape near, a cheap one far. Each instance cross-dissolves from
 * one to the other over a band of distances from the camera (`FAR_BAND`), a screen-space dither split between the two
 * (the same threshold on both sides: a pixel is the near shape's or the far one's, never both, never neither), so there
 * is no pop at the switch. Which instances each mesh holds is chosen by chunk (the streaming grid), so the near mesh
 * carries only the chunks within the band's far edge and the far mesh only those past its near edge; a chunk across the
 * band is in both, and the shader decides per instance.
 *
 * WebGL only (the dissolve is GLSL); the WebGPU build keeps the full shape everywhere.
 */

import {Vector2, type Material, type MeshStandardMaterial} from "three";
import type {ChunkGrid} from "@/ark-scene/streaming/chunks";

/** Where the dissolve runs (m from the camera to the plant's root): all near before x, all far past y. */
export const FAR_BAND = {value: new Vector2(72, 92)};

export const FAR_LEVEL_ON = process.env.ARK_GPU !== "webgpu";

const PARS = `
uniform vec2 arkFarBand;
varying float vArkFarD;
float arkFarDither(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }`;

/**
 * The fragment's share of the far shape at its plant's distance, and the dither: `near` keeps the pixel where the dither
 * is at or over the share, `far` where it is under it.
 */
const clip = (role: "near" | "far") => `
{
    float arkFarShare = smoothstep(arkFarBand.x, arkFarBand.y, vArkFarD);
    float arkFarH = arkFarDither(gl_FragCoord.xy);
    ${role === "near" ? "if (arkFarShare > 0.0 && arkFarH < arkFarShare) discard;" : "if (arkFarShare < 1.0 && arkFarH >= arkFarShare) discard;"}
}`;

/** The material dissolved in its role over `FAR_BAND` (its own program: the cache key says which). */
export function withFarBand<M extends Material>(material: M, role: "near" | "far"): M {
    if (!FAR_LEVEL_ON) return material;
    const standard = material as unknown as MeshStandardMaterial;
    const base = standard.onBeforeCompile;
    const key = standard.customProgramCacheKey.bind(standard);
    standard.customProgramCacheKey = () => `${key()}-far${role === "near" ? "N" : "F"}`;
    standard.onBeforeCompile = (shader, renderer) => {
        base.call(standard, shader, renderer);
        shader.uniforms.arkFarBand = FAR_BAND;
        shader.vertexShader = shader.vertexShader
            .replace("#include <common>", `#include <common>\nuniform vec2 arkFarBand;\nvarying float vArkFarD;`)
            .replace("#include <worldpos_vertex>", `#include <worldpos_vertex>
#ifdef USE_INSTANCING
vArkFarD = distance(cameraPosition, (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz);
#else
vArkFarD = distance(cameraPosition, (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz);
#endif`);
        shader.fragmentShader = shader.fragmentShader
            .replace("#include <common>", `#include <common>${PARS}`)
            .replace("#include <clipping_planes_fragment>", `#include <clipping_planes_fragment>${clip(role)}`);
    };
    return material;
}

/**
 * Which chunks each level holds for a camera at (x, y, z): the near level a chunk any of whose ground lies nearer than
 * the band's far edge, the far level one any of whose ground lies past its near edge (with `slack` m to spare both
 * ways, for the plants' own size and the ground's height). A chunk across the band is in both.
 */
export function farChunks(grid: ChunkGrid, x: number, y: number, z: number, near: Uint8Array, far: Uint8Array, band = FAR_BAND.value, slack = 6): void {
    const rise = Math.max(Math.abs(y) - 40, 0);
    for (let row = 0; row < grid.rows; row++) {
        const z0 = grid.originZ + row * grid.size;
        const dz0 = Math.max(z0 - z, 0, z - (z0 + grid.size));
        const dz1 = Math.max(Math.abs(z - z0), Math.abs(z - (z0 + grid.size)));
        for (let column = 0; column < grid.columns; column++) {
            const x0 = grid.originX + column * grid.size;
            const dx0 = Math.max(x0 - x, 0, x - (x0 + grid.size));
            const dx1 = Math.max(Math.abs(x - x0), Math.abs(x - (x0 + grid.size)));
            // (Nearest and farthest the chunk's ground can be: in plan, then with the camera's height over the ground.)
            const nearest = Math.hypot(dx0, dz0, rise);
            const farthest = Math.hypot(dx1, dz1, Math.abs(y) + 40);
            const key = row * grid.columns + column;
            near[key] = nearest < band.y + slack ? 1 : 0;
            far[key] = farthest > band.x - slack ? 1 : 0;
        }
    }
}

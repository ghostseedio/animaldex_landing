/**
 * The fallen logs' material, on its own (ZOO-GRAPHICS, 2026-12-01: moved out of `asset-rocks.ts` so the town's zoo logs
 * draw with it without the wild island's rock module).
 */

import {DoubleSide, FrontSide, MeshStandardMaterial} from "three";
import {NOISE_GLSL} from "@/ark-scene/glsl";

/**
 * The fallen logs' material (the owner, 2026-11-30: the logs "reskinned"): the asset's own colours, and close up the
 * surface the trees' bark has (`asset-trees.ts`): furrows along the grain with cracks across them and lichen flecks, as
 * colour and as relief on the shading normal; the moss (the asset's green) as lumpy cushions with yellow-green tips; the
 * rotten logs' exposed wood (the asset's orange) crumbly and fibrous. In the log's own frame: it lies along x, so the
 * grain runs along x and "round" is the angle of the normal about it. Fades out by 14 m (the lod1 hand-over is at 10).
 */
export function logMaterial(doubleSided = false): MeshStandardMaterial {
    const material = new MeshStandardMaterial({vertexColors: true, roughness: 0.95, metalness: 0, side: doubleSided ? DoubleSide : FrontSide});
    material.customProgramCacheKey = () => `ark-asset-log-1${doubleSided ? "-2" : ""}`;
    material.onBeforeCompile = (shader) => {
        shader.vertexShader = shader.vertexShader
            .replace("#include <common>", "#include <common>\nvarying vec3 vLogP;\nvarying vec3 vLogN;")
            .replace("#include <begin_vertex>", "#include <begin_vertex>\nvLogP = position;\nvLogN = normal;");
        shader.fragmentShader = shader.fragmentShader
            .replace("#include <common>", `#include <common>
varying vec3 vLogP;
varying vec3 vLogN;
${NOISE_GLSL}
float logH = 0.0;
float logNear = 0.0;`)
            .replace("#include <color_fragment>", `#include <color_fragment>
{
    vec3 n = normalize(vLogN);
    vec3 q = vLogP;
    logNear = 1.0 - smoothstep(6.0, 14.0, length(vViewPosition));
    // Round the log (by the normal, so the lumps and the bend do not matter) and along it.
    float round_ = atan(n.z, n.y);
    float side = 1.0 - smoothstep(0.55, 0.85, abs(n.x));
    vec3 c = diffuseColor.rgb;
    float moss = clamp((c.g - max(c.r, c.b)) * 9.0, 0.0, 1.0);
    float wood = clamp((c.r - c.g * 1.25) * 7.0, 0.0, 1.0) * (1.0 - moss);
    // Bark: furrows along the grain, finer ones in them, a few cracks across.
    vec2 g = vec2(round_ * 2.2, q.x);
    float furrows = arkNoise(vec2(g.x * 6.0, g.y * 1.6));
    float fine = arkNoise(vec2(g.x * 19.0, g.y * 5.0));
    float cracks = smoothstep(0.8, 0.94, arkNoise(vec2(g.x * 3.0, g.y * 9.0)));
    float bark = furrows * 0.65 + fine * 0.35 - cracks * 0.6;
    // Moss cushions: clumps with tips catching the light.
    float clump = arkFbm(q.xz * 15.0 + q.y * 9.0);
    // Rotten wood: soft fibres along the grain, crumbled pits.
    float fibre = arkNoise(vec2(g.x * 40.0, g.y * 3.0));
    float pits = smoothstep(0.62, 0.78, arkNoise(q.xz * 22.0 + q.y * 17.0));
    logH = side * mix(mix(bark, clump * 1.6, moss), fibre * 0.6 - pits, wood);
    vec3 barkC = c * (0.68 + 0.72 * clamp(bark, 0.0, 1.0));
    float lichen = smoothstep(0.82, 0.92, arkNoise(q.xz * 30.0 + round_ * 11.0)) * smoothstep(0.35, 0.7, arkNoise(vec2(round_ * 3.0, q.x * 1.3)));
    barkC = mix(barkC, vec3(0.42, 0.46, 0.36), lichen * 0.55 * (1.0 - moss));
    vec3 mossC = c * (0.5 + 0.9 * clump) + vec3(0.06, 0.07, 0.0) * smoothstep(0.6, 0.8, clump);
    vec3 woodC = c * (0.6 + 0.5 * fibre) * (1.0 - 0.45 * pits);
    vec3 near_ = mix(mix(barkC, mossC, moss), woodC, wood);
    diffuseColor.rgb = mix(c, near_, logNear * side);
}`)
            .replace("#include <lights_fragment_begin>", `{
    // The relief as a bump on the shading normal (three's surface-gradient method), as the trees' bark.
    vec3 bdx = dFdx(-vViewPosition);
    vec3 bdy = dFdy(-vViewPosition);
    vec3 r1 = cross(bdy, normal);
    vec3 r2 = cross(normal, bdx);
    float det = dot(bdx, r1);
    vec3 grad = sign(det) * (dFdx(logH) * r1 + dFdy(logH) * r2) * 0.03;
    // (GPU-BLACK: a bump that cannot bend it leaves the normal as it was. After an alpha-cut neighbour's discard an NVIDIA GPU
    // can give zero screen derivatives, the vector is 0 and normalize(0) a NaN, which the bloom spreads into a black block.)
    vec3 logBent = abs(det) * normal - grad;
    normal = normalize(mix(normal, dot(logBent, logBent) > 0.0 ? normalize(logBent) : normal, logNear));
}
#include <lights_fragment_begin>`);
    };
    return material;
}


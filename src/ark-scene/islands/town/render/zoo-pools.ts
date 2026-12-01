/**
 * ZOO-PENGUINS: the penguin pools' shared shader state (light: the ground and the zoo's rock materials read it without
 * the exhibit's drawing code): the cuts in the ground over their basins, and the waterline and guano on the rocks round
 * the first one. Set by `render/penguin-pool.ts` setZooPools when the zoo is built.
 */

import {Vector2, Vector4} from "three";

/** The most pools cut into the ground at once (the penguins' plot and a spare one). */
export const ZOO_POOL_SLOTS = 2;

/**
 * The pools' cuts in the ground and the rock weathering's pool, shared uniforms (town-local frame): each hole's middle and
 * half sizes (x, z, hw, hd) and its turn (cos, sin); the weathered rock's pool the first.
 */
export const ZOO_POOLS = {
    zooHoles: {value: Array.from({length: ZOO_POOL_SLOTS}, () => new Vector4(0, 0, -1, -1))},
    zooHoleTurns: {value: Array.from({length: ZOO_POOL_SLOTS}, () => new Vector2(1, 0))},
    zooPoolLevel: {value: -1e4}
};

/** GLSL: whether a town-local point is in a pool's cut (the ground material discards it). */
export const ZOO_HOLES_GLSL = `
uniform vec4 zooHoles[${ZOO_POOL_SLOTS}];
uniform vec2 zooHoleTurns[${ZOO_POOL_SLOTS}];
bool zooInHole(vec2 p) {
    for (int i = 0; i < ${ZOO_POOL_SLOTS}; i++) {
        vec4 h = zooHoles[i];
        if (h.z <= 0.0) continue;
        vec2 d = p - h.xy;
        vec2 t = zooHoleTurns[i];
        vec2 l = vec2(d.x * t.x + d.y * t.y, -d.x * t.y + d.y * t.x);
        if (abs(l.x) < h.z && abs(l.y) < h.w) return true;
    }
    return false;
}`;

/**
 * GLSL (inside the zoo rock material's colour block, after `strataRock`'s: `sw` world, `sn` normal, `steep`, `u` in
 * scope): round the first penguin pool, the rock wet and dark at the waterline with green algae under it, and white
 * guano splashed on the tops and run down the faces in streaks.
 */
export const ZOO_POOL_ROCK_GLSL = `
{
    vec4 h = zooHoles[0];
    vec2 t = zooHoleTurns[0];
    vec2 d = sw.xz - townOrigin - h.xy;
    vec2 l = vec2(d.x * t.x + d.y * t.y, -d.x * t.y + d.y * t.x);
    float near = h.z > 0.0 ? 1.0 - smoothstep(0.0, 3.0, max(abs(l.x) - h.z - 5.0, abs(l.y) - h.w - 5.0)) : 0.0;
    if (near > 0.0) {
        float dy = sw.y - zooPoolLevel;
        float edge = 0.1 + 0.08 * townNoise(sw.xz * 2.3);
        float wet = 1.0 - smoothstep(-0.02, edge, dy);
        float under = 1.0 - smoothstep(-0.25, -0.04, dy);
        vec3 c = diffuseColor.rgb;
        c *= 1.0 - 0.42 * wet;
        c = mix(c, c * vec3(0.72, 0.9, 0.7), under * 0.6);
        float dry = smoothstep(0.08, 0.3, dy);
        float splat = smoothstep(0.64, 0.8, townNoise(sw.xz * 3.3 + 11.0) * 0.7 + townNoise(sw.xz * 11.0) * 0.3) * smoothstep(0.6, 0.92, sn.y);
        float streak = smoothstep(0.7, 0.82, townNoise(vec2(u * 9.0, sw.y * 0.35 + 3.0))) * steep * smoothstep(0.45, 0.9, townNoise(vec2(u * 1.1, 7.0)));
        // (Where the birds stand and preen: the ledges and rocks within a metre or so of the water, not every top.)
        float haul = 1.0 - smoothstep(0.7, 1.4, dy);
        float guano = min(splat * 0.6 + streak * 0.8, 1.0) * dry * haul;
        c = mix(c, vec3(0.76, 0.75, 0.7), guano * 0.6);
        diffuseColor.rgb = mix(diffuseColor.rgb, c, near);
    }
}`;


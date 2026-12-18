/**
 * The environment layer's shared uniforms (lane ark-env-scene): the wildfire's burn map and clock, read by the ground
 * (`drought-look.ts`'s hook), the grass (`grass-grazed.ts`) and the flames (`wildfire-look.ts`). Until a fire is shown
 * `ARK_FIRE_ON` is 0 and the shaders that carry the code skip it; with the app switch `ark_environment` off no shader
 * carries it at all.
 */

import {DataTexture, NearestFilter, RGBAFormat, Vector4} from "three";

/** The burn map (`wildfire-scene.ts` burnMapBytes): RG the arrival, B burnt, A the fire's index. 1 × 1 empty until a fire. */
export const ARK_FIRE_MAP = {value: (() => {
    const t = new DataTexture(new Uint8Array(4), 1, 1, RGBAFormat);
    t.magFilter = NearestFilter;
    t.minFilter = NearestFilter;
    t.needsUpdate = true;
    return t;
})()};
/** The map's square: x, z of its corner and its size along x and z (m). */
export const ARK_FIRE_RECT = {value: new Vector4(0, 0, 1, 1)};
/** Ark days since the map's base now; the arrival's span (days over the 16 bits); FLAME_DAYS; 1 while any fire shows. */
export const ARK_FIRE_CLOCK = {value: new Vector4(0, 1, 0.03, 0)};
/** Each fire's (by its index in the map) out and flush end, Ark days after the base: x, y for fire 0, z, w for fire 1. */
export const ARK_FIRE_LIFE = {value: [new Vector4(), new Vector4()]};

/** The map's grid: cells along x and z, and a cell's size (m). */
export const ARK_FIRE_CELLS = {value: new Vector4(1, 1, 4, 0)};

/** The GLSL the ground and the grass share: the uniforms and the burn map's reading at a point. */
export const FIRE_GLSL_COMMON = `
uniform sampler2D arkFireMap;
uniform vec4 arkFireRect;
uniform vec4 arkFireCells;
uniform vec4 arkFireClock;
uniform vec4 arkFireLife[2];
// The fire at a point: x the Ark days since the front reached it (-1: never, or not yet), y its fire's out, z its flush's
// end (both days after the base), w 1 where a fire burns it. The arrival is read between the four cells round the point
// (an unburnt one as never), so the front is a smooth line and the scar's edge no cell's square.
vec4 arkFireAt(vec2 xz) {
    if (arkFireClock.w < 0.5) return vec4(-1.0, 0.0, 0.0, 0.0);
    vec2 g = (xz - arkFireRect.xy) / arkFireCells.z - 0.5;
    if (g.x < -0.5 || g.y < -0.5 || g.x > arkFireCells.x - 0.5 || g.y > arkFireCells.y - 0.5) return vec4(-1.0, 0.0, 0.0, 0.0);
    vec2 i0 = floor(g);
    vec2 f = g - i0;
    float arrival = 0.0;
    float best = -1.0;
    int k = 0;
    for (int j = 0; j < 4; j++) {
        vec2 o = vec2(float(j - (j / 2) * 2), float(j / 2));
        vec4 t = texture2D(arkFireMap, (i0 + o + 0.5) / arkFireCells.xy);
        float w = (o.x > 0.5 ? f.x : 1.0 - f.x) * (o.y > 0.5 ? f.y : 1.0 - f.y);
        float a = t.b > 0.5 ? (t.r * 65280.0 + t.g * 255.0) / 65535.0 * arkFireClock.y : 1.0e4;
        arrival += w * a;
        if (t.b > 0.5 && w > best) {
            best = w;
            k = int(t.a * 255.0 + 0.5);
        }
    }
    if (best < 0.0) return vec4(-1.0, 0.0, 0.0, 0.0);
    vec4 life = arkFireLife[k / 2];
    vec2 l = (k - (k / 2) * 2) == 0 ? life.xy : life.zw;
    float since = arkFireClock.x - arrival;
    return vec4(since >= 0.0 ? since : -1.0, l.x, l.y, 1.0);
}
`;

/**
 * Grazed grass (AnimalDex decision 417 (1), lane ARK-FOOD-B): the record's vegetation (`/api/ark/vegetation`, the
 * server's `voyage_vegetation_public_v1`: per island and zone the standing plant food as a share of what the ground
 * holds, 0-1) drawn on the grass tufts. Where it is overgrazed the tufts thin out (a share of them, by a hash of where
 * each stands, so the same ones go first and come back last), shorten and dry towards straw; as it regrows they come
 * back. Visual only, and only the record's own numbers.
 *
 * Lazy: nothing here touches the grass until a level comes in. Until then (vegetation off on the server, the function
 * missing, an old page) the grass material, its program and its buffers are exactly as before. On the first level the
 * tufts get one more per-instance float (their zone, `arkGrassZone`) and the material its define (one recompile).
 *
 * Words: `grassWord` gives the card's and the tap's "plenty / thinning / grazed bare" from the same thresholds as the
 * engine (vegetation.ts: plenty from half of what the ground holds, the point of fastest regrowth; bare under 0.15).
 */

import type {Material} from "three";
import {ARK_ZONES, type ArkZone, type GrassKey} from "@/ark-scene/types";
import {ARK_FIRE_CELLS, ARK_FIRE_CLOCK, ARK_FIRE_LIFE, ARK_FIRE_MAP, ARK_FIRE_RECT, FIRE_GLSL_COMMON} from "@/ark-scene/env-uniforms";

export const GRAZED_ZONES: readonly ArkZone[] = ARK_ZONES;
/** Each zone's level, by its index in `GRAZED_ZONES` (1 = as lush as the ground holds). */
export const ARK_GRAZED = {value: new Float32Array(16).fill(1)};
/**
 * The environment layer (lane ark-env-scene, `drought-look.ts`): each zone's drought look by its index in `GRAZED_ZONES`:
 * how dry (straw, sparser and shorter tufts) and how strong the green flush after the rains, 0-1. Read only once the
 * material's `ARK_DROUGHT` is defined (the first drought shown, with the app switch `ark_environment` on).
 */
export const ARK_DROUGHT_DRY = {value: new Float32Array(16)};
export const ARK_DROUGHT_FLUSH = {value: new Float32Array(16)};

/**
 * The environment layer's tufts (lane ark-env-scene): in a zone in drought the grass cures to straw (yellow, some tufts
 * dead grey), shortens and thins (a share of tufts by a hash of where each stands, so the same ones go first); after the
 * rains, a green flush. Before the grazing's own thinning, so both apply. Only with `ARK_DROUGHT` defined.
 */
const DROUGHT_GLSL = `#ifdef USE_INSTANCING
{
    int droughtZone = int(arkGrassZone + 0.5);
    float droughtDry = arkDroughtDry[droughtZone];
    float droughtFlush = arkDroughtFlush[droughtZone];
    vec2 droughtRoot = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xz;
    if (droughtDry > 0.001 || droughtFlush > 0.001) {
        float droughtHash = fract(sin(dot(droughtRoot, vec2(41.31, 17.77))) * 23421.631);
        // Up to half the tufts gone at the worst (cured, broken, grazed to the crown), the rest a third shorter.
        transformed.y *= mix(1.0, 0.66, droughtDry);
        if (droughtHash < droughtDry * 0.5) transformed = vec3(0.0);
        #ifdef USE_COLOR
        float droughtLuma = dot(vColor.rgb, vec3(0.299, 0.587, 0.114));
        vec3 droughtStraw = vec3(droughtLuma) * vec3(1.62, 1.34, 0.6) + vec3(0.05, 0.035, 0.0);
        vec3 droughtDead = vec3(droughtLuma) * vec3(1.2, 1.1, 0.92) + vec3(0.03);
        vColor.rgb = mix(vColor.rgb, mix(droughtStraw, droughtDead, step(0.72, fract(droughtHash * 7.31))), droughtDry * 0.92);
        vColor.rgb = mix(vColor.rgb, vColor.rgb * vec3(0.76, 1.18, 0.6) + vec3(0.0, 0.03, 0.0), droughtFlush * 0.7);
        #endif
    }
    // A wildfire (\`wildfire-look.ts\`): burnt to black stubble as the front passes, regrowing green in the flush.
    vec4 droughtFire = arkFireAt(droughtRoot);
    if (droughtFire.x >= 0.0) {
        float fireSpan = max(droughtFire.z - droughtFire.y, 1.0);
        float fireRegrow = smoothstep(droughtFire.y + 0.3, droughtFire.y + fireSpan * 0.45, arkFireClock.x);
        float fireBurnt = smoothstep(0.0, arkFireClock.z * 0.6, droughtFire.x);
        transformed.y *= mix(1.0, mix(0.05, 1.0, fireRegrow), fireBurnt);
        #ifdef USE_COLOR
        vColor.rgb = mix(vColor.rgb, vec3(0.025, 0.022, 0.02), fireBurnt * (1.0 - fireRegrow));
        float fireFlush = smoothstep(droughtFire.y + 0.5, droughtFire.y + 6.0, arkFireClock.x) * (1.0 - smoothstep(droughtFire.z - fireSpan * 0.3, droughtFire.z, arkFireClock.x));
        vColor.rgb = mix(vColor.rgb, vColor.rgb * vec3(0.7, 1.2, 0.55) + vec3(0.0, 0.035, 0.0), fireFlush * 0.7);
        #endif
    }
}
#endif
`;

export type GrassWord = "plenty" | "thinning" | "bare";

/** The page's word key for a level. */
export function grassKey(level: number): GrassKey {
    return ({plenty: "grassPlenty", thinning: "grassThinning", bare: "grassBare"} as const)[grassWord(level)];
}

/** The engine's thresholds (AnimalDex vegetation.ts THINNING_BELOW, BARE_BELOW). */
export function grassWord(level: number): GrassWord {
    return level < 0.15 ? "bare" : level < 0.5 ? "thinning" : "plenty";
}

/** The record's vegetation as the scene keeps it: each `island|zone`'s level (grass and browse), null while off. */
export type ArkVegetation = {day: number | null; levels: Map<string, number>};

/** The read's body (`{vegetation: {day, zones: {"wild|grassland": {level, grass?, ...}}} | null}`) decoded, or null. */
export function decodeVegetation(raw: unknown): ArkVegetation | null {
    if (!raw || typeof raw !== "object") return null;
    const zones = (raw as {zones?: unknown}).zones;
    if (!zones || typeof zones !== "object" || Array.isArray(zones)) return null;
    const levels = new Map<string, number>();
    for (const [key, value] of Object.entries(zones as Record<string, unknown>)) {
        const level = Number((value as {level?: unknown} | null)?.level);
        if (/^[a-z_]+\|[a-z_]+$/.test(key) && Number.isFinite(level)) levels.set(key, Math.min(Math.max(level, 0), 1));
    }
    if (!levels.size) return null;
    const day = Number((raw as {day?: unknown}).day);
    return {day: Number.isFinite(day) ? day : null, levels};
}

/** The wild island's levels laid into the uniform (zones without a patch stay lush). */
export function setGrazedLevels(vegetation: ArkVegetation | null) {
    const out = ARK_GRAZED.value;
    out.fill(1);
    if (!vegetation) return;
    GRAZED_ZONES.forEach((zone, i) => {
        const level = vegetation.levels.get(`wild|${zone}`);
        if (level !== undefined && i < out.length) out[i] = level;
    });
}

/**
 * Thins, shortens and dries a grass material's tufts by their zone's level, once `ARK_GRAZED` is defined on it
 * (`material.defines.ARK_GRAZED`; the tufts' `arkGrassZone` attribute then exists). Before that, nothing is injected.
 * Put after `withGrassPress` (it hooks the same place, after the press).
 */
export function withGrazing<M extends Material>(material: M): M {
    const base = material.onBeforeCompile.bind(material);
    const key = material.customProgramCacheKey.bind(material);
    material.customProgramCacheKey = () => (material.defines?.ARK_GRAZED ? `${key()}-grazed${material.defines?.ARK_DROUGHT ? "-drought" : ""}` : key());
    material.onBeforeCompile = (shader, renderer) => {
        base(shader, renderer);
        if (!material.defines?.ARK_GRAZED) return;
        shader.uniforms.arkGrazed = ARK_GRAZED;
        const drought = Boolean(material.defines?.ARK_DROUGHT);
        if (drought) {
            shader.uniforms.arkDroughtDry = ARK_DROUGHT_DRY;
            shader.uniforms.arkDroughtFlush = ARK_DROUGHT_FLUSH;
            Object.assign(shader.uniforms, {arkFireMap: ARK_FIRE_MAP, arkFireRect: ARK_FIRE_RECT, arkFireCells: ARK_FIRE_CELLS, arkFireClock: ARK_FIRE_CLOCK, arkFireLife: ARK_FIRE_LIFE});
        }
        shader.vertexShader = shader.vertexShader.replace("#include <common>", `#include <common>
uniform float arkGrazed[16];
attribute float arkGrassZone;${drought ? `\nuniform float arkDroughtDry[16];\nuniform float arkDroughtFlush[16];${FIRE_GLSL_COMMON}` : ""}`).replace("#include <project_vertex>", `${drought ? DROUGHT_GLSL : ""}#ifdef USE_INSTANCING
{
    float grazedLevel = arkGrazed[int(arkGrassZone + 0.5)];
    if (grazedLevel < 0.999) {
        vec2 grazedRoot = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xz;
        float grazedHash = fract(sin(dot(grazedRoot, vec2(12.9898, 78.233))) * 43758.5453);
        // Lush (half of what the ground holds, or more): every tuft. Grazed bare: one in seven, cropped short.
        float grazedKeep = 0.15 + 0.85 * smoothstep(0.05, 0.5, grazedLevel);
        float grazedTall = mix(0.3, 1.0, smoothstep(0.08, 0.6, grazedLevel));
        transformed.y *= grazedTall;
        if (grazedHash > grazedKeep) transformed = vec3(0.0);
        #ifdef USE_COLOR
        vColor.rgb = mix(vColor.rgb, vColor.rgb * vec3(1.18, 1.0, 0.55) + vec3(0.06, 0.04, 0.0), 1.0 - smoothstep(0.1, 0.6, grazedLevel));
        #endif
    }
}
#endif
#include <project_vertex>`);
    };
    return material;
}


/**
 * Drought drawn (lane ark-env-scene; ~/AnimalDex-work/ark-env/DESIGN.md §3.4, D-ENV-1 (c)): the record's drought
 * (`drought.ts`, behind the app switch `ark_environment`) on the wild island's ground, water and grass.
 *
 *   - The dry map: one small texture over the wild island (DRY_MAP_SIZE² texels; R how dry, G the green flush, B the
 *     ground the returning rains have wet), each texel its drought zones' looks by how much of each zone it is (the
 *     world's own zone weights, sampled once on the first drought). Rewritten only when a look changes (the rains' front
 *     moves with the shared Ark clock).
 *   - The ground (`terrain.ts`, WebGL): parched colour, pale cracked clay on open ground, banks and wet mud (a cell
 *     pattern, its cracks fading out where a pixel is bigger than a crack), the shrunk pools' exposed beds with a pale
 *     mineral line at the old waterline; the calendar's wetness and puddles dried by the drought, the returning rains'
 *     own wet; the green flush after.
 *   - The fresh water (`terrain.ts`'s lake, river and pools): the shallowest margin drawn back by the drought (a pool
 *     shrinks, a lake's edge recedes); the floaters stay on the water, which keeps its level.
 *   - The grass tufts (`grass-grazed.ts`, WebGL and the WebGPU port): straw, sparser and shorter; the flush after.
 *   - The weather at the view (`drought.ts` droughtWeather, through the liveliness layer): rain thinned to the drought's
 *     share, the returning rains' spell, dust haze.
 *
 * Lazy: nothing is built and no material changes until a drought is shown. With the switch off, `setDrought` is never
 * called and the scene is exactly as before.
 */

import {DataTexture, LinearFilter, RGBAFormat, Vector4, type Material, type ShaderMaterial} from "three";
import {GRAZED_ZONES} from "@/ark-scene/grass-grazed";
import {DROUGHT_ZONES, clamp01, droughtHash, droughtLooks, droughtShows, smoothstep, type ArkDrought, type DroughtLook} from "@/ark-scene/drought";
import {arkWorld, sampleGround, TERRAIN_HALF} from "@/ark-scene/world";
import {freshFrom, freshLevelFrom} from "@/ark-scene/water-level";
import {ARK_BLOOM_MAP, ARK_BLOOM_RECT, ARK_DROUGHT_DRY, ARK_DROUGHT_FLUSH, ARK_FIRE_CELLS, ARK_FIRE_CLOCK, ARK_FIRE_LIFE, ARK_FIRE_MAP, ARK_FIRE_RECT, FIRE_GLSL_COMMON} from "@/ark-scene/env-uniforms";
import {BLOOM_GRASS_GLSL, BLOOM_GROUND_GLSL, BLOOM_PARS, BLOOM_TREE_FRAGMENT, BLOOM_TREE_VERTEX} from "@/ark-scene/bloom-glsl";
import type {ArkZone} from "@/ark-scene/types";

/** The dry map's texels across the wild island (about 4 m each on v3's 528 m square). */
export const DRY_MAP_SIZE = 128;

/** The map shared by the ground and the water: its texture and its square (x, z of its corner, its size, 1 once on). */
export const ARK_DRY_MAP = {value: (() => {
    const t = new DataTexture(new Uint8Array(4), 1, 1, RGBAFormat);
    t.needsUpdate = true;
    return t;
})()};
export const ARK_DRY_RECT = {value: new Vector4(0, 0, 1, 0)};

/** What the view's ground is, of the drought's looks (each zone's by how much of it the ground there is). */
export type DroughtHere = {severity: number; dry: number; rain: number; wet: number; flush: number};
const NOTHING: DroughtHere = {severity: 0, dry: 0, rain: 0, wet: 0, flush: 0};

/** The world's zone weights on the map's texels, for the drought zones (sampled once), and where fresh water lies (its surface). */
export type Weights = {size: number; minX: number; minZ: number; span: number; zones: Map<ArkZone, Float32Array>; /** 0-1 fresh water (0.5 and up: drawn water). */ fresh: Float32Array; /** The fresh water's surface there (m). */ freshLevel: Float32Array};

/** Samples the world's zone weights over the wild island's square (`sampleGround`): the dry map's footing. Pure but for the world. */
export function droughtWeights(size = DRY_MAP_SIZE, half = TERRAIN_HALF): Weights {
    const span = half * 2;
    const minX = -half;
    const minZ = -half;
    const zones = new Map<ArkZone, Float32Array>(DROUGHT_ZONES.map((zone) => [zone, new Float32Array(size * size)]));
    const fresh = new Float32Array(size * size);
    const freshLevel = new Float32Array(size * size);
    for (let row = 0; row < size; row++) {
        for (let col = 0; col < size; col++) {
            const x = minX + ((col + 0.5) / size) * span;
            const z = minZ + ((row + 0.5) / size) * span;
            const sample = sampleGround(x, z);
            // (Only land: the sea round the island is no zone's ground to dry.)
            const land = clamp01(sample.land ?? 1) * (sample.height > -0.5 ? 1 : 0);
            const weights = sample.weights as Partial<Record<ArkZone, number>>;
            zones.forEach((out, zone) => {
                out[row * size + col] = (weights[zone] ?? 0) * land;
            });
            fresh[row * size + col] = freshFrom(sample, x, z);
            freshLevel[row * size + col] = freshLevelFrom(sample);
        }
    }
    return {size, minX, minZ, span, zones, fresh, freshLevel};
}

let sharedWeights: {world: unknown; weights: Weights} | null = null;
/** The island's weights at the dry map's size, sampled once per world and shared by the drought, the blooms and the swarms. */
export function envWeights(): Weights {
    const world = arkWorld();
    if (!sharedWeights || sharedWeights.world !== world) sharedWeights = {world, weights: droughtWeights()};
    return sharedWeights.weights;
}

/** A zone's front: the direction it crosses the zone (hashed from the zone and the day its rains are back) and the zone's extent along it. */
function frontLine(weights: Weights, zone: ArkZone, until: number | null): {cos: number; sin: number; from: number; to: number} {
    const angle = droughtHash(`drought-front|${zone}|${until ?? 0}`) * Math.PI * 2;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const w = weights.zones.get(zone)!;
    let from = Infinity;
    let to = -Infinity;
    for (let row = 0; row < weights.size; row++) {
        for (let col = 0; col < weights.size; col++) {
            if (w[row * weights.size + col] < 0.3) continue;
            const x = weights.minX + ((col + 0.5) / weights.size) * weights.span;
            const z = weights.minZ + ((row + 0.5) / weights.size) * weights.span;
            const s = x * cos + z * sin;
            from = Math.min(from, s);
            to = Math.max(to, s);
        }
    }
    return Number.isFinite(from) ? {cos, sin, from, to} : {cos, sin, from: 0, to: 0};
}

/** How far the front has passed a point at `s` along its line (1 behind it, 0 ahead), its progress `front` (0-1). */
function passed(line: {from: number; to: number}, front: number, s: number): number {
    const edge = line.from - 20 + (line.to - line.from + 40) * front;
    return smoothstep(edge + 14, edge - 14, s);
}

/**
 * The dry map's texels (RGBA bytes) for the zones' looks: R dry, G flush, B the returning rains' wet, A 255. Pure, so a
 * test can hold it: the same looks give the same bytes on every page.
 */
export function dryMapBytes(weights: Weights, looks: ReadonlyMap<ArkZone, DroughtLook>, fronts: ReadonlyMap<ArkZone, {cos: number; sin: number; from: number; to: number}>, out = new Uint8Array(weights.size * weights.size * 4)): Uint8Array {
    const n = weights.size * weights.size;
    const dry = new Float32Array(n);
    const flush = new Float32Array(n);
    const wet = new Float32Array(n);
    looks.forEach((look, zone) => {
        const w = weights.zones.get(zone);
        if (!w) return;
        const line = fronts.get(zone);
        for (let i = 0; i < n; i++) {
            const k = w[i];
            if (k <= 0) continue;
            dry[i] += k * look.dry;
            flush[i] += k * look.flush;
            if (look.wet > 0 && line) {
                const col = i % weights.size;
                const row = (i - col) / weights.size;
                const x = weights.minX + ((col + 0.5) / weights.size) * weights.span;
                const z = weights.minZ + ((row + 0.5) / weights.size) * weights.span;
                wet[i] += k * look.wet * passed(line, look.front, x * line.cos + z * line.sin);
            }
        }
    });
    for (let i = 0; i < n; i++) {
        out[i * 4] = Math.round(clamp01(dry[i]) * 255);
        out[i * 4 + 1] = Math.round(clamp01(flush[i]) * 255);
        out[i * 4 + 2] = Math.round(clamp01(wet[i]) * 255);
        out[i * 4 + 3] = 255;
    }
    return out;
}

/** The ground's drought (GLSL, after the sea and fresh-water beds, before the meadow's gusts and the rain's wet). */
function groundGlsl(fresh: string): string {
    return `
    // The environment layer (\`drought-look.ts\`): a zone in drought, its pools shrunk, its ground cracked; the flush after.
    vec2 arkDryUv = (world.xz - arkDryRect.xy) / arkDryRect.z;
    vec4 arkDryAt = texture2D(arkDryMap, clamp(arkDryUv, 0.0, 1.0)) * step(0.0, arkDryUv.x) * step(arkDryUv.x, 1.0) * step(0.0, arkDryUv.y) * step(arkDryUv.y, 1.0);
    float arkDryVis = arkDryAt.r;
    float arkFrontWet = arkDryAt.b;
    float arkAboveWater = smoothstep(0.02, 0.25, world.y - mix(envSeaLevel, ${fresh}, step(0.5, vArkRock.z)));
    if (arkDryVis > 0.002) {
        // A pool's margin the drought has drawn back from (the water is not drawn there: fresh under 0.5 + 0.45 dry).
        float arkShrink = ${SHRINK.toFixed(2)} * arkDryVis;
        float arkRim = step(0.5, vArkRock.z) * (1.0 - smoothstep(0.5 + arkShrink - 0.04, 0.5 + arkShrink, vArkRock.z));
        float arkExposed = max(arkAboveWater, arkRim);
        float arkOpen = clamp(vArkLayers2.y + vArkLayers2.z + mudW + arkRim, 0.0, 1.0) * (1.0 - snowW) * (1.0 - 0.6 * sandW);
        // Parched: the living green gone out of everything on dry land.
        float arkLuma = dot(ground, vec3(0.299, 0.587, 0.114));
        ground = mix(ground, vec3(arkLuma) * vec3(1.36, 1.12, 0.72) + vec3(0.025, 0.018, 0.0), arkDryVis * 0.55 * arkExposed * (1.0 - snowW));
        // Pale dry clay on the open ground, the banks and the wet mud; the exposed bed most of all.
        vec3 arkClay = vec3(0.47, 0.35, 0.2) * (0.82 + 0.34 * arkFbm(p * 0.21 + 3.0));
        ground = mix(ground, arkClay, clamp(arkDryVis * arkOpen * 0.55 + arkRim * 0.85, 0.0, 1.0) * arkExposed);
        // Mud cracks: plates about half a metre across, their cracks dark; never thinner than a pixel and a half, fading
        // out where the plates themselves are only a few pixels across.
        float arkCrackFade = 1.0 - smoothstep(0.03, 0.12, arkPixel);
        float arkCracksW = smoothstep(0.25, 0.65, arkDryVis) * max(arkOpen, arkRim) * arkExposed * arkCrackFade;
        if (arkCracksW > 0.01) {
            vec2 q = p * 1.9;
            vec2 ci = floor(q);
            vec2 cf = fract(q);
            float d1 = 8.0;
            float d2 = 8.0;
            for (int y = -1; y <= 1; y++) {
                for (int x = -1; x <= 1; x++) {
                    vec2 g = vec2(float(x), float(y));
                    vec2 o = vec2(arkHash(ci + g + 2.7), arkHash(ci + g + 31.1)) * 0.85 + 0.075;
                    vec2 r = g + o - cf;
                    float d = dot(r, r);
                    if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) { d2 = d; }
                }
            }
            float arkEdge = sqrt(d2) - sqrt(d1);
            float arkCrackW = max(0.035 + 0.05 * (1.0 - arkDryVis), 3.0 * arkPixel);
            float arkCrack = 1.0 - smoothstep(arkCrackW * 0.45, arkCrackW, arkEdge);
            // (Some cracks deeper and darker than others, in broad patches, so the plates never read as tiles.)
            ground *= 1.0 - 0.62 * arkCrack * arkCracksW * (0.5 + 0.5 * arkNoise(p * 0.6 + 4.2));
            // Each plate's top a little lighter, its edges curled up and pale.
            ground = mix(ground, ground * 1.1 + 0.015, (1.0 - arkCrack) * smoothstep(0.06, 0.2, arkEdge) * arkCracksW * 0.35);
        }
        // The old waterline: a pale band of dried scum and salts where the pool's edge stood.
        float arkLine = step(0.5, vArkRock.z) * smoothstep(0.5 + arkShrink - 0.09, 0.5 + arkShrink - 0.03, vArkRock.z) * (1.0 - smoothstep(0.5 + arkShrink - 0.03, 0.5 + arkShrink, vArkRock.z));
        ground = mix(ground, vec3(0.62, 0.58, 0.5), arkLine * arkDryVis * 0.3);
        // Dry banks are not dark and wet.
        arkWet = mix(arkWet, arkWet * 0.15, arkDryVis * arkExposed);
    }
    if (arkDryAt.g > 0.002) {
        // The flush after the rains: new shoots, a vivid green over the land that was straw.
        float arkFlushLuma = dot(ground, vec3(0.299, 0.587, 0.114));
        ground = mix(ground, vec3(arkFlushLuma) * vec3(0.66, 1.08, 0.44) + vec3(0.0, 0.014, 0.0), arkDryAt.g * 0.55 * (1.0 - 0.7 * sandW) * (1.0 - snowW) * arkAboveWater);
    }
    // A wildfire (\`wildfire-look.ts\`): the flames' glow and embers as the front passes, the black scar with its grey ash,
    // fading into the green flush. (Its cell edges softened: the map read a metre or so off, by the ground's own noise.)
    {
        vec4 arkFire = arkFireAt(world.xz + (vec2(arkFbm(p * 0.35), arkFbm(p * 0.35 + 7.1)) - 0.5) * 2.2);
        if (arkFire.x >= 0.0) {
            float arkNow = arkFireClock.x;
            float arkFlame = arkFireClock.z;
            float arkFireSpan = max(arkFire.z - arkFire.y, 1.0);
            float arkScar = 1.0 - smoothstep(arkFire.y, arkFire.y + arkFireSpan * 0.4, arkNow);
            float arkBurnIn = smoothstep(0.0, arkFlame * 0.5, arkFire.x);
            // Black char, with white-grey ash where the fuel lay thickest (soft drifts, never blocks).
            float arkAsh = smoothstep(0.55, 0.8, arkFbm(p * 0.7 + 2.0)) * 0.55 + smoothstep(0.7, 0.9, arkFbm(p * 3.1 - 1.0)) * 0.25;
            vec3 arkChar = mix(vec3(0.02, 0.018, 0.016), vec3(0.2, 0.19, 0.18), arkAsh);
            ground = mix(ground, arkChar, arkScar * arkBurnIn * 0.94 * (1.0 - snowW) * arkAboveWater);
            float arkFireFlush = smoothstep(arkFire.y + 0.5, arkFire.y + 6.0, arkNow) * (1.0 - smoothstep(arkFire.z - arkFireSpan * 0.3, arkFire.z, arkNow));
            float arkFireLuma = dot(ground, vec3(0.299, 0.587, 0.114));
            ground = mix(ground, vec3(arkFireLuma) * vec3(0.6, 1.12, 0.42) + vec3(0.0, 0.03, 0.0), arkFireFlush * 0.6 * arkAboveWater);
            // The burning band just behind the flames, and embers (round, a few per square metre) glowing a while after.
            float arkGlow = (1.0 - smoothstep(0.0, arkFlame * 0.5, arkFire.x)) * step(arkNow, arkFire.y + arkFlame);
            vec2 arkEmberCell = floor(p * 2.5);
            float arkEmberDot = 1.0 - smoothstep(0.12, 0.28, length(fract(p * 2.5) - 0.5 - (vec2(arkHash(arkEmberCell + 1.7), arkHash(arkEmberCell + 5.9)) - 0.5) * 0.4));
            float arkEmber = step(0.9, arkHash(arkEmberCell)) * arkEmberDot * (1.0 - smoothstep(arkFlame, arkFlame * 6.0, arkFire.x)) * (0.55 + 0.45 * sin(arkTime * 6.0 + arkHash(arkEmberCell + 3.3) * 40.0));
            totalEmissiveRadiance += vec3(1.0, 0.3, 0.05) * (arkGlow * 1.1 + arkEmber * 1.3) * arkAboveWater;
            arkWet *= 1.0 - arkScar * arkBurnIn;
        }
    }
${BLOOM_GROUND_GLSL}
    // The calendar's wet dried by the drought; the returning rains' own wet and puddles.
    float arkDroughtWetness = max(envWetness * (1.0 - arkDryVis), arkFrontWet);
    float arkDroughtPuddles = max(envPuddles * (1.0 - arkDryVis), arkFrontWet * 0.65);
    arkWet = max(arkWet, arkFrontWet * 0.6 * arkAboveWater);
`;
}

/** How far into the fresh water's margin (its 0.5-1 ramp) a full drought draws the water back. */
export const SHRINK = 0.32;

/** The anchor in the ground's fragment shader (`terrain.ts`): the drought goes in just before it. */
export const GROUND_ANCHOR = "    // LOOK brief 3 item 4: a gust running over a meadow";
/** The fresh water's discard (`terrain.ts` WATER_FRAGMENT): the shrink goes in just after it. */
export const WATER_ANCHOR = "if (freshMode * (fresh - 0.5) < 0.0) discard;";

/**
 * The ground's shader with the drought in (`ARK_DROUGHT` defined): the GLSL before the anchor, and after it every read of
 * the calendar's wetness and puddles the drought's local ones. Returns the shader unchanged when an anchor is missing.
 */
export function droughtGroundShader(fragment: string): string {
    const at = fragment.indexOf(GROUND_ANCHOR);
    if (at < 0 || !fragment.includes("uniform float envWetness;")) return fragment;
    const fresh = fragment.includes("varying float vArkFreshLevel;") ? "vArkFreshLevel" : "0.0";
    const head = fragment.slice(0, at).replace("uniform float envWetness;", `uniform float envWetness;\nuniform sampler2D arkDryMap;\nuniform vec4 arkDryRect;${FIRE_GLSL_COMMON}${BLOOM_PARS}`);
    const tail = fragment.slice(at).replace(/\benvWetness\b/g, "arkDroughtWetness").replace(/\benvPuddles\b/g, "arkDroughtPuddles");
    return head + groundGlsl(fresh) + tail;
}

/** The fresh water's shader with the drought's shrink in. Unchanged when the anchor is missing. */
export function droughtWaterShader(fragment: string): string {
    if (!fragment.includes(WATER_ANCHOR) || !fragment.includes("uniform float freshMode;")) return fragment;
    return fragment.replace("uniform float freshMode;", "uniform float freshMode;\nuniform sampler2D arkDryMap;\nuniform vec4 arkDryRect;").replace(WATER_ANCHOR, `${WATER_ANCHOR}
    // The environment layer (\`drought-look.ts\`): in a drought the shallowest margin of the pool is gone.
    if (freshMode > 0.0) {
        vec2 arkDryUv = (vWorld.xz - arkDryRect.xy) / arkDryRect.z;
        float arkDryHere = texture2D(arkDryMap, clamp(arkDryUv, 0.0, 1.0)).r;
        if (fresh < 0.5 + ${SHRINK.toFixed(2)} * arkDryHere) discard;
    }`);
}

/** Hooks the ground material: once `ARK_DROUGHT` is defined, its shader takes the drought (one recompile). */
function hookGround(material: Material): void {
    const base = material.onBeforeCompile.bind(material);
    const key = material.customProgramCacheKey.bind(material);
    material.customProgramCacheKey = () => `${key()}-drought`;
    material.onBeforeCompile = (shader, renderer) => {
        base(shader, renderer);
        shader.uniforms.arkDryMap = ARK_DRY_MAP;
        shader.uniforms.arkDryRect = ARK_DRY_RECT;
        Object.assign(shader.uniforms, FIRE_UNIFORMS, BLOOM_UNIFORMS);
        shader.fragmentShader = droughtGroundShader(shader.fragmentShader);
    };
    material.defines = {...(material.defines ?? {}), ARK_DROUGHT: 1};
    material.needsUpdate = true;
}

/** Hooks the fresh water (a ShaderMaterial): its own text takes the shrink. */
function hookWater(material: ShaderMaterial): void {
    material.uniforms.arkDryMap = ARK_DRY_MAP;
    material.uniforms.arkDryRect = ARK_DRY_RECT;
    material.fragmentShader = droughtWaterShader(material.fragmentShader);
    material.defines = {...(material.defines ?? {}), ARK_DROUGHT: 1};
    material.needsUpdate = true;
}

const hooked = new WeakSet<Material>();

const FIRE_UNIFORMS = {arkFireMap: ARK_FIRE_MAP, arkFireRect: ARK_FIRE_RECT, arkFireCells: ARK_FIRE_CELLS, arkFireClock: ARK_FIRE_CLOCK, arkFireLife: ARK_FIRE_LIFE};
const BLOOM_UNIFORMS = {arkBloomMap: ARK_BLOOM_MAP, arkBloomRect: ARK_BLOOM_RECT};

/**
 * The environment layer's tufts (lane ark-env-scene; moved here from `grass-grazed.ts` by ark-env-scene2, so the scene's
 * static code carries none of it): in a zone in drought the grass cures to straw (yellow, some tufts dead grey), shortens
 * and thins (a share of tufts by a hash of where each stands, so the same ones go first); after the rains, a green flush;
 * burnt to black stubble by a fire, regrowing; a superbloom's flowering clumps (`bloom-glsl.ts`). Before the grazing's own
 * thinning, so both apply.
 */
export const GRASS_GLSL = `#ifdef USE_INSTANCING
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
${BLOOM_GRASS_GLSL}
}
#endif
`;

/** Where the grass's environment goes: just before `grass-grazed.ts` withGrazing's own block (its first line). */
export const GRASS_ANCHOR = "#ifdef USE_INSTANCING\n{\n    float grazedLevel";

/** The grazed grass's vertex shader with the environment in (declarations after the grazing's, the block before it). Unchanged without the anchors. */
export function envGrassShader(vertex: string): string {
    const decl = "attribute float arkGrassZone;";
    if (!vertex.includes(GRASS_ANCHOR) || !vertex.includes(decl)) return vertex;
    return vertex.replace(decl, `${decl}\nuniform float arkDroughtDry[16];\nuniform float arkDroughtFlush[16];${FIRE_GLSL_COMMON}${BLOOM_PARS}`).replace(GRASS_ANCHOR, `${GRASS_GLSL}${GRASS_ANCHOR}`);
}

/** Hooks the grass (once grazing has given its tufts their zones, `ARK_GRAZED`): its shader takes the environment (one recompile). */
function hookGrass(material: Material): void {
    const base = material.onBeforeCompile.bind(material);
    const key = material.customProgramCacheKey.bind(material);
    material.customProgramCacheKey = () => `${key()}-env`;
    material.onBeforeCompile = (shader, renderer) => {
        base(shader, renderer);
        if (!material.defines?.ARK_GRAZED) return;
        Object.assign(shader.uniforms, {arkDroughtDry: ARK_DROUGHT_DRY, arkDroughtFlush: ARK_DROUGHT_FLUSH}, FIRE_UNIFORMS, BLOOM_UNIFORMS);
        shader.vertexShader = envGrassShader(shader.vertexShader);
    };
    material.defines = {...material.defines, ARK_DROUGHT: 1};
    material.needsUpdate = true;
}

/** Where the trees' blooms go (`asset-trees.ts` windMaterial): the vertex's local point, the fragment's colouring's end. */
export const TREE_VERTEX_ANCHOR = "    vArkLocal = position;";
export const TREE_FRAGMENT_ANCHOR = "#include <normal_fragment_begin>";

/** A tree material's shaders with the blooms in (`bloom-glsl.ts`). Unchanged without the anchors. */
export function envTreeShader(shader: {vertexShader: string; fragmentShader: string}): void {
    if (!shader.vertexShader.includes(TREE_VERTEX_ANCHOR) || !shader.fragmentShader.includes(TREE_FRAGMENT_ANCHOR) || !shader.fragmentShader.includes("float arkLeafyF")) return;
    shader.vertexShader = shader.vertexShader.replace("varying vec3 vArkLocal;", "varying vec3 vArkLocal;\nvarying vec3 vArkBloomRoot;\nvarying vec3 vArkBloomWorld;").replace(TREE_VERTEX_ANCHOR, `${TREE_VERTEX_ANCHOR}${BLOOM_TREE_VERTEX}`);
    shader.fragmentShader = shader.fragmentShader.replace("varying vec3 vArkLocal;", `varying vec3 vArkLocal;\nvarying vec3 vArkBloomRoot;\nvarying vec3 vArkBloomWorld;${BLOOM_PARS}`).replace(TREE_FRAGMENT_ANCHOR, `${BLOOM_TREE_FRAGMENT}${TREE_FRAGMENT_ANCHOR}`);
}

/** Hooks a tree material (the asset trees' wind materials): the blooms (one recompile, the first bloom shown). */
function hookTree(material: Material): void {
    const base = material.onBeforeCompile.bind(material);
    const key = material.customProgramCacheKey.bind(material);
    material.customProgramCacheKey = () => `${key()}-env`;
    material.onBeforeCompile = (shader, renderer) => {
        base(shader, renderer);
        Object.assign(shader.uniforms, BLOOM_UNIFORMS);
        envTreeShader(shader);
    };
    material.needsUpdate = true;
}

/**
 * Each material takes the environment layer once (its one recompile): the ground and the fresh water (drought, wildfire,
 * blooms), the grass once grazing has given its tufts their zones, and (`trees`: only once a bloom is shown) the trees.
 */
export function hookEnvironment(targets: SceneDroughtTargets, trees = false): void {
    if (targets.ground && !hooked.has(targets.ground)) {
        hookGround(targets.ground);
        hooked.add(targets.ground);
    }
    if (targets.water && !hooked.has(targets.water)) {
        hookWater(targets.water);
        hooked.add(targets.water);
    }
    const grass = targets.grass();
    if (grass && !hooked.has(grass) && grass.defines?.ARK_GRAZED) {
        hookGrass(grass);
        hooked.add(grass);
    }
    if (trees) {
        for (const tree of targets.trees?.() ?? []) {
            if (hooked.has(tree)) continue;
            hookTree(tree);
            hooked.add(tree);
        }
    }
}

export type SceneDroughtTargets = {
    /** The wild island's ground material (`Landscape.groundMaterial`). */
    ground: Material | null;
    /** The lake's, river's and pools' water (`ark-fresh-water`). */
    water: ShaderMaterial | null;
    /** The grass tufts' material, once grazing has given them their zone (`ARK_GRAZED` defined). */
    grass: () => Material | null;
    /** The asset trees' materials (`asset-trees.ts` AssetTrees.envMaterials), for the blooms. */
    trees?: () => readonly Material[];
};

/**
 * The scene's drought: the record kept (`drought.ts` DroughtRecord, fed by the page), looked at on the shared Ark day, laid
 * into the dry map and the grass's uniforms, and asked by the weather what the view's ground is.
 */
export class SceneDrought {
    private weights: Weights | null = null;
    private fronts = new Map<ArkZone, {cos: number; sin: number; from: number; to: number}>();
    private looks = new Map<ArkZone, DroughtLook>();
    private bytes: Uint8Array | null = null;
    private texture: DataTexture | null = null;
    private key = "";

    constructor(private readonly targets: SceneDroughtTargets) {}

    /** The looks at Ark day `day` (the shared clock), drawn; true when anything shows. */
    update(drought: ArkDrought | null, day: number): boolean {
        const looks = droughtLooks(drought, day);
        const shows = droughtShows(looks);
        if (!shows && !this.texture) return false;
        // Rewritten only when a look moves by more than a texel's step.
        const key = Array.from(looks).map(([zone, l]) => `${zone}:${Math.round(l.dry * 255)},${Math.round(l.flush * 255)},${Math.round(l.wet * 255)},${Math.round(l.front * 255)},${Math.round(l.rain * 255)}`).join("|");
        this.looks = looks;
        if (key === this.key) return shows;
        this.key = key;
        this.weights ??= envWeights();
        for (const zone of Array.from(looks.keys())) {
            const until = drought?.zones.get(zone)?.until ?? null;
            const id = `${zone}|${until}`;
            const known = this.fronts.get(zone) as ({cos: number; sin: number; from: number; to: number; id?: string} | undefined);
            if (!known || known.id !== id) this.fronts.set(zone, {...frontLine(this.weights, zone, until), id} as never);
        }
        this.bytes = dryMapBytes(this.weights, looks, this.fronts, this.bytes ?? undefined);
        if (!this.texture) {
            this.texture = new DataTexture(this.bytes, this.weights.size, this.weights.size, RGBAFormat);
            this.texture.magFilter = LinearFilter;
            this.texture.minFilter = LinearFilter;
            this.texture.flipY = false;
            ARK_DRY_MAP.value = this.texture;
            ARK_DRY_RECT.value.set(this.weights.minX, this.weights.minZ, this.weights.span, 1);
        }
        this.texture.needsUpdate = true;
        // The grass's uniforms, by zone.
        ARK_DROUGHT_DRY.value.fill(0);
        ARK_DROUGHT_FLUSH.value.fill(0);
        looks.forEach((look, zone) => {
            const i = GRAZED_ZONES.indexOf(zone);
            if (i < 0 || i >= 16) return;
            ARK_DROUGHT_DRY.value[i] = look.dry;
            ARK_DROUGHT_FLUSH.value[i] = look.flush;
        });
        this.hook();
        return shows;
    }

    private hook() {
        hookEnvironment(this.targets);
    }

    /** What the ground at (x, z) is of the drought's looks now (the weather at the view). */
    here(x: number, z: number): DroughtHere {
        const weights = this.weights;
        if (!weights || !this.looks.size) return NOTHING;
        const u = (x - weights.minX) / weights.span;
        const v = (z - weights.minZ) / weights.span;
        if (u < 0 || u > 1 || v < 0 || v > 1) return NOTHING;
        const col = Math.min(Math.max(Math.floor(u * weights.size), 0), weights.size - 1);
        const row = Math.min(Math.max(Math.floor(v * weights.size), 0), weights.size - 1);
        const i = row * weights.size + col;
        const out = {severity: 0, dry: 0, rain: 0, wet: 0, flush: 0};
        this.looks.forEach((look, zone) => {
            const k = weights.zones.get(zone)?.[i] ?? 0;
            if (k <= 0) return;
            const line = this.fronts.get(zone);
            const behind = line ? passed(line, look.front, x * line.cos + z * line.sin) : 1;
            out.severity += k * look.severity;
            out.dry += k * look.dry;
            out.rain += k * look.rain * behind;
            out.wet += k * look.wet * behind;
            out.flush += k * look.flush;
        });
        return out;
    }

    /** The looks drawn now (tests, the golden page). */
    current(): ReadonlyMap<ArkZone, DroughtLook> {
        return this.looks;
    }

    dispose() {
        this.texture?.dispose();
    }
}

/**
 * SMALL LIFE as scenery (lane LOOK for coordinator 70, owner-approved 2026-12-05): the Ark's uncatalogued small life,
 * drawn as specks a few millimetres across, never a model, never anything that looks like one of the Ark's own kinds:
 *
 * - gnat and midge haze: swarms dancing over still fresh water and damp grass at dawn and dusk, on warm, still, dry
 *   evenings and mornings (male midges swarm over a marker at twilight: Downes 1969, Annu. Rev. Entomol. 14:271; their
 *   flight stops in wind over about 2–3 m/s); backlit by a low sun they catch the light;
 * - small flies circling carcasses and the big grazers (dung pats keep their own few, `meal-traces.ts`);
 * - insect specks lifting from the grass ahead of an animal walking through it (the insects cattle egrets follow
 *   grazers for: Heatwole 1965, Anim. Behav. 13:79);
 * - aphid dots on garden plants (seen only close to);
 * - plankton motes in the shallows (seen only close to).
 *
 * Tied to the engine's small-life foods (`ark_food_only_rules.smallLife`, AnimalDex
 * `supabase/functions/_shared/ark-ecology/food.ts` SEASONS and `vegetation.ts` AFO_GROWTH): insects follow the
 * invertebrate seasons and plankton the spring bloom, by the zone's biome and the Ark day, exactly as the engine's
 * `seasonFactor`. A small-life meal near the camera (an insect-eater foraging, a filter feeder at its food) has its specks
 * where its mouth goes down: its feeding motion is toward them; nothing is ever put in its mouth.
 *
 * Visual only and the same for every viewer: homes come from seeds, the shared clock and the animals' shared places.
 * Not tappable (no raycast), never counted as animals. One draw call of points, moved in the vertex shader; on every
 * tier (fewer on medium and low).
 */

import {BufferAttribute, BufferGeometry, type Mesh, NormalBlending, Points, ShaderMaterial, Vector3} from "three";
import {gpuObject} from "@/ark-scene/gpu/ports";
import {ARK_TIME} from "@/ark-scene/glsl";
import type {QualityTier} from "@/ark-scene/post";

// MARK: The engine's seasons (copied, cited)

/** food.ts SEASONS: insects (invertebrates) and plankton, by biome: 1 + amp·cos(2π(doy − peak)/365). */
export const SMALL_LIFE_SEASONS: Record<"insects" | "plankton", Record<string, {amp: number; peak: number}>> = {
    insects: {temperate: {amp: 0.6, peak: 196}, polar: {amp: 0.8, peak: 196}, arid: {amp: 0.6, peak: 105}, tropical: {amp: 0, peak: 0}, ocean: {amp: 0, peak: 0}},
    plankton: {temperate: {amp: 0.5, peak: 120}, ocean: {amp: 0.5, peak: 120}, polar: {amp: 0.8, peak: 180}, arid: {amp: 0.5, peak: 120}, tropical: {amp: 0, peak: 0}}
};

/** food.ts BIOME: a zone's biome for its seasons (every other zone is temperate). */
export function biomeOf(zone: string): string {
    return zone === "rainforest" || zone === "coral_reef" ? "tropical" : zone === "desert" ? "arid" : zone === "polar" ? "polar" : zone === "open_ocean" ? "ocean" : "temperate";
}

/** The engine's `seasonFactor` for insects or plankton in a zone on an Ark day (1 with no season). */
export function smallLifeSeason(food: "insects" | "plankton", zone: string, arkDay: number): number {
    const s = SMALL_LIFE_SEASONS[food][biomeOf(zone)];
    if (!s || !s.amp) return 1;
    const doy = ((arkDay % 365) + 365) % 365;
    return 1 + s.amp * Math.cos((2 * Math.PI * (doy - s.peak)) / 365);
}

/** The season as a share of its peak (0–1): how much of the small life is about. */
export function seasonShare(food: "insects" | "plankton", zone: string, arkDay: number): number {
    const s = SMALL_LIFE_SEASONS[food][biomeOf(zone)];
    return smallLifeSeason(food, zone, arkDay) / (1 + (s?.amp ?? 0));
}

// MARK: When

const smooth = (e0: number, e1: number, x: number) => {
    const t = Math.min(Math.max((x - e0) / (e1 - e0), 0), 1);
    return t * t * (3 - 2 * t);
};

export type SmallLifeWeather = {/** Sun's height (degrees). */ elevation: number; cold: number; wind: number; rain: number; /** The clock's insects (rain, wind, fog). */ insects: number};

/**
 * The midge haze, 0–1: the twilights (the sun from 6° under the horizon to 12° over it, morning and evening), warm
 * (`cold` under ~0.45), still (gone by a moderate breeze, wind 0.35) and dry (gone in rain).
 */
export function hazeAmount(w: SmallLifeWeather, season: number): number {
    const e = w.elevation;
    const twilight = smooth(-6, -1, e) * (1 - smooth(8, 14, e));
    const warm = 1 - smooth(0.3, 0.48, w.cold);
    const still = 1 - smooth(0.15, 0.35, w.wind);
    const dry = 1 - smooth(0.02, 0.15, w.rain);
    return Math.min(Math.max(twilight * warm * still * dry * season, 0), 1);
}

/** The insects by day (flies, the specks from the grass, aphids): warm and dry, fewer in wind, few at night. */
export function insectAmount(w: SmallLifeWeather, season: number): number {
    const day = 0.15 + 0.85 * smooth(-4, 6, w.elevation);
    const warm = 1 - smooth(0.4, 0.65, w.cold);
    return Math.min(Math.max(day * warm * w.insects * season, 0), 1);
}

/** The haze's ground: over still fresh water (any depth, never the sea), mud, and damp grass (by how wet). */
export function hazeFit(weights: Partial<Record<string, number>>, waterDepth: number, wetness: number): number {
    const w = (k: string) => weights[k] ?? 0;
    if (w("seabed") > 0.3 || w("sand") + w("wet_sand") > 0.5 || w("snow") > 0.4) return 0;
    const water = waterDepth > 0.05 ? w("lakebed") : 0;
    return Math.min(1, water + w("mud") * 0.8 + (w("grass") + w("forest_floor") * 0.5) * smooth(0.2, 0.6, wetness));
}

/** Plankton's ground: shallows 5 cm to 1.5 m deep (fresh or sea). */
export function planktonFit(waterDepth: number): number {
    return smooth(0.03, 0.12, waterDepth) * (1 - smooth(1.2, 1.8, waterDepth));
}

/** Specks lift where there is grass or low cover to walk through. */
export function speckFit(weights: Partial<Record<string, number>>): number {
    return Math.min(1, (weights.grass ?? 0) + (weights.forest_floor ?? 0) * 0.5 + (weights.tilled ?? 0) * 0.4);
}

// MARK: The layer

/** The kinds (the shader's). */
export const SMALL_KIND = {haze: 0, flies: 1, specks: 2, aphids: 3, plankton: 4, feeding: 5} as const;
export type SmallKind = keyof typeof SMALL_KIND;

/** Its size (m): midges 2–3 mm, small flies 4–5 mm, leafhoppers 3 mm, aphids 2 mm, plankton 1.5 mm. Never over 5 mm. */
export const SMALL_SIZE: Record<SmallKind, number> = {haze: 0.0025, flies: 0.0048, specks: 0.003, aphids: 0.002, plankton: 0.0015, feeding: 0.003};

/** Groups × points per group, per tier: [haze swarms, fly anchors, walkers, plants, shallows, feeders]. */
const TIERS: Record<QualityTier, Record<SmallKind, [number, number]>> = {
    high: {haze: [8, 140], flies: [8, 10], specks: [8, 10], aphids: [12, 12], plankton: [12, 16], feeding: [8, 10]},
    medium: {haze: [6, 90], flies: [6, 8], specks: [6, 8], aphids: [8, 10], plankton: [8, 12], feeding: [6, 8]},
    low: {haze: [4, 56], flies: [4, 6], specks: [4, 6], aphids: [6, 8], plankton: [6, 8], feeding: [4, 6]}
};
const ORDER: SmallKind[] = ["haze", "flies", "specks", "aphids", "plankton", "feeding"];

/** An anchor the scene hands in each frame: where, the top of the ground (or water) there, its strength 0–1, its size (m). */
export type SmallAnchor = {key: string; x: number; y: number; z: number; on: number; size: number; water?: boolean};

/** A field's home: whether small life lives here (0–1) and the top of the ground or the water, and its zone. */
export type SmallHabitat = (x: number, z: number) => {haze: number; plankton: number; top: number; ground: number; zone: string};

const fract = (x: number) => x - Math.floor(x);
const hash = (i: number, k: number) => fract(Math.sin(i * 127.1 + k * 311.7) * 43758.5453);

/** The field's box (m): each swarm or shallows site keeps a home in its cell, found again as the view moves. */
const HAZE_BOX = 30;
const PLANKTON_BOX = 14;

const VERTEX = `
attribute float kindSeed;
attribute float on;
uniform float arkTime;
uniform float amounts[6];
uniform float pixelScale;
uniform vec3 sunDir;
uniform float glint;
uniform float debug;
varying float vAlpha;
varying vec3 vColour;
const float TAU = 6.2831853;
void main() {
    float kind = floor(kindSeed);
    float s = fract(kindSeed);
    float s2 = fract(s * 91.7);
    float s3 = fract(s * 53.3);
    float s4 = fract(s * 17.9);
    vec3 p = position;
    float alpha = 1.0;
    float size = 0.003;
    float far = 25.0;
    vec3 colour = vec3(0.07, 0.065, 0.055);
    float amount = 0.0;
    float t = arkTime;
    if (kind < 0.5) {
        // Midges: a loose ball 0.6-0.9 m across, each dancing up and down and to and fro, fast (a ghost swarm).
        amount = amounts[0];
        float w = 1.6 + 1.6 * s2;
        // (A column: denser at its heart, each one's own small loop round its place in it, bobbing up and down.)
        float rr = 0.3 * sqrt(s2);
        float th = s3 * TAU + sin(t * 0.11 + s) * 0.6;
        p.x += cos(th) * rr + sin(t * w + s * 40.0) * 0.1 + sin(t * 7.1 + s * 9.0) * 0.02 + sin(t * 0.13) * 0.12;
        p.z += sin(th) * rr + cos(t * w * 0.83 + s * 17.0) * 0.1 + cos(t * 6.3 + s * 5.0) * 0.02 + cos(t * 0.1) * 0.12;
        p.y += sin(t * (2.4 + 2.0 * s3) + s * 23.0) * 0.18 + (s4 - 0.5) * 0.7;
        size = 0.0025;
        far = 45.0;
        // (Their wings scatter the evening light: a soft grey shimmer, not black specks.)
        colour = vec3(0.34, 0.33, 0.30);
    } else if (kind < 1.5) {
        // Small flies: loops round what draws them, low, fast, settling on it now and then.
        amount = amounts[1];
        float r = (0.25 + 0.55 * s2) * on;
        float a = t * (2.2 + 2.4 * s3) * (s4 < 0.5 ? 1.0 : -1.0) + s * TAU;
        float settle = smoothstep(0.62, 0.7, fract(t / (5.0 + 4.0 * s) + s2)) * (1.0 - smoothstep(0.92, 1.0, fract(t / (5.0 + 4.0 * s) + s2)));
        float y = 0.12 + 0.7 * s3 + sin(t * 3.1 + s * 11.0) * 0.12;
        p.x += sin(a) * r * (1.0 - 0.75 * settle) + sin(t * 9.0 + s * 3.0) * 0.02;
        p.z += cos(a) * r * (1.0 - 0.75 * settle);
        p.y += mix(y, 0.02, settle);
        size = 0.0048;
    } else if (kind < 2.5) {
        // Specks lifting from the grass round a walker: a hop up and off, then down again (leafhoppers, small moths).
        amount = amounts[2];
        float period = 1.3 + 1.1 * s2;
        float u = fract(t / period + s * 7.0);
        float cycle = floor(t / period + s * 7.0);
        float h1 = fract(sin((cycle + s * 100.0) * 12.9898) * 43758.5453);
        float h2 = fract(sin((cycle + s * 100.0) * 78.233) * 43758.5453);
        float reach = on;
        vec2 from = vec2(h1 - 0.5, h2 - 0.5) * 2.0 * reach;
        vec2 dir = normalize(from + vec2(0.001));
        p.xz += from + dir * u * (0.4 + 0.6 * s3);
        p.y += sin(3.14159 * u) * (0.18 + 0.5 * s4) + 0.03;
        alpha = smoothstep(0.0, 0.08, u) * (1.0 - smoothstep(0.85, 1.0, u));
        colour = vec3(0.32, 0.30, 0.2);
        size = 0.003;
    } else if (kind < 3.5) {
        // Aphids: still dots on the plant, a few clustered on a stem (green).
        amount = amounts[3] * step(0.01, on);
        // (On the plant's top: a few centimetres across, sitting on the leaf.)
        p.xz += (vec2(s2, s4) - 0.5) * 0.07;
        p.y += s3 * 0.004;
        colour = vec3(0.30, 0.42, 0.14);
        size = 0.002;
        far = 7.0;
    } else if (kind < 4.5) {
        // Plankton: pale motes drifting just under the surface.
        amount = amounts[4] * on;
        p.x += (s2 - 0.5) * 1.6 + sin(t * 0.21 + s * 30.0) * 0.12;
        p.z += (s3 - 0.5) * 1.6 + cos(t * 0.17 + s * 20.0) * 0.12;
        p.y -= 0.03 + 0.25 * s4 + sin(t * 0.3 + s * 9.0) * 0.02;
        colour = vec3(0.86, 0.93, 0.78);
        size = 0.0015;
        far = 6.0;
    } else {
        // A small-life meal: the specks where the eater's mouth goes down (insects hopping in the grass), or motes in the
        // water at a filter feeder's mouth. Nothing is put in its mouth.
        amount = amounts[5];
        float water = step(on, -0.001);
        float r = abs(on);
        float period = 0.9 + 0.9 * s2;
        float u = fract(t / period + s * 5.0);
        float cycle = floor(t / period + s * 5.0);
        float h1 = fract(sin((cycle + s * 100.0) * 12.9898) * 43758.5453);
        float h2 = fract(sin((cycle + s * 100.0) * 78.233) * 43758.5453);
        p.xz += (vec2(h1, h2) - 0.5) * 2.0 * r;
        p.y += mix(sin(3.14159 * u) * (0.04 + 0.16 * s3) + 0.01, -0.05 - 0.15 * s4, water);
        alpha = mix(smoothstep(0.0, 0.1, u) * (1.0 - smoothstep(0.85, 1.0, u)), 1.0, water);
        colour = mix(vec3(0.3, 0.28, 0.18), vec3(0.86, 0.93, 0.78), water);
        size = mix(0.003, 0.0015, water);
        far = mix(20.0, 6.0, water);
    }
    vec4 view = modelViewMatrix * vec4(p, 1.0);
    float depth = max(-view.z, 0.05);
    // Its size on screen from its true size; under a pixel it stays a pixel and fades by its coverage.
    float px = size * pixelScale / depth;
    alpha *= min(px, 1.0) * step(fract(s * 13.1), amount) * (1.0 - smoothstep(far * 0.7, far, depth));
    if (kind < 1.5 && kind > 0.5) alpha *= step(0.01, on);
    if (kind < 0.5) alpha *= on;
    // Backlit by a low sun, a midge's wings catch the light (warm), the others a little.
    vec3 toEye = normalize(cameraPosition - (modelMatrix * vec4(p, 1.0)).xyz);
    float back = pow(max(dot(-toEye, sunDir), 0.0), 6.0) * glint;
    vColour = mix(colour, vec3(1.0, 0.86, 0.62), back * (kind < 0.5 ? 0.9 : 0.4));
    vAlpha = alpha;
    gl_PointSize = alpha > 0.002 ? max(px, 1.0) : 0.0;
    // (Development: every speck red and large, to see where each layer is.)
    if (debug > 0.5 && alpha > 0.002) { vAlpha = 1.0; vColour = vec3(1.0, 0.0, 0.0); gl_PointSize = 6.0; }
    gl_Position = projectionMatrix * view;
}`;

const FRAGMENT = `
varying float vAlpha;
varying vec3 vColour;
void main() {
    float r = length(gl_PointCoord - 0.5) * 2.0;
    float a = vAlpha * (1.0 - smoothstep(0.55, 1.0, r));
    if (a < 0.002) discard;
    gl_FragColor = vec4(vColour, a);
    #include <colorspace_fragment>
}`;

type Group = {kind: SmallKind; start: number; per: number; groups: number};

export class ArkSmallLife {
    /** What the scene draws: the point cloud (WebGL), or the node renderer's instanced quads on the same arrays. */
    readonly root: Points | Mesh;
    /** The cloud's own arrays (updated here; the node renderer's quads follow them). */
    private readonly geometry: BufferGeometry;
    private readonly material: ShaderMaterial;
    private readonly positions: Float32Array;
    private readonly on: Float32Array;
    private readonly layout: Record<SmallKind, Group>;
    private readonly cells: Int32Array;
    private reduced = false;
    private tier: QualityTier;
    private lite = false;
    private plantsAt = {x: 1e9, z: 1e9, t: -1e9};
    private plants: Array<{x: number; y: number; z: number}> = [];
    /** Last frame's anchors' counts (the scene's stats and the dev hook). */
    readonly shown: Record<SmallKind, number> = {haze: 0, flies: 0, specks: 0, aphids: 0, plankton: 0, feeding: 0};
    amounts = {haze: 0, insects: 0, plankton: 0};
    /** Main-thread time in `update` (ms, a running mean): the scene's stats. */
    ms = 0;

    constructor(tier: QualityTier) {
        this.tier = tier;
        // Laid out for the high tier; lower tiers draw the first groups' first points.
        let total = 0;
        const layout = {} as Record<SmallKind, Group>;
        for (const kind of ORDER) {
            const [groups, per] = TIERS.high[kind];
            layout[kind] = {kind, start: total, per, groups};
            total += groups * per;
        }
        this.layout = layout;
        this.positions = new Float32Array(total * 3);
        this.on = new Float32Array(total);
        const kindSeed = new Float32Array(total);
        for (const kind of ORDER) {
            const g = layout[kind];
            for (let i = 0; i < g.groups * g.per; i++) kindSeed[g.start + i] = SMALL_KIND[kind] + Math.min(hash(g.start + i, SMALL_KIND[kind] + 1), 0.9999);
        }
        this.cells = new Int32Array((TIERS.high.haze[0] + TIERS.high.plankton[0]) * 2).fill(1 << 30);
        const geometry = new BufferGeometry();
        geometry.setAttribute("position", new BufferAttribute(this.positions, 3));
        geometry.setAttribute("kindSeed", new BufferAttribute(kindSeed, 1));
        geometry.setAttribute("on", new BufferAttribute(this.on, 1));
        this.material = new ShaderMaterial({
            vertexShader: VERTEX,
            fragmentShader: FRAGMENT,
            uniforms: {arkTime: ARK_TIME, amounts: {value: [0, 0, 0, 0, 0, 0]}, pixelScale: {value: 800}, sunDir: {value: new Vector3(0, 1, 0)}, glint: {value: 0}, debug: {value: 0}},
            blending: NormalBlending,
            transparent: true,
            depthWrite: false,
            depthTest: true,
            fog: false
        });
        this.geometry = geometry;
        const points = new Points(geometry, this.material);
        points.name = "ark-small-life";
        points.frustumCulled = false;
        // Never picked: not an animal, not tappable.
        points.raycast = () => undefined;
        points.renderOrder = 2;
        points.visible = false;
        this.root = gpuObject<Points, Mesh>("look:small-life", points);
    }

    setTier(tier: QualityTier, lite: boolean) {
        this.tier = tier;
        this.lite = lite;
    }

    setReducedMotion(reduced: boolean) {
        this.reduced = reduced;
    }

    /** How many groups of a kind this tier draws (fewer in the lite view). */
    private groupsOf(kind: SmallKind): number {
        return Math.max(1, Math.round(TIERS[this.tier][kind][0] * (this.lite ? 0.6 : 1)));
    }

    private perOf(kind: SmallKind): number {
        return TIERS[this.tier][kind][1];
    }

    /** Writes a group's points at a home; `on` per point (the shader's strength), points past this tier's per-group count off. */
    private put(kind: SmallKind, group: number, x: number, y: number, z: number, on: number) {
        const g = this.layout[kind];
        const per = this.perOf(kind);
        for (let i = 0; i < g.per; i++) {
            const k = g.start + group * g.per + i;
            this.positions[k * 3] = x;
            this.positions[k * 3 + 1] = y;
            this.positions[k * 3 + 2] = z;
            this.on[k] = i < per ? on : 0;
        }
    }

    private clear(kind: SmallKind, from: number) {
        const g = this.layout[kind];
        for (let group = from; group < g.groups; group++) for (let i = 0; i < g.per; i++) this.on[g.start + group * g.per + i] = 0;
    }

    /**
     * Once a frame. `weather` the clock's; `arkDay` the Ark day (the engine's seasons); `target` what the view looks at;
     * `habitat` the fields' ground; `anchors` what the scene hands in (flies: carcasses and big grazers; specks: walkers
     * in the grass; feeding: an insect-eater's or filter feeder's mouth at its food), nearest the camera first;
     * `gardenPlants` the garden's plants near a point (aphids); `pixelHeight` and `fov` (degrees) for the size on screen;
     * `sun` its direction (unit, up positive).
     */
    update(input: {
        weather: SmallLifeWeather;
        arkDay: number;
        zone: string;
        target: {x: number; z: number};
        habitat: SmallHabitat;
        anchors: {flies: SmallAnchor[]; specks: SmallAnchor[]; feeding: SmallAnchor[]};
        gardenPlants: (x: number, z: number, reach: number) => Array<{x: number; y: number; z: number}>;
        pixelHeight: number;
        fov: number;
        sun: {x: number; y: number; z: number};
        time: number;
        underwater: boolean;
    }) {
        const started = performance.now();
        this.step(input);
        this.ms += (performance.now() - started - this.ms) * 0.05;
    }

    private step(input: Parameters<ArkSmallLife["update"]>[0]) {
        const insectsSeason = seasonShare("insects", input.zone, input.arkDay);
        const planktonSeason = seasonShare("plankton", input.zone, input.arkDay);
        let haze = hazeAmount(input.weather, insectsSeason);
        let insects = insectAmount(input.weather, insectsSeason);
        let plankton = 0.35 + 0.65 * planktonSeason;
        // (Development: `__arkSmallLife` holds every kind's amount, for a still; `__arkSmallLifeOff` hides the layer.)
        if (process.env.NODE_ENV !== "production") {
            const g = globalThis as {__arkSmallLife?: number; __arkSmallLifeOff?: boolean};
            if (typeof g.__arkSmallLife === "number") haze = insects = plankton = g.__arkSmallLife;
            this.material.uniforms.debug.value = (globalThis as {__arkSmallLifeDebug?: boolean}).__arkSmallLifeDebug ? 1 : 0;
            if (g.__arkSmallLifeOff) {
                this.root.visible = false;
                return;
            }
        }
        this.amounts = {haze, insects, plankton};
        this.root.visible = !this.reduced && !input.underwater && (haze > 0.01 || insects > 0.01 || plankton > 0.01);
        if (!this.root.visible) return;
        const u = this.material.uniforms;
        u.amounts.value = [haze, insects, insects, insects, plankton, Math.max(insects, 0.6)];
        u.pixelScale.value = input.pixelHeight / (2 * Math.tan((input.fov * Math.PI) / 360));
        (u.sunDir.value as Vector3).set(input.sun.x, input.sun.y, input.sun.z);
        // (The glint only with the sun low: up to ~15° over the horizon, none once it is down.)
        u.glint.value = smooth(-2, 2, input.sun.y * 57.3) * (1 - smooth(12, 25, input.sun.y * 57.3));

        // The fields: haze swarms and shallows, each a seeded home in a cell wrapping round the view.
        this.field("haze", HAZE_BOX, 0, input, (here, k) => {
            const fit = here.haze * (0.6 + 0.4 * seasonShare("insects", here.zone, input.arkDay));
            return {on: hash(k, 29) < fit ? 1 : 0, y: here.top + 0.7 + 0.9 * hash(k, 3)};
        });
        this.field("plankton", PLANKTON_BOX, TIERS.high.haze[0], input, (here) => ({on: here.plankton, y: here.top}));

        // The anchors.
        this.anchored("flies", input.anchors.flies, (a) => a.on * Math.min(Math.max(a.size * 0.5, 0.35), 1.2));
        this.anchored("specks", input.anchors.specks, (a) => Math.min(Math.max(a.size * 0.6, 0.3), 1.4));
        this.anchored("feeding", input.anchors.feeding, (a) => (a.water ? -1 : 1) * Math.min(Math.max(a.size * 0.25, 0.08), 0.35));

        // Aphids on the garden's plants nearest the view (looked up again as the view moves or every few seconds).
        if (Math.hypot(input.target.x - this.plantsAt.x, input.target.z - this.plantsAt.z) > 2 || input.time - this.plantsAt.t > 4 || input.time < this.plantsAt.t) {
            this.plantsAt = {x: input.target.x, z: input.target.z, t: input.time};
            this.plants = input.gardenPlants(input.target.x, input.target.z, 9).sort((a, b) => Math.hypot(a.x - input.target.x, a.z - input.target.z) - Math.hypot(b.x - input.target.x, b.z - input.target.z));
        }
        const plantGroups = this.groupsOf("aphids");
        let n = 0;
        for (const p of this.plants) {
            if (n >= plantGroups) break;
            // (Not every plant has them: a seeded share by its place.)
            if (hash(Math.round(p.x * 10), Math.round(p.z * 10)) > 0.6) continue;
            this.put("aphids", n++, p.x, p.y, p.z, 1);
        }
        this.shown.aphids = n;
        this.clear("aphids", n);
        (this.geometry.getAttribute("position") as BufferAttribute).needsUpdate = true;
        (this.geometry.getAttribute("on") as BufferAttribute).needsUpdate = true;
    }

    private field(kind: "haze" | "plankton", box: number, cellBase: number, input: {target: {x: number; z: number}; habitat: SmallHabitat}, pick: (here: ReturnType<SmallHabitat>, k: number) => {on: number; y: number}) {
        const groups = this.groupsOf(kind);
        let shown = 0;
        for (let i = 0; i < groups; i++) {
            const k = cellBase + i;
            const ox = hash(k, 91) * box;
            const oz = hash(k, 53) * box;
            const cx = Math.round((input.target.x - ox) / box);
            const cz = Math.round((input.target.z - oz) / box);
            if (cx !== this.cells[k * 2] || cz !== this.cells[k * 2 + 1]) {
                this.cells[k * 2] = cx;
                this.cells[k * 2 + 1] = cz;
                const hx = ox + cx * box;
                const hz = oz + cz * box;
                const here = input.habitat(hx, hz);
                const {on, y} = pick(here, k);
                this.put(kind, i, hx, y, hz, on);
            }
            if (this.on[this.layout[kind].start + i * this.layout[kind].per] > 0) shown++;
        }
        this.clear(kind, groups);
        this.shown[kind] = shown;
    }

    private anchored(kind: "flies" | "specks" | "feeding", anchors: SmallAnchor[], onOf: (a: SmallAnchor) => number) {
        const groups = Math.min(this.groupsOf(kind), anchors.length);
        for (let i = 0; i < groups; i++) {
            const a = anchors[i];
            this.put(kind, i, a.x, a.y, a.z, onOf(a));
        }
        this.clear(kind, groups);
        this.shown[kind] = groups;
    }

    /** Development: each kind's drawn groups' homes (where to aim a still). */
    homes(): Record<SmallKind, Array<{x: number; y: number; z: number; on: number}>> {
        const out = {} as Record<SmallKind, Array<{x: number; y: number; z: number; on: number}>>;
        for (const kind of ORDER) {
            const g = this.layout[kind];
            out[kind] = [];
            for (let group = 0; group < g.groups; group++) {
                const k = g.start + group * g.per;
                if (this.on[k] !== 0) out[kind].push({x: this.positions[k * 3], y: this.positions[k * 3 + 1], z: this.positions[k * 3 + 2], on: this.on[k]});
            }
        }
        return out;
    }

    /** The field cells are found again (a world switch: the town, the wild). */
    reset() {
        this.cells.fill(1 << 30);
        this.plantsAt = {x: 1e9, z: 1e9, t: -1e9};
    }

    dispose() {
        this.geometry.dispose();
        this.material.dispose();
        if (this.root.geometry !== this.geometry) {
            this.root.geometry.dispose();
            (this.root.material as ShaderMaterial).dispose();
        }
    }
}

/** The sun's direction (unit) at an hour, as the scene's light (`ark-daylight.ts` elevation and azimuth, degrees). */
export function sunDirection(elevation: number, azimuth: number): {x: number; y: number; z: number} {
    const phi = ((90 - elevation) * Math.PI) / 180;
    const theta = (azimuth * Math.PI) / 180;
    return {x: Math.sin(phi) * Math.sin(theta), y: Math.cos(phi), z: Math.sin(phi) * Math.cos(theta)};
}

/**
 * Fireflies at dusk (lane LOOK brief 3 item 2, coordinator 70, 2026-12-04): little lights drifting and blinking low over
 * meadows, woodland edges, mud and the edges of fresh water, from just after sunset into the first hours of the night,
 * on warm evenings only (the weather's `cold`: the season, the hour and the weather; so none in winter), fewer in wind,
 * almost none in rain. Each blinks on its own rhythm: a yellow-green flash of about a third of a second every few seconds,
 * some in pairs (as Photinus fireflies signal). Lampyrid light peaks near 560 nm: yellow-green.
 *
 * A field round the view (a box 44 m across that wraps with it: each firefly keeps a home in its cell and is found again
 * when the view moves), each home checked once for whether fireflies live there (`habitat`), drifting a metre or two round
 * it 0.4–2.6 m over the ground or the water. Tiny additive points (round, soft), so animals stay clear. All tiers: 200 on
 * low, 400 on medium, 600 on high (fewer in the lite view); none under water.
 */

import {AdditiveBlending, BufferAttribute, BufferGeometry, type Mesh, Points, ShaderMaterial} from "three";
import {gpuObject} from "@/ark-scene/gpu/ports";
import {ARK_TIME} from "@/ark-scene/glsl";
import type {QualityTier} from "@/ark-scene/post";
import {sunElevation} from "@/lib/ark-daylight";

const BOX = 44;
const TIER_COUNT: Record<QualityTier, number> = {low: 200, medium: 400, high: 600};

const smooth = (e0: number, e1: number, x: number) => {
    const t = Math.min(Math.max((x - e0) / (e1 - e0), 0), 1);
    return t * t * (3 - 2 * t);
};

/**
 * How many fireflies are out, 0–1: from the sun 1° under the horizon (just after sunset), most from 4° to 12° under (dusk
 * and the first of the dark), a third of them on into the night; only in the evening (dawn has none); on a warm evening
 * (`cold` under about 0.4); the weather's insects (fewer in rain, wind, fog); none in more than a breeze.
 */
export function firefliesAt(input: {elevation: number; hours: number; cold: number; insects: number; wind: number; rain: number}): number {
    if (input.hours < 12) return 0;
    const e = input.elevation;
    const dusk = smooth(-1, -4, e) * (0.35 + 0.65 * (1 - smooth(-12, -22, e)));
    const warm = 1 - smooth(0.32, 0.5, input.cold);
    const calm = 1 - smooth(0.3, 0.6, input.wind);
    const dry = 1 - smooth(0.05, 0.3, input.rain);
    return Math.min(Math.max(dusk * warm * calm * dry * input.insects, 0), 1);
}

/** `firefliesAt` at an hour of the island's day (the sun's height from the hour, as the scene's light). */
export function firefliesAtHour(input: {hours: number; cold: number; insects: number; wind: number; rain: number}): number {
    return firefliesAt({...input, elevation: sunElevation(input.hours)});
}

/** Where fireflies live: 0–1 how much (grass, woodland floor, mud, the edges of fresh water), and the surface they fly over. */
export type FireflyHabitat = (x: number, z: number) => {fit: number; top: number};

/**
 * The share of fireflies a surface's mix holds: meadows and the woodland floor, mud and banks, over the edges of fresh
 * water; less over bare soil and fields; none over sand, rock or snow, the sea, or fresh water deeper than 2.5 m.
 */
export function fireflyFit(weights: Partial<Record<string, number>>, waterDepth: number): number {
    const w = (k: string) => weights[k] ?? 0;
    if (waterDepth > 0.05 && w("seabed") > 0.3) return 0;
    if (waterDepth > 2.5) return 0;
    return Math.min(1, w("grass") + w("forest_floor") * 0.8 + w("mud") + w("lakebed") + w("soil") * 0.4 + w("tilled") * 0.2);
}



const fract = (x: number) => x - Math.floor(x);

export class ArkFireflies {
    /** What the scene draws: the point cloud (WebGL), or the node renderer's instanced quads on the same arrays. */
    readonly root: Points | Mesh;
    /** The cloud's own arrays (updated here; the node renderer's quads follow them). */
    private readonly geometry: BufferGeometry;
    private readonly material: ShaderMaterial;
    private readonly positions: Float32Array;
    private readonly shown: Float32Array;
    private readonly seeds: Float32Array;
    /** Each one's home cell (its wrap index along x and z), so its habitat is checked only when it moves to a new one. */
    private readonly cells: Int32Array;
    private readonly homes: Float32Array;
    private count = 0;
    private readonly max = TIER_COUNT.high;

    constructor(tier: QualityTier) {
        const n = this.max;
        this.positions = new Float32Array(n * 3);
        this.shown = new Float32Array(n);
        this.seeds = new Float32Array(n);
        this.cells = new Int32Array(n * 2).fill(1 << 30);
        this.homes = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) this.seeds[i] = fract(Math.sin(i * 127.1 + 0.37) * 43758.5453);
        const geometry = new BufferGeometry();
        geometry.setAttribute("position", new BufferAttribute(this.positions, 3));
        geometry.setAttribute("seed", new BufferAttribute(this.seeds, 1));
        geometry.setAttribute("shown", new BufferAttribute(this.shown, 1));
        this.material = new ShaderMaterial({
            vertexShader: `
attribute float seed;
attribute float shown;
uniform float arkTime;
uniform float amount;
uniform float pixelScale;
varying float vFlash;
varying float vSize;
void main() {
    vec4 view = modelViewMatrix * vec4(position, 1.0);
    // Its rhythm: a flash every 2-5 s, rising and dying over about half a second (Photinus), some doubled (a second
    // flash 0.8 s after the first).
    float period = 2.0 + 3.0 * fract(seed * 7.31);
    float t = mod(arkTime + seed * 41.0, period);
    float flash = smoothstep(0.0, 0.2, t) * (1.0 - smoothstep(0.35, 0.7, t));
    flash += step(0.55, fract(seed * 3.7)) * smoothstep(0.8, 1.0, t) * (1.0 - smoothstep(1.15, 1.5, t));
    // Most of them out at all only as many as the hour, the season and the weather allow.
    vFlash = flash * shown * step(fract(seed * 13.1), amount);
    // A glow sprite: a 2-4 px core and a faint halo round it, larger at the flash's peak; far ones stay small points.
    vSize = clamp(pixelScale * 0.5 / max(-view.z, 0.5), 7.0, 22.0) * (0.75 + 0.25 * min(vFlash, 1.0));
    gl_PointSize = vSize * step(0.001, vFlash);
    gl_Position = projectionMatrix * view;
}`,
            fragmentShader: `
uniform float pixelScale;
varying float vFlash;
varying float vSize;
void main() {
    vec2 c = gl_PointCoord - 0.5;
    float r = length(c) * 2.0;
    if (r > 1.0 || vFlash < 0.001) discard;
    // The core (radius 1-2 px at 900 px tall, more on a denser screen; by the flash) and the halo (the sprite's whole size, faint).
    float px = r * vSize * 0.5;
    float core = exp(-pow(px / ((1.0 + 0.8 * min(vFlash, 1.0)) * max(pixelScale / 900.0, 1.0)), 2.0));
    float halo = 0.22 * exp(-r * r * 4.0) * (1.0 - r);
    vec3 colour = (vec3(0.82, 1.0, 0.35) * core * 2.2 + vec3(0.6, 1.0, 0.15) * halo) * vFlash;
    #ifdef TONE_MAPPING
    colour *= 0.6;
    #endif
    gl_FragColor = vec4(colour, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
}`,
            uniforms: {arkTime: ARK_TIME, amount: {value: 0}, pixelScale: {value: 900}},
            blending: AdditiveBlending,
            transparent: true,
            depthWrite: false,
            depthTest: true,
            fog: false
        });
        this.geometry = geometry;
        const points = new Points(geometry, this.material);
        points.frustumCulled = false;
        points.name = "ark-fireflies";
        points.visible = false;
        this.root = gpuObject<Points, Mesh>("look:fireflies", points);
        this.setTier(tier, false);
    }

    setTier(tier: QualityTier, lite: boolean) {
        this.count = Math.round(TIER_COUNT[tier] * (lite ? 0.6 : 1));
        this.geometry.setDrawRange(0, this.count);
    }

    /**
     * Once a frame: `amount` from `firefliesAt` (0 hides them), round `target` (what the view looks at), `habitat` where
     * they live, `time` the scene clock (s), `pixelHeight` the drawing buffer's height (their size on screen).
     */
    update(amount: number, target: {x: number; z: number}, habitat: FireflyHabitat, time: number, pixelHeight: number) {
        // (Development: `__arkFireflies` sets how many are out, for a still.)
        const held = process.env.NODE_ENV !== "production" ? (globalThis as {__arkFireflies?: number}).__arkFireflies : undefined;
        if (typeof held === "number") amount = held;
        this.root.visible = amount > 0.01;
        if (!this.root.visible) return;
        this.material.uniforms.amount.value = amount;
        this.material.uniforms.pixelScale.value = pixelHeight;
        for (let i = 0; i < this.count; i++) {
            const s = this.seeds[i];
            // Its home: a fixed point in a grid of BOX-wide cells, the copy of it nearest the view.
            const ox = fract(s * 91.7) * BOX;
            const oz = fract(s * 53.3) * BOX;
            const cx = Math.round((target.x - ox) / BOX);
            const cz = Math.round((target.z - oz) / BOX);
            if (cx !== this.cells[i * 2] || cz !== this.cells[i * 2 + 1]) {
                this.cells[i * 2] = cx;
                this.cells[i * 2 + 1] = cz;
                const hx = ox + cx * BOX;
                const hz = oz + cz * BOX;
                const here = habitat(hx, hz);
                this.homes[i * 3] = hx;
                this.homes[i * 3 + 1] = here.top;
                this.homes[i * 3 + 2] = hz;
                // Where they live, by how well it suits (a seeded share of them).
                this.shown[i] = fract(s * 29.3) < here.fit ? 1 : 0;
            }
            // Drifting slowly round its home, rising and sinking a little.
            const a = time * (0.11 + 0.08 * fract(s * 5.1)) + s * 30;
            const b = time * (0.07 + 0.06 * fract(s * 8.3)) + s * 17;
            this.positions[i * 3] = this.homes[i * 3] + Math.sin(a) * 1.8 + Math.sin(b * 2.3) * 0.6;
            this.positions[i * 3 + 1] = this.homes[i * 3 + 1] + 0.4 + 2.2 * fract(s * 61.7) + Math.sin(a * 1.7 + b) * 0.35;
            this.positions[i * 3 + 2] = this.homes[i * 3 + 2] + Math.cos(b) * 1.8 + Math.cos(a * 1.9) * 0.6;
        }
        (this.geometry.getAttribute("position") as BufferAttribute).needsUpdate = true;
        (this.geometry.getAttribute("shown") as BufferAttribute).needsUpdate = true;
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

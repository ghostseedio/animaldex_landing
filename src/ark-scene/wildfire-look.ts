/**
 * Wildfire drawn (lane ark-env-scene; polished by ark-env-scene2; ~/AnimalDex-work/ark-env/DESIGN.md §5, §12, amendment
 * B1): the record's fires (`wildfire-scene.ts`, behind the app switch `ark_environment`) replayed on the shared front
 * module and drawn on the wild island, every viewer the same (the stored spec, the atlas's grid, the shared Ark clock):
 *   - the burn map (`env-uniforms.ts`): each 4 m cell's arrival, read by the ground (the burning band's glow and embers
 *     as the front passes, the black scar with grey ash, fading into the green flush) and the grass (burnt to black
 *     stubble, regrowing green);
 *   - the flame front: a dense, continuous wall of flame tongues along the flaming cells (`flameLayout`: each cell its
 *     Byram flame length from the front's own local speed, so the head stands about 3 m, the flanks half that, the back
 *     under a metre), each tongue flickering on its own draw, growing as the front reaches it and dying FLAME_DRAWN_DAYS later
 *     (in the shader, from its arrival: the line moves every frame without an upload), and a soft glow over each cell that
 *     fills the line between the tongues; LOD by distance (nine tongues a cell near, one far, a glow beyond), budgeted;
 *   - sparks: embers lifting off the line, swirling and drifting downwind, bright at night;
 *   - smoke: thick columns from along the line (more and darker at the head), rising, leaning downwind with the day's wind
 *     and spreading into a haze plume a couple of hundred metres downwind, dark at the foot, lit orange from below at
 *     night;
 *   - the animals ahead of it: the flames are handed to the reactive layer as chasers (`agents`), so what is near runs;
 *   - the air and the light at the view (`smokeAt`, `glowAt`): smoke haze and a pall over the sun; the fire's glow on the
 *     ground and on the animals near it at night (`env/scene.ts` lights them).
 * Lazy: built on the first fire shown. With the switch off nothing here is ever made.
 */

import {AdditiveBlending, BufferAttribute, CustomBlending, DataTexture, Float32BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, NearestFilter, NormalBlending, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, Points, RGBAFormat, ShaderMaterial, BufferGeometry, Vector2, Vector4, type Scene} from "three";
import {ARK_FIRE_CELLS, ARK_FIRE_CLOCK, ARK_FIRE_LIFE, ARK_FIRE_MAP, ARK_FIRE_RECT} from "@/ark-scene/env-uniforms";
import {FIRE_AGENTS_MAX, FIRE_FLAMES_MAX, FLAME_DAYS, FLAME_DRAWN_DAYS, FireRecord, burnMapBytes, fireLookAt, fireWind, flameLayout, flamePoints, flameLength, smokePoints, wildFireGrid, type SceneFire} from "@/ark-scene/wildfire-scene";
import {hookEnvironment, type SceneDroughtTargets} from "@/ark-scene/drought-look";
import {smoothstep} from "@/ark-scene/drought";
import {ARK_DAYLIGHT, ARK_TIME} from "@/ark-scene/glsl";
import {fireCellAt, type FireFront} from "@/ark-scene/positions/wildfire";

/** Smoke columns along the line (the head's first), and the puffs in each. */
export const SMOKE_COLUMNS = 18;
const SMOKE_PER_COLUMN = 84;
/** Sparks: their bases along the nearest stretch of the line, and the embers each lifts. */
const SPARK_BASES = 320;
const SPARKS_PER_BASE = 4;

const FLAME_VERTEX = `
attribute vec3 iPos;
attribute float iArr;
attribute float iSeed;
attribute float iLen;
attribute float iKind;
uniform float uNow;
uniform float uFlame;
uniform float arkTime;
varying vec2 vUv;
varying float vSeed;
varying float vHeat;
varying float vKind;
void main() {
    float life = (uNow - iArr) / uFlame;
    // Catches fast, burns tall through most of its time on the line, then sinks; behind the front (kind 2) low flames over
    // five times as long.
    float grow = iKind > 1.5 ? smoothstep(0.5, 1.0, life) * (1.0 - smoothstep(1.6, 2.5, life)) : smoothstep(0.0, 0.04, life) * (1.0 - smoothstep(0.72, 1.0, life));
    float flick = 0.8 + 0.2 * sin(arkTime * 8.3 + iSeed * 40.0) + 0.1 * sin(arkTime * 21.7 + iSeed * 13.0);
    float h;
    float w;
    vec3 base = iPos;
    if (iKind > 0.5 && iKind < 1.5) {
        // The cell's glow: a soft light over its tongues, wider than tall, breathing.
        h = iLen * (1.5 + 0.2 * flick) * grow;
        w = (iLen * 1.4 + 4.5) * grow;
        base.y -= 0.15 * h;
    } else if (iKind > 1.5) {
        // Behind the front: low flickers over the burning litter.
        h = iLen * grow * flick;
        w = (h * 0.75 + 0.2) * grow;
    } else {
        // A sheet of tongues, wider than tall, overlapping its neighbours into one wall.
        h = iLen * grow * flick * (0.9 + 0.25 * sin(arkTime * 3.1 + iSeed * 17.0));
        w = h * (0.85 + 0.35 * fract(iSeed * 3.7)) + 0.9 * grow;
    }
    vec3 right = normalize(vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]));
    // A tongue leans a little downwind as it licks (its top only).
    vec3 p = base + right * (position.x * w) + vec3(0.0, position.y * h, 0.0);
    vUv = uv;
    vSeed = iSeed;
    vKind = iKind;
    vHeat = iKind > 1.5 ? 0.45 * grow : (1.0 - 0.6 * smoothstep(0.3, 1.0, life)) * grow;
    gl_Position = grow > 0.001 ? projectionMatrix * viewMatrix * vec4(p, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}`;

const FLAME_FRAGMENT = `
uniform float arkTime;
uniform float uNight;
varying vec2 vUv;
varying float vSeed;
varying float vHeat;
varying float vKind;
float fh(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float fn(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(fh(i), fh(i + vec2(1.0, 0.0)), f.x), mix(fh(i + vec2(0.0, 1.0)), fh(i + vec2(1.0, 1.0)), f.x), f.y);
}
void main() {
    float x = (vUv.x - 0.5) * 2.0;
    float y = vUv.y;
    if (vKind > 0.5 && vKind < 1.5) {
        // The glow: a soft dome of orange light, brighter at night; added, never hiding what is behind it.
        float g = (1.0 - smoothstep(0.0, 1.0, length(vec2(x, (y - 0.25) * 1.6)))) * vHeat;
        g *= 0.75 + 0.25 * fn(vec2(x * 2.0 + arkTime * 0.7, y * 2.0 - arkTime * 1.3 + vSeed * 5.0));
        vec3 glow = vec3(1.0, 0.42, 0.1) * g * (0.3 + 0.6 * uNight);
        gl_FragColor = vec4(glow, 0.0);
        return;
    }
    // A sheet of flame: fbm noise rising through it, eaten away from the top, so its edge breaks into tongues and licks
    // that run up and vanish; brightest low in the middle.
    float t = arkTime;
    vec2 q = vec2(x * 1.3 + vSeed * 7.0, y * 1.9 - t * 2.7);
    float f = fn(q * 2.0) * 0.5 + fn(q * 4.1 + 3.1) * 0.27 + fn(q * 8.3 - 1.7) * 0.15 + fn(q * 16.0 + 5.0) * 0.08;
    float side = 1.0 - smoothstep(0.5, 1.0, abs(x + (fn(vec2(y * 3.0, t * 1.5 + vSeed * 9.0)) - 0.5) * 0.5 * y));
    // Behind the front (kind 2): narrower, more broken flickers over the burning litter.
    float erode = vKind > 1.5 ? 1.05 : 0.85;
    float fire = (1.0 - y) * side * 1.45 - f * erode - y * 0.15;
    float shape = smoothstep(0.0, 0.1, fire) * smoothstep(0.0, 0.04 + 0.12 * f, y);
    float heat = clamp(smoothstep(0.0, 0.75, fire) * (0.55 + 0.6 * vHeat), 0.0, 1.0);
    vec3 col = mix(vec3(0.5, 0.05, 0.01), vec3(1.0, 0.36, 0.04), smoothstep(0.02, 0.3, heat));
    col = mix(col, vec3(1.0, 0.7, 0.18), smoothstep(0.3, 0.6, heat));
    col = mix(col, vec3(1.0, 0.95, 0.78), smoothstep(0.68, 0.95, heat));
    float a = shape * (0.45 + 0.55 * heat) * min(1.0, vHeat * 2.2);
    if (vKind > 1.5) {
        // Behind the front: a dull red burning, half seen through.
        col = mix(col, vec3(0.9, 0.22, 0.03), 0.6) * 0.55;
        a *= 0.6;
    }
    if (a < 0.01) discard;
    // Premultiplied: by day the flames stand solid in the light, at night they blaze.
    gl_FragColor = vec4(col * a * (1.1 + 0.9 * uNight), a * 0.72);
}`;

const SPARK_VERTEX = `
attribute float aIdx;
attribute vec3 aBase;
attribute float aArr;
attribute float aLen;
uniform float uNow;
uniform float uFlame;
uniform vec2 uWind;
uniform float uScale;
uniform float arkTime;
varying float vA;
varying float vT;
float sh(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
void main() {
    float s1 = sh(aIdx + 0.5);
    float s2 = sh(aIdx + 7.1);
    float s3 = sh(aIdx + 13.3);
    float period = 1.4 + 2.6 * s1;
    float t = fract(arkTime / period + s2);
    float life = (uNow - aArr) / uFlame;
    float alive = smoothstep(0.0, 0.08, life) * (1.0 - smoothstep(0.5, 1.4, life));
    float rise = t * (2.5 + 9.0 * s3) * (0.6 + 0.4 * aLen / 3.0);
    vec2 swirl = vec2(sin(arkTime * 3.0 + s1 * 30.0 + t * 6.0), cos(arkTime * 2.6 + s2 * 30.0 + t * 5.0)) * (0.3 + 1.6 * t);
    vec3 p = aBase + vec3(0.0, 0.3 + rise, 0.0) + vec3(uWind.x, 0.0, uWind.y) * pow(t, 1.4) * (6.0 + 10.0 * s3) + vec3(swirl.x, 0.0, swirl.y);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = alive > 0.001 ? projectionMatrix * mv : vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = clamp((0.07 + 0.05 * s2) * uScale / max(-mv.z, 0.5), 1.2, 6.0);
    vA = alive * (1.0 - smoothstep(0.5, 1.0, t)) * (0.6 + 0.4 * sin(arkTime * 25.0 + s1 * 50.0));
    vT = t;
}`;

const SPARK_FRAGMENT = `
uniform float uNight;
varying float vA;
varying float vT;
void main() {
    float r = length(gl_PointCoord - 0.5) * 2.0;
    float a = (1.0 - smoothstep(0.3, 1.0, r)) * vA;
    if (a < 0.02) discard;
    vec3 col = mix(vec3(1.0, 0.85, 0.45), vec3(1.0, 0.35, 0.05), smoothstep(0.0, 0.8, vT));
    gl_FragColor = vec4(col * a * (0.8 + 1.4 * uNight), 0.0);
}`;

const SMOKE_VERTEX = `
attribute float aIdx;
uniform vec4 uBases[${SMOKE_COLUMNS}];
uniform vec2 uWind;
uniform float arkTime;
varying float vA;
varying float vAge;
varying float vSeed;
varying vec2 vUv;
float sh(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
void main() {
    float col = floor(aIdx / ${SMOKE_PER_COLUMN}.0);
    float i = aIdx - col * ${SMOKE_PER_COLUMN}.0;
    vec4 b = uBases[int(col)];
    // More puffs low in the column (where it is thick), fewer as it spreads.
    float age = pow(fract(arkTime * 0.016 + i / ${SMOKE_PER_COLUMN}.0 + sh(aIdx) * 0.015), 1.35);
    // Buoyant at first, slowing as it cools, levelling out into the plume.
    float rise = 130.0 * (1.0 - pow(1.0 - age, 1.7)) * (0.6 + 0.4 * b.w);
    float drift = pow(age, 1.25) * 210.0;
    float spread = 3.0 + age * 40.0 + age * age * 80.0;
    vec3 c = b.xyz + vec3(0.0, 1.5 + rise, 0.0) + vec3(uWind.x, 0.0, uWind.y) * drift
        + vec3(sh(aIdx + 1.0) - 0.5, (sh(aIdx + 3.0) - 0.5) * 0.4, sh(aIdx + 2.0) - 0.5) * spread;
    // A billboard (points are capped at a few dozen pixels on some GPUs): its size in metres, turning slowly.
    float size = 6.0 + age * 66.0;
    vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    float turn = sh(aIdx + 5.0) * 6.2831853 + arkTime * 0.05 * (sh(aIdx + 6.0) - 0.5);
    vec2 q = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * position.xy;
    vec3 p = c + (right * q.x + up * q.y) * size;
    vA = b.w * smoothstep(0.0, 0.012, age) * (1.0 - smoothstep(0.55, 1.0, age));
    gl_Position = vA > 0.001 ? projectionMatrix * viewMatrix * vec4(p, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
    vAge = age;
    vSeed = sh(aIdx + 9.0);
    vUv = uv;
}`;

const SMOKE_FRAGMENT = `
uniform float daylight;
varying float vA;
varying float vAge;
varying float vSeed;
varying vec2 vUv;
float fh(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float fn(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(fh(i), fh(i + vec2(1.0, 0.0)), f.x), mix(fh(i + vec2(0.0, 1.0)), fh(i + vec2(1.0, 1.0)), f.x), f.y);
}
void main() {
    vec2 rc = vUv - 0.5;
    float r = length(rc) * 2.0;
    // A billow, not a disc: lumpy noise inside a soft round, its edge eaten away (each puff turned its own way).
    float n = fn(rc * 3.0 + vSeed * 17.0) * 0.5 + fn(rc * 6.5 - vSeed * 5.0) * 0.3 + fn(rc * 13.0 + 2.0) * 0.2;
    float a = smoothstep(0.05, 0.6, (1.0 - r) * (0.55 + 0.9 * n) - 0.12) * vA * 0.62;
    if (a < 0.006) discard;
    float lit = 0.25 + 0.75 * clamp(daylight, 0.0, 1.0);
    // Dark and brown at the foot, grey as it rises, pale where it spreads thin; lit from below by the flames at night.
    vec3 tone = mix(vec3(0.14, 0.12, 0.1), vec3(0.42, 0.4, 0.38), smoothstep(0.0, 0.35, vAge));
    tone = mix(tone, vec3(0.62, 0.62, 0.63), smoothstep(0.4, 0.9, vAge)) * lit * (0.85 + 0.3 * n);
    tone += vec3(1.0, 0.36, 0.08) * (1.0 - smoothstep(0.0, 0.045, vAge)) * (1.0 - 0.8 * clamp(daylight, 0.0, 1.0)) * 0.55;
    gl_FragColor = vec4(tone, a);
}`;

export type FireSceneOptions = {scene: Scene; targets: SceneDroughtTargets; heightAt: (x: number, z: number) => number};

/** The night's share of the light (0 by day, 1 deep in the night), from the daylight the scene sets (1 by day, 0.34 at night). */
export function nightOf(daylight: number): number {
    return smoothstep(0.95, 0.4, daylight);
}

/** The wild island's fires, drawn. */
export class FireScene {
    readonly record = new FireRecord();
    private texture: DataTexture | null = null;
    private bytes: Uint8Array | null = null;
    private key = "";
    private base = 0;
    private span = 1;
    private showing: Array<{fire: SceneFire; front: FireFront; flushUntil: number}> = [];
    private readonly flames: Mesh;
    private readonly flameGeometry: InstancedBufferGeometry;
    private readonly flameMaterial: ShaderMaterial;
    private readonly sparks: Points;
    private readonly sparkMaterial: ShaderMaterial;
    private readonly smoke: Mesh;
    private readonly smokeMaterial: ShaderMaterial;
    private readonly columns: Vector4[] = Array.from({length: SMOKE_COLUMNS}, () => new Vector4());
    private columnsSet = false;
    private refreshedAt = -Infinity;
    private refreshedEye = {x: Infinity, z: Infinity};
    private points: Array<{x: number; z: number; at: number}> = [];
    private smokeNow = 0;
    private wind = {x: 0, z: 0};
    /** The line's size near the eye: flaming cells within 150 m (the glow's and the light's strength). */
    private nearCells = 0;
    private nearest = Infinity;

    constructor(private readonly options: FireSceneOptions) {
        const quad = new PlaneGeometry(1, 1);
        quad.translate(0, 0.5, 0);
        this.flameGeometry = new InstancedBufferGeometry();
        this.flameGeometry.index = quad.index;
        this.flameGeometry.setAttribute("position", quad.getAttribute("position"));
        this.flameGeometry.setAttribute("uv", quad.getAttribute("uv"));
        this.flameGeometry.setAttribute("iPos", new InstancedBufferAttribute(new Float32Array(FIRE_FLAMES_MAX * 3), 3));
        this.flameGeometry.setAttribute("iArr", new InstancedBufferAttribute(new Float32Array(FIRE_FLAMES_MAX), 1));
        this.flameGeometry.setAttribute("iSeed", new InstancedBufferAttribute(new Float32Array(FIRE_FLAMES_MAX), 1));
        this.flameGeometry.setAttribute("iLen", new InstancedBufferAttribute(new Float32Array(FIRE_FLAMES_MAX), 1));
        this.flameGeometry.setAttribute("iKind", new InstancedBufferAttribute(new Float32Array(FIRE_FLAMES_MAX), 1));
        this.flameGeometry.instanceCount = 0;
        this.flameMaterial = new ShaderMaterial({
            vertexShader: FLAME_VERTEX,
            fragmentShader: FLAME_FRAGMENT,
            uniforms: {uNow: {value: 0}, uFlame: {value: FLAME_DRAWN_DAYS}, uNight: {value: 0}, arkTime: ARK_TIME},
            transparent: true,
            depthWrite: false,
            blending: CustomBlending,
            blendSrc: OneFactor,
            blendDst: OneMinusSrcAlphaFactor
        });
        this.flames = new Mesh(this.flameGeometry, this.flameMaterial);
        this.flames.frustumCulled = false;
        this.flames.renderOrder = 3;
        this.flames.name = "ark-fire-flames";
        this.flames.visible = false;
        const sparkGeometry = new BufferGeometry();
        const sparkCount = SPARK_BASES * SPARKS_PER_BASE;
        sparkGeometry.setAttribute("position", new Float32BufferAttribute(new Float32Array(sparkCount * 3), 3));
        sparkGeometry.setAttribute("aIdx", new BufferAttribute(Float32Array.from({length: sparkCount}, (_, i) => i), 1));
        sparkGeometry.setAttribute("aBase", new BufferAttribute(new Float32Array(sparkCount * 3), 3));
        sparkGeometry.setAttribute("aArr", new BufferAttribute(new Float32Array(sparkCount), 1));
        sparkGeometry.setAttribute("aLen", new BufferAttribute(new Float32Array(sparkCount), 1));
        sparkGeometry.setDrawRange(0, 0);
        this.sparkMaterial = new ShaderMaterial({
            vertexShader: SPARK_VERTEX,
            fragmentShader: SPARK_FRAGMENT,
            uniforms: {uNow: {value: 0}, uFlame: {value: FLAME_DAYS}, uWind: {value: new Vector2()}, uScale: {value: 600}, uNight: {value: 0}, arkTime: ARK_TIME},
            transparent: true,
            depthWrite: false,
            blending: AdditiveBlending
        });
        this.sparks = new Points(sparkGeometry, this.sparkMaterial);
        this.sparks.frustumCulled = false;
        this.sparks.renderOrder = 4;
        this.sparks.name = "ark-fire-sparks";
        this.sparks.visible = false;
        const smokeQuad = new PlaneGeometry(1, 1);
        const smokeGeometry = new InstancedBufferGeometry();
        smokeGeometry.index = smokeQuad.index;
        smokeGeometry.setAttribute("position", smokeQuad.getAttribute("position"));
        smokeGeometry.setAttribute("uv", smokeQuad.getAttribute("uv"));
        const n = SMOKE_COLUMNS * SMOKE_PER_COLUMN;
        smokeGeometry.setAttribute("aIdx", new InstancedBufferAttribute(Float32Array.from({length: n}, (_, i) => i), 1));
        smokeGeometry.instanceCount = n;
        this.smokeMaterial = new ShaderMaterial({
            vertexShader: SMOKE_VERTEX,
            fragmentShader: SMOKE_FRAGMENT,
            uniforms: {uBases: {value: this.columns}, uWind: {value: new Vector2()}, arkTime: ARK_TIME, daylight: ARK_DAYLIGHT},
            transparent: true,
            depthWrite: false,
            blending: NormalBlending
        });
        this.smoke = new Mesh(smokeGeometry, this.smokeMaterial);
        this.smoke.frustumCulled = false;
        this.smoke.renderOrder = 5;
        this.smoke.name = "ark-fire-smoke";
        this.smoke.visible = false;
        options.scene.add(this.flames, this.sparks, this.smoke);
    }

    /** The read's fires. */
    setLevels(fires: readonly SceneFire[]): void {
        this.record.setLevels(fires);
        this.key = "";
    }

    /**
     * Every frame: the fires at Ark day `day` (the shared clock); `viewHeight` the drawing buffer's height and `fov` the
     * camera's (degrees), for the smoke's and the sparks' size; `eye` the camera (the flames' level of detail).
     */
    frame(day: number, viewHeight: number, fov: number, eye: {x: number; z: number} = {x: 0, z: 0}): void {
        if (!Number.isFinite(day)) return;
        const showing = this.record.showing(day);
        const key = showing.map((s) => `${s.fire.spec.id}:${s.front.burnt}:${s.flushUntil}`).join("|");
        if (key !== this.key) {
            this.key = key;
            this.showing = showing;
            this.layMap();
            this.refreshedAt = -Infinity;
        }
        const on = showing.length > 0;
        ARK_FIRE_CLOCK.value.set(day - this.base, this.span, FLAME_DAYS, on ? 1 : 0);
        if (!on) {
            this.flames.visible = false;
            this.sparks.visible = false;
            this.smoke.visible = false;
            this.points = [];
            this.haze = [];
            this.smokeNow = 0;
            this.nearCells = 0;
            return;
        }
        const night = nightOf(ARK_DAYLIGHT.value);
        this.flameMaterial.uniforms.uNow.value = day - this.base;
        this.flameMaterial.uniforms.uNight.value = night;
        this.sparkMaterial.uniforms.uNow.value = day - this.base;
        this.sparkMaterial.uniforms.uNight.value = night;
        // The line's flames and the smoke's columns a few times a second, and when the eye has moved far (the flames grow
        // and die in the shader between).
        const realMs = performance.now();
        if (realMs - this.refreshedAt > 250 || Math.hypot(eye.x - this.refreshedEye.x, eye.z - this.refreshedEye.z) > 25) {
            this.refreshedAt = realMs;
            this.refreshedEye = {x: eye.x, z: eye.z};
            this.refresh(day, eye);
        }
        // The smoke's columns ease toward the line's points (the points step from cell to cell).
        this.columns.forEach((c, k) => {
            const target = this.columnTargets[k];
            if (!target) return void (c.w = Math.max(c.w - 0.02, 0));
            // (A new column, or one whose line has moved far: there at once; else it eases along the line.)
            if (!this.columnsSet || c.w <= 0.001 || Math.hypot(target.x - c.x, target.z - c.z) > 60) c.set(target.x, target.y, target.z, c.w);
            else {
                c.x += (target.x - c.x) * 0.02;
                c.y += (target.y - c.y) * 0.02;
                c.z += (target.z - c.z) * 0.02;
            }
            c.w += (target.w - c.w) * 0.05;
        });
        this.columnsSet = true;
        const scale = viewHeight / (2 * Math.tan((fov * Math.PI) / 360));
        this.sparkMaterial.uniforms.uScale.value = scale;
        (this.smokeMaterial.uniforms.uWind.value as Vector2).set(this.wind.x, this.wind.z);
        (this.sparkMaterial.uniforms.uWind.value as Vector2).set(this.wind.x, this.wind.z);
        this.smoke.visible = this.smokeNow > 0.001;
    }

    private columnTargets: Array<Vector4 | null> = [];
    /** Where the smoke rises (the flame line's points, and a warning's smoke spots): the haze at the view (`smokeAt`). */
    private haze: Array<{x: number; z: number; at: number}> = [];

    /** The burn map for the fires showing: arrivals over the grid, each fire's out and flush. */
    private layMap() {
        const grid = wildFireGrid();
        const fires = this.showing.slice(-4);
        if (!fires.length) return;
        this.base = Math.min(...fires.map((s) => s.fire.spec.start));
        this.span = Math.max(1, ...fires.map((s) => s.front.out - this.base + 0.01));
        this.bytes = burnMapBytes(grid, fires.map((s) => s.front), this.base, this.span, this.bytes ?? undefined);
        if (!this.texture) {
            this.texture = new DataTexture(this.bytes, grid.nx, grid.nz, RGBAFormat);
            this.texture.magFilter = NearestFilter;
            this.texture.minFilter = NearestFilter;
            this.texture.flipY = false;
            ARK_FIRE_MAP.value = this.texture;
            ARK_FIRE_RECT.value.set(grid.x0, grid.z0, grid.nx * grid.cell, grid.nz * grid.cell);
            ARK_FIRE_CELLS.value.set(grid.nx, grid.nz, grid.cell, 0);
        }
        this.texture.needsUpdate = true;
        fires.forEach((s, k) => {
            const life = ARK_FIRE_LIFE.value[k >> 1];
            if (k % 2 === 0) life.set(s.front.out - this.base, s.flushUntil - this.base, life.z, life.w);
            else life.set(life.x, life.y, s.front.out - this.base, s.flushUntil - this.base);
        });
        hookEnvironment(this.options.targets);
    }

    /** The flaming cells as flames and sparks, the smoke's columns, the chasers, the haze and the glow. */
    private refresh(day: number, eye: {x: number; z: number}) {
        const grid = wildFireGrid();
        const flames = this.flameGeometry;
        const pos = flames.getAttribute("iPos") as InstancedBufferAttribute;
        const arr = flames.getAttribute("iArr") as InstancedBufferAttribute;
        const seed = flames.getAttribute("iSeed") as InstancedBufferAttribute;
        const len = flames.getAttribute("iLen") as InstancedBufferAttribute;
        const kind = flames.getAttribute("iKind") as InstancedBufferAttribute;
        const sparkGeometry = this.sparks.geometry;
        const sparkBase = sparkGeometry.getAttribute("aBase") as BufferAttribute;
        const sparkArr = sparkGeometry.getAttribute("aArr") as BufferAttribute;
        const sparkLen = sparkGeometry.getAttribute("aLen") as BufferAttribute;
        let count = 0;
        let sparks = 0;
        let nearCells = 0;
        let nearest = Infinity;
        const points: Array<{x: number; z: number; at: number}> = [];
        let smoke = 0;
        const targets: Array<Vector4 | null> = [];
        const haze: Array<{x: number; z: number; at: number}> = [];
        for (const s of this.showing) {
            const look = fireLookAt(s.front, s.flushUntil, day, s.fire.warn ?? null);
            smoke = Math.max(smoke, look.smoke);
            if (!look.burning && look.smoke <= 0.001) continue;
            if (look.warning) {
                // Fire parity's warning (engine fire_warning): only smoke, rising where the flames will come first, leaning
                // downwind; nothing burns and nothing runs yet. The haze reaches the view from the same spots.
                for (const p of smokePoints(grid, s.front, Math.min(4, SMOKE_COLUMNS - targets.length))) {
                    targets.push(new Vector4(p.x, Math.max(this.options.heightAt(p.x, p.z), 0), p.z, look.smoke * 0.7));
                    haze.push(p);
                }
                const w = fireWind(s.fire.spec, day);
                this.wind = {x: w.x, z: w.z};
                continue;
            }
            const laid = flameLayout(grid, s.front, day, eye, FIRE_FLAMES_MAX - count);
            const cellsSeen = new Set<number>();
            for (const f of laid) {
                if (count >= FIRE_FLAMES_MAX) break;
                const y = this.options.heightAt(f.x, f.z);
                pos.setXYZ(count, f.x, y, f.z);
                arr.setX(count, f.at - this.base);
                seed.setX(count, f.seed);
                len.setX(count, f.length);
                kind.setX(count, f.kind);
                count++;
                if (f.kind === 1) {
                    const d = Math.hypot(f.x - eye.x, f.z - eye.z);
                    nearest = Math.min(nearest, d);
                    if (d < 150) nearCells++;
                    // Sparks: a cell's few embers, the nearest cells first.
                    if (!cellsSeen.has(f.cell) && sparks < SPARK_BASES) {
                        cellsSeen.add(f.cell);
                        for (let k = 0; k < SPARKS_PER_BASE; k++) {
                            const i = sparks * SPARKS_PER_BASE + k;
                            sparkBase.setXYZ(i, f.x, y, f.z);
                            sparkArr.setX(i, f.at - this.base);
                            sparkLen.setX(i, f.length);
                        }
                        sparks++;
                    }
                }
            }
            for (const p of flamePoints(grid, s.front, day, FIRE_AGENTS_MAX)) points.push(p);
            // The smoke: columns evenly along the line, each as strong as its flames are long (the head's darkest).
            const cols = flamePoints(grid, s.front, day, SMOKE_COLUMNS - targets.length);
            for (const p of cols) {
                const c = fireCellAt(grid, p.x, p.z);
                const strength = Math.min(1, 0.45 + 0.2 * (c >= 0 ? flameLength(grid, s.front, c) : 1));
                targets.push(new Vector4(p.x, Math.max(this.options.heightAt(p.x, p.z), 0), p.z, look.smoke * strength));
            }
            // After it is out: the last columns thin away where they stood.
            if (!cols.length && look.smoke > 0.001) for (let k = targets.length; k < SMOKE_COLUMNS; k++) targets.push(this.columns[k].w > 0.001 ? new Vector4(this.columns[k].x, this.columns[k].y, this.columns[k].z, look.smoke * 0.5) : null);
            const w = fireWind(s.fire.spec, day);
            this.wind = {x: w.x, z: w.z};
        }
        flames.instanceCount = count;
        for (const attribute of [pos, arr, seed, len, kind]) attribute.needsUpdate = true;
        sparkGeometry.setDrawRange(0, sparks * SPARKS_PER_BASE);
        sparkBase.needsUpdate = true;
        sparkArr.needsUpdate = true;
        sparkLen.needsUpdate = true;
        this.flames.visible = count > 0;
        this.sparks.visible = sparks > 0;
        this.points = points;
        this.haze = haze.length ? [...points, ...haze] : points;
        this.smokeNow = smoke;
        this.nearCells = nearCells;
        this.nearest = nearest;
        while (targets.length < SMOKE_COLUMNS) targets.push(null);
        this.columnTargets = targets;
    }

    /** The flames as the reactive layer's chasers: where, and the way they run (downwind). */
    chasers(): Array<{x: number; z: number; yaw: number}> {
        const yaw = Math.atan2(this.wind.x, this.wind.z);
        return this.points.map((p) => ({x: p.x, z: p.z, yaw}));
    }

    /** How smoky the air is at (x, z): near the line, and more downwind of it (0-1). */
    smokeAt(x: number, z: number): number {
        if (!this.haze.length || this.smokeNow <= 0.001) return 0;
        let best = Infinity;
        for (const p of this.haze) {
            const d = Math.min(Math.hypot(x - p.x, z - p.z), Math.hypot(x - (p.x + this.wind.x * 80), z - (p.z + this.wind.z * 80)), Math.hypot(x - (p.x + this.wind.x * 180), z - (p.z + this.wind.z * 180)) + 40);
            if (d < best) best = d;
        }
        return smoothstep(320, 40, best) * this.smokeNow;
    }

    /**
     * The fire's light where the camera looks (0-1): a long line close by is a big light; one far off, or a few cells,
     * little. For the glow on the ground and the animals near it (`env/scene.ts`).
     */
    glowAt(): number {
        if (!this.flames.visible || !Number.isFinite(this.nearest)) return 0;
        return smoothstep(170, 15, this.nearest) * Math.min(1, 0.25 + this.nearCells / 60);
    }

    dispose() {
        this.options.scene.remove(this.flames, this.sparks, this.smoke);
        this.flameGeometry.dispose();
        this.flameMaterial.dispose();
        this.sparks.geometry.dispose();
        this.sparkMaterial.dispose();
        this.smoke.geometry.dispose();
        this.smokeMaterial.dispose();
        this.texture?.dispose();
    }
}

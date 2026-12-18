/**
 * Wildfire drawn (lane ark-env-scene; ~/AnimalDex-work/ark-env/DESIGN.md §5, §12, amendment B1): the record's fires
 * (`wildfire-scene.ts`, behind the app switch `ark_environment`) replayed on the shared front module and drawn on the wild
 * island, every viewer the same (the stored spec, the atlas's grid, the shared Ark clock):
 *   - the burn map (`env-uniforms.ts`): each 4 m cell's arrival, read by the ground (the flames' glow and embers as the
 *     front passes, the black scar with grey ash, fading into the green flush) and the grass (burnt to black stubble,
 *     regrowing green);
 *   - the flame line: billboards on the flaming cells (`flamingCells`), each growing as the front reaches it and dying
 *     FLAME_DAYS later (in the shader, from its arrival: the line moves every frame without an upload);
 *   - smoke: columns rising from along the line, bent downwind by the fire's wind of the day (`winds`), lit orange from
 *     below at night;
 *   - the animals ahead of it: the flames are handed to the reactive layer as chasers (`agents`), so what is near runs;
 *   - smoke haze at the view (`smokeAt`, the weather's fog).
 * Lazy: built on the first fire shown. With the switch off nothing here is ever made.
 */

import {AdditiveBlending, BufferAttribute, DataTexture, Float32BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, NearestFilter, NormalBlending, PlaneGeometry, Points, RGBAFormat, ShaderMaterial, BufferGeometry, Vector2, Vector4, type Scene} from "three";
import {ARK_FIRE_CELLS, ARK_FIRE_CLOCK, ARK_FIRE_LIFE, ARK_FIRE_MAP, ARK_FIRE_RECT} from "@/ark-scene/env-uniforms";
import {FIRE_AGENTS_MAX, FIRE_FLAMES_MAX, FLAME_DAYS, FireRecord, burnMapBytes, fireFierceness, fireLookAt, fireWind, flamePoints, wildFireGrid, type SceneFire} from "@/ark-scene/wildfire-scene";
import {hookEnvironment, type SceneDroughtTargets} from "@/ark-scene/drought-look";
import {smoothstep} from "@/ark-scene/drought";
import {ARK_DAYLIGHT, ARK_TIME} from "@/ark-scene/glsl";
import {fireCellAt, type FireFront} from "@/ark-scene/positions/wildfire";

const SMOKE_COLUMNS = 8;
/** Flames drawn on each flaming 4 m cell. */
const FLAMES_PER_CELL = 6;
const SMOKE_PER_COLUMN = 56;

const FLAME_VERTEX = `
attribute vec3 iPos;
attribute float iArr;
attribute float iSeed;
attribute float iScale;
uniform float uNow;
uniform float uFlame;
uniform float arkTime;
varying vec2 vUv;
varying float vSeed;
varying float vHeat;
void main() {
    float life = (uNow - iArr) / uFlame;
    float grow = smoothstep(0.0, 0.05, life) * (1.0 - smoothstep(0.4, 1.0, life));
    float flick = 0.82 + 0.18 * sin(arkTime * 9.1 + iSeed * 40.0) + 0.08 * sin(arkTime * 23.7 + iSeed * 13.0);
    float h = (1.1 + 1.5 * fract(iSeed * 7.13)) * iScale * grow * flick;
    float w = h * 0.75 + 0.3 * grow;
    vec3 right = normalize(vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]));
    vec3 p = iPos + right * (position.x * w) + vec3(0.0, position.y * h, 0.0);
    vUv = uv;
    vSeed = iSeed;
    vHeat = 1.0 - smoothstep(0.2, 1.0, life);
    gl_Position = grow > 0.001 ? projectionMatrix * viewMatrix * vec4(p, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}`;

const FLAME_FRAGMENT = `
uniform float arkTime;
varying vec2 vUv;
varying float vSeed;
varying float vHeat;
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
    float n = fn(vec2(x * 2.5 + vSeed * 9.0, y * 3.0 - arkTime * 3.4)) * 0.65 + fn(vec2(x * 6.0 - vSeed * 4.0, y * 7.0 - arkTime * 6.1)) * 0.35;
    float width = (1.0 - y) * (0.7 + 0.45 * n);
    float shape = 1.0 - smoothstep(width * 0.55, width, abs(x + (n - 0.5) * 0.45 * y));
    shape *= smoothstep(0.0, 0.06, y) * (1.0 - smoothstep(0.55 + 0.4 * n, 1.0, y));
    float heat = clamp((1.0 - y) * shape * (0.6 + 0.6 * vHeat), 0.0, 1.0);
    vec3 col = mix(vec3(0.85, 0.16, 0.02), vec3(1.0, 0.58, 0.1), smoothstep(0.2, 0.55, heat));
    col = mix(col, vec3(1.0, 0.92, 0.6), smoothstep(0.6, 0.95, heat));
    float a = shape * (0.5 + 0.5 * heat);
    if (a < 0.01) discard;
    gl_FragColor = vec4(col * a * 1.7, a);
}`;

const SMOKE_VERTEX = `
attribute float aIdx;
uniform vec4 uBases[${SMOKE_COLUMNS}];
uniform vec2 uWind;
uniform float uScale;
uniform float arkTime;
varying float vA;
varying float vAge;
float sh(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
void main() {
    float col = floor(aIdx / ${SMOKE_PER_COLUMN}.0);
    float i = aIdx - col * ${SMOKE_PER_COLUMN}.0;
    vec4 b = uBases[int(col)];
    float age = fract(arkTime * 0.018 + i / ${SMOKE_PER_COLUMN}.0 + sh(aIdx) * 0.02);
    vec3 p = b.xyz + vec3(0.0, 1.5 + age * 75.0, 0.0) + vec3(uWind.x, 0.0, uWind.y) * pow(age, 1.3) * 95.0 + vec3(sh(aIdx + 1.0) - 0.5, 0.0, sh(aIdx + 2.0) - 0.5) * (2.0 + age * 30.0);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp((3.0 + age * 30.0) * uScale / max(-mv.z, 0.5), 1.0, 900.0);
    vA = b.w * smoothstep(0.0, 0.05, age) * (1.0 - smoothstep(0.5, 1.0, age));
    vAge = age;
}`;

const SMOKE_FRAGMENT = `
uniform float daylight;
varying float vA;
varying float vAge;
void main() {
    vec2 c = gl_PointCoord - 0.5;
    float r = length(c) * 2.0;
    float a = (1.0 - smoothstep(0.35, 1.0, r)) * vA * 0.5;
    if (a < 0.01) discard;
    float lit = 0.3 + 0.7 * clamp(daylight, 0.0, 1.0);
    vec3 tone = mix(vec3(0.15, 0.13, 0.12), vec3(0.56, 0.54, 0.5), smoothstep(0.0, 0.6, vAge)) * lit;
    tone += vec3(0.9, 0.34, 0.08) * (1.0 - smoothstep(0.0, 0.14, vAge)) * (1.0 - 0.75 * clamp(daylight, 0.0, 1.0)) * 0.7;
    gl_FragColor = vec4(tone, a);
}`;

export type FireSceneOptions = {scene: Scene; targets: SceneDroughtTargets; heightAt: (x: number, z: number) => number};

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
    private readonly smoke: Points;
    private readonly smokeMaterial: ShaderMaterial;
    private readonly columns: Vector4[] = Array.from({length: SMOKE_COLUMNS}, () => new Vector4());
    private columnsSet = false;
    private refreshedAt = -Infinity;
    private points: Array<{x: number; z: number; at: number}> = [];
    private smokeNow = 0;
    private wind = {x: 0, z: 0};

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
        this.flameGeometry.setAttribute("iScale", new InstancedBufferAttribute(new Float32Array(FIRE_FLAMES_MAX), 1));
        this.flameGeometry.instanceCount = 0;
        this.flameMaterial = new ShaderMaterial({
            vertexShader: FLAME_VERTEX,
            fragmentShader: FLAME_FRAGMENT,
            uniforms: {uNow: {value: 0}, uFlame: {value: FLAME_DAYS}, arkTime: ARK_TIME},
            transparent: true,
            depthWrite: false,
            blending: AdditiveBlending
        });
        this.flames = new Mesh(this.flameGeometry, this.flameMaterial);
        this.flames.frustumCulled = false;
        this.flames.renderOrder = 3;
        this.flames.name = "ark-fire-flames";
        this.flames.visible = false;
        const smokeGeometry = new BufferGeometry();
        const n = SMOKE_COLUMNS * SMOKE_PER_COLUMN;
        smokeGeometry.setAttribute("position", new Float32BufferAttribute(new Float32Array(n * 3), 3));
        smokeGeometry.setAttribute("aIdx", new BufferAttribute(Float32Array.from({length: n}, (_, i) => i), 1));
        this.smokeMaterial = new ShaderMaterial({
            vertexShader: SMOKE_VERTEX,
            fragmentShader: SMOKE_FRAGMENT,
            uniforms: {uBases: {value: this.columns}, uWind: {value: new Vector2()}, uScale: {value: 600}, arkTime: ARK_TIME, daylight: ARK_DAYLIGHT},
            transparent: true,
            depthWrite: false,
            blending: NormalBlending
        });
        this.smoke = new Points(smokeGeometry, this.smokeMaterial);
        this.smoke.frustumCulled = false;
        this.smoke.renderOrder = 4;
        this.smoke.name = "ark-fire-smoke";
        this.smoke.visible = false;
        options.scene.add(this.flames, this.smoke);
    }

    /** The read's fires. */
    setLevels(fires: readonly SceneFire[]): void {
        this.record.setLevels(fires);
        this.key = "";
    }

    /** Every frame: the fires at Ark day `day` (the shared clock); `viewHeight` the drawing buffer's height and `fov` the camera's (degrees), for the smoke's size. */
    frame(day: number, viewHeight: number, fov: number): void {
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
            this.smoke.visible = false;
            this.points = [];
            this.smokeNow = 0;
            return;
        }
        this.flameMaterial.uniforms.uNow.value = day - this.base;
        // The line's cells and the smoke's columns, a few times a second (the flames grow and die in the shader).
        const realMs = performance.now();
        if (realMs - this.refreshedAt > 300) {
            this.refreshedAt = realMs;
            this.refresh(day);
        }
        // The smoke's columns ease toward the line's points (the points step from cell to cell).
        this.columns.forEach((c, k) => {
            const target = this.columnTargets[k];
            if (!target) return void (c.w = Math.max(c.w - 0.02, 0));
            if (!this.columnsSet || c.w <= 0.001) c.set(target.x, target.y, target.z, c.w);
            else {
                c.x += (target.x - c.x) * 0.02;
                c.y += (target.y - c.y) * 0.02;
                c.z += (target.z - c.z) * 0.02;
            }
            c.w += (target.w - c.w) * 0.05;
        });
        this.columnsSet = true;
        this.smokeMaterial.uniforms.uScale.value = viewHeight / (2 * Math.tan((fov * Math.PI) / 360));
        (this.smokeMaterial.uniforms.uWind.value as Vector2).set(this.wind.x, this.wind.z);
        this.smoke.visible = this.smokeNow > 0.001;
    }

    private columnTargets: Array<Vector4 | null> = [];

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

    /** The flaming cells as flames, the smoke's columns, the chasers and the haze. */
    private refresh(day: number) {
        const grid = wildFireGrid();
        const flames = this.flameGeometry;
        const pos = flames.getAttribute("iPos") as InstancedBufferAttribute;
        const arr = flames.getAttribute("iArr") as InstancedBufferAttribute;
        const seed = flames.getAttribute("iSeed") as InstancedBufferAttribute;
        const scale = flames.getAttribute("iScale") as InstancedBufferAttribute;
        let count = 0;
        const points: Array<{x: number; z: number; at: number}> = [];
        let smoke = 0;
        const targets: Array<Vector4 | null> = [];
        for (const s of this.showing) {
            const look = fireLookAt(s.front, s.flushUntil, day);
            smoke = Math.max(smoke, look.smoke);
            if (!look.burning && look.smoke <= 0.001) continue;
            // (A little ahead: a cell the front reaches in the next second or two is laid already, and grows in the shader.)
            const line = flamePoints(grid, s.front, day + 0.0006, Math.floor((FIRE_FLAMES_MAX - count) / FLAMES_PER_CELL));
            for (const p of line) {
                const c = fireCellAt(grid, p.x, p.z);
                // A cell's few flames, each jittered inside it by its own hash and catching a moment apart (the same for everyone).
                for (let k = 0; k < FLAMES_PER_CELL && count < FIRE_FLAMES_MAX; k++) {
                    const h1 = Math.abs(Math.sin((c * 7 + k) * 12.9898) * 43758.5453) % 1;
                    const h2 = Math.abs(Math.sin((c * 7 + k) * 78.233) * 12543.123) % 1;
                    const x = p.x + (h1 - 0.5) * grid.cell;
                    const z = p.z + (h2 - 0.5) * grid.cell;
                    pos.setXYZ(count, x, this.options.heightAt(x, z), z);
                    arr.setX(count, p.at - this.base + h1 * FLAME_DAYS * 0.15);
                    seed.setX(count, (h1 + h2 * 7.31) % 1);
                    // Grass flames run tall; forest litter creeps low.
                    scale.setX(count, (0.45 + 0.75 * fireFierceness(grid, c)) * (0.6 + 0.4 * h2));
                    count++;
                }
            }
            for (const p of flamePoints(grid, s.front, day, FIRE_AGENTS_MAX)) points.push(p);
            const cols = flamePoints(grid, s.front, day, SMOKE_COLUMNS - targets.length);
            for (const p of cols) targets.push(new Vector4(p.x, Math.max(this.options.heightAt(p.x, p.z), 0), p.z, look.smoke));
            // After it is out: the last columns thin away where they stood.
            if (!cols.length && look.smoke > 0.001) for (let k = targets.length; k < SMOKE_COLUMNS; k++) targets.push(this.columns[k].w > 0.001 ? new Vector4(this.columns[k].x, this.columns[k].y, this.columns[k].z, look.smoke * 0.5) : null);
            const w = fireWind(s.fire.spec, day);
            this.wind = {x: w.x, z: w.z};
        }
        flames.instanceCount = count;
        pos.needsUpdate = true;
        arr.needsUpdate = true;
        seed.needsUpdate = true;
        scale.needsUpdate = true;
        this.flames.visible = count > 0;
        this.points = points;
        this.smokeNow = smoke;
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
        if (!this.points.length || this.smokeNow <= 0.001) return 0;
        let best = Infinity;
        for (const p of this.points) {
            const d = Math.min(Math.hypot(x - p.x, z - p.z), Math.hypot(x - (p.x + this.wind.x * 80), z - (p.z + this.wind.z * 80)));
            if (d < best) best = d;
        }
        return smoothstep(280, 40, best) * this.smokeNow;
    }

    dispose() {
        this.options.scene.remove(this.flames, this.smoke);
        this.flameGeometry.dispose();
        this.flameMaterial.dispose();
        this.smoke.geometry.dispose();
        this.smokeMaterial.dispose();
        this.texture?.dispose();
    }
}

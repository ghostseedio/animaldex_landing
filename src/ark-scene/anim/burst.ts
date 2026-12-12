/**
 * C34-ANIM round 4 (`ark_anim_burst`): the set pieces' bursts. A cloud of dust where a running body hits the ground or
 * kicks off (the cheetah's start, the impala's tumble), and a burst of feathers where a falcon's talons strike a bird.
 *
 * - Dust: soft points (`dust.ts`'s look, many more and longer lived): thrown out low along the blow and up, spreading
 *   as they slow, growing and thinning over `DUST_LIFE`, settling a little. Tinted as dry ground.
 * - Feathers: small cards (a vane and a quill, soft edged), thrown out from the strike along the blow and every way,
 *   slowing fast in the air, then falling slowly, swaying side to side and tumbling (a feather's flutter), fading
 *   after `FEATHER_LIFE`. In the struck bird's colours.
 *
 * Every path is a function of the time since the burst (no stepping) and the burst's seed, so a burst looks the same
 * every time a film is played or re-rendered, and slow motion is the same burst slowed. One draw call each, drawn only
 * while a burst is alive.
 */

import {BufferAttribute, BufferGeometry, CanvasTexture, Color, DoubleSide, DynamicDrawUsage, Euler, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshLambertMaterial, NormalBlending, PlaneGeometry, Points, Quaternion, ShaderMaterial, SRGBColorSpace, Vector3} from "three";
import {ARK_DAYLIGHT} from "@/ark-scene/glsl";

export type BurstKind = "dust" | "feathers";
export type Burst = {
    kind: BurstKind;
    /** Where (world). */
    x: number;
    y: number;
    z: number;
    /** How big (m: about the cloud's spread, or the struck bird's length). */
    size: number;
    /** 0-1 (how many). */
    amount: number;
    /** The blow's way along the ground (unit, world), or 0, 0: every way. */
    dx: number;
    dz: number;
    /** The feathers' colours (sRGB hex), for the struck bird. */
    colors?: number[];
    seed: number;
    at: number;
};

export const DUST_LIFE = 2.6;
export const FEATHER_LIFE = 4.5;
const DUST_MAX = 900;
const FEATHER_MAX = 160;
const DUST_PER = 110;
const FEATHERS_PER = 42;
const DUST = new Color("#c8ad84");
const DUST_DARK = new Color("#9c8463");
const PIGEON = [0x8a8f99, 0x6f7480, 0xb8bcc4, 0xe8e8ea, 0x55596a];

/** A seeded stream of numbers in [0, 1) (mulberry32). */
export function seededStream(seed: number): () => number {
    let a = seed >>> 0 || 1;
    return () => {
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

type Grain = {x: number; y: number; z: number; vx: number; vy: number; vz: number; delay: number; size: number; shade: number; life: number};
type Feather = {x: number; y: number; z: number; vx: number; vy: number; vz: number; delay: number; length: number; color: Color; sway: number; swayHz: number; spin: Vector3; phase: number; fall: number; life: number};

/** A dust grain's place, size (m) and opacity `t` seconds after its burst (null: not yet, or gone). */
export function grainAt(g: Grain, t: number, out: {x: number; y: number; z: number; size: number; alpha: number}): boolean {
    const u = t - g.delay;
    if (u < 0 || u > g.life) return false;
    const k = 2.2;
    const drag = (1 - Math.exp(-u * k)) / k;
    out.x = g.x + g.vx * drag;
    out.z = g.z + g.vz * drag;
    // (Up with the throw, then a slow rise of warm dust, then settling.)
    out.y = g.y + g.vy * drag + 0.05 * u - 0.06 * u * u;
    const life = u / g.life;
    out.size = g.size * (1 + 2.2 * Math.sqrt(life));
    out.alpha = 0.5 * Math.min(u / 0.06, 1) * (1 - life) ** 1.6;
    return true;
}

/** A feather's place `t` seconds after its burst, and its tumble (angles, rad); false: not yet, or gone. */
export function featherAt(f: Feather, t: number, out: {x: number; y: number; z: number; rx: number; ry: number; rz: number; alpha: number}): boolean {
    const u = t - f.delay;
    if (u < 0 || u > f.life) return false;
    // (Thrown, then slowed hard by the air (a feather's drag), then falling at its slow terminal speed, swaying.)
    const k = 5.5;
    const drag = (1 - Math.exp(-u * k)) / k;
    const sway = Math.sin(u * f.swayHz * Math.PI * 2 + f.phase) * f.sway * Math.min(u / 0.4, 1);
    out.x = f.x + f.vx * drag + sway * Math.cos(f.phase);
    out.z = f.z + f.vz * drag + sway * Math.sin(f.phase);
    out.y = f.y + f.vy * drag - f.fall * Math.max(u - 0.15, 0);
    out.rx = f.spin.x * u + Math.sin(u * f.swayHz * Math.PI * 2 + f.phase) * 0.6;
    out.ry = f.spin.y * u;
    out.rz = f.spin.z * u;
    out.alpha = Math.min(1, (f.life - u) / 0.6);
    return true;
}

/** The grains of a dust burst (seeded). */
export function dustGrains(b: Burst): Grain[] {
    const r = seededStream(b.seed * 7919 + 17);
    const n = Math.round(DUST_PER * Math.min(Math.max(b.amount, 0.1), 1.5));
    const out: Grain[] = [];
    const blow = Math.hypot(b.dx, b.dz) > 1e-3;
    for (let i = 0; i < n; i++) {
        const a = r() * Math.PI * 2;
        const along = blow ? 0.6 + r() * 0.9 : 0;
        const speed = b.size * (0.9 + r() * 1.6);
        const out0 = (r() - 0.5) * b.size * 0.4;
        out.push({
            x: b.x + Math.cos(a) * b.size * 0.12 + out0 * b.dz,
            y: b.y + 0.04 + r() * b.size * 0.1,
            z: b.z + Math.sin(a) * b.size * 0.12 - out0 * b.dx,
            vx: Math.cos(a) * speed * 0.8 + b.dx * speed * along,
            vy: b.size * (0.35 + r() * 1.1),
            vz: Math.sin(a) * speed * 0.8 + b.dz * speed * along,
            delay: r() * 0.18,
            size: b.size * (0.16 + r() * 0.22),
            shade: r(),
            life: DUST_LIFE * (0.65 + r() * 0.35)
        });
    }
    return out;
}

/** The feathers of a strike's burst (seeded). */
export function strikeFeathers(b: Burst): Feather[] {
    const r = seededStream(b.seed * 104729 + 3);
    const n = Math.round(FEATHERS_PER * Math.min(Math.max(b.amount, 0.1), 1.5));
    const colors = (b.colors?.length ? b.colors : PIGEON).map((c) => new Color(c));
    const out: Feather[] = [];
    for (let i = 0; i < n; i++) {
        // (Every way, more along the blow: a sphere's direction plus the blow.)
        const yy = r() * 2 - 1, a = r() * Math.PI * 2, s = Math.sqrt(1 - yy * yy);
        const speed = b.size * (3 + r() * 7);
        out.push({
            x: b.x + (r() - 0.5) * b.size * 0.3,
            y: b.y + (r() - 0.5) * b.size * 0.3,
            z: b.z + (r() - 0.5) * b.size * 0.3,
            vx: (s * Math.cos(a) + b.dx * 0.8) * speed,
            vy: yy * speed * 0.8 + b.size * 1.5,
            vz: (s * Math.sin(a) + b.dz * 0.8) * speed,
            delay: r() * 0.05,
            length: b.size * (0.12 + r() * 0.16),
            color: colors[Math.floor(r() * colors.length)],
            sway: b.size * (0.15 + r() * 0.35),
            swayHz: 0.6 + r() * 0.9,
            spin: new Vector3((r() - 0.5) * 9, (r() - 0.5) * 7, (r() - 0.5) * 9),
            phase: r() * Math.PI * 2,
            fall: 0.35 + r() * 0.45,
            life: FEATHER_LIFE * (0.7 + r() * 0.3)
        });
    }
    return out;
}

const VERTEX = `
attribute float alpha;
attribute float size;
attribute vec3 tint;
uniform float viewHeight;
varying float vAlpha;
varying vec3 vTint;
void main() {
    vAlpha = alpha;
    vTint = tint;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    // (Its size in metres on screen: the projection's scale at its depth, so a long lens shows it as big as it is.)
    gl_PointSize = clamp(size * projectionMatrix[1][1] * viewHeight * 0.5 / -mv.z, 1.0, 512.0);
}`;

const FRAGMENT = `
uniform float daylight;
varying float vAlpha;
varying vec3 vTint;
void main() {
    float r = length(gl_PointCoord - 0.5) * 2.0;
    float a = (1.0 - smoothstep(0.2, 1.0, r)) * vAlpha;
    if (a < 0.008) discard;
    gl_FragColor = vec4(vTint * mix(0.35, 1.0, daylight), a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
}`;

/** A plucked contour feather: a pale quill, the vane in angled barbs, soft edged (white: tinted per instance). */
function featherTexture(): CanvasTexture | null {
    if (typeof document === "undefined") return null;
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 192;
    const g = c.getContext("2d");
    if (!g) return null;
    const r = seededStream(91);
    g.clearRect(0, 0, 64, 192);
    g.strokeStyle = "rgba(255,255,255,0.95)";
    g.lineWidth = 2;
    for (let y = 18; y < 180; y += 3) {
        const w = 26 * Math.sin((Math.PI * (y - 10)) / 180) * (0.85 + r() * 0.2);
        g.beginPath();
        g.moveTo(32, y);
        g.lineTo(32 - w, y - 9);
        g.moveTo(32, y);
        g.lineTo(32 + w * 0.8, y - 8);
        g.stroke();
    }
    g.strokeStyle = "rgba(240,236,226,1)";
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(32, 6);
    g.lineTo(32, 188);
    g.stroke();
    const t = new CanvasTexture(c);
    t.colorSpace = SRGBColorSpace;
    return t;
}

export class AnimBurst {
    readonly group = new Group();
    private readonly dustGeometry = new BufferGeometry();
    private readonly dustMaterial: ShaderMaterial;
    private readonly dust: Points;
    private readonly positions = new Float32Array(DUST_MAX * 3);
    private readonly alphas = new Float32Array(DUST_MAX);
    private readonly sizes = new Float32Array(DUST_MAX);
    private readonly tints = new Float32Array(DUST_MAX * 3);
    private readonly feathers: InstancedMesh;
    private readonly featherMaterial: MeshLambertMaterial;
    private bursts: Array<{b: Burst; grains: Grain[]; feathers: Feather[]}> = [];

    constructor() {
        this.dustGeometry.setAttribute("position", new BufferAttribute(this.positions, 3));
        this.dustGeometry.setAttribute("alpha", new BufferAttribute(this.alphas, 1));
        this.dustGeometry.setAttribute("size", new BufferAttribute(this.sizes, 1));
        this.dustGeometry.setAttribute("tint", new BufferAttribute(this.tints, 3));
        this.dustMaterial = new ShaderMaterial({
            vertexShader: VERTEX,
            fragmentShader: FRAGMENT,
            uniforms: {viewHeight: {value: 1080}, daylight: ARK_DAYLIGHT},
            transparent: true,
            depthWrite: false,
            blending: NormalBlending
        });
        this.dust = new Points(this.dustGeometry, this.dustMaterial);
        this.dust.frustumCulled = false;
        this.dust.renderOrder = 8;
        this.dust.visible = false;
        this.dust.name = "anim-burst-dust";
        const map = featherTexture();
        this.featherMaterial = new MeshLambertMaterial({map, color: 0xffffff, side: DoubleSide, alphaTest: 0.35, transparent: false});
        const card = new PlaneGeometry(0.33, 1);
        this.feathers = new InstancedMesh(card, this.featherMaterial, FEATHER_MAX);
        this.feathers.instanceMatrix.setUsage(DynamicDrawUsage);
        this.feathers.instanceColor = new InstancedBufferAttribute(new Float32Array(FEATHER_MAX * 3), 3);
        this.feathers.frustumCulled = false;
        this.feathers.count = 0;
        this.feathers.visible = false;
        this.feathers.name = "anim-burst-feathers";
        this.group.add(this.dust, this.feathers);
        this.group.name = "anim-burst";
    }

    /** The drawing buffer's height in device pixels (a point's size in metres on screen). */
    setView(heightPx: number): void {
        this.dustMaterial.uniforms.viewHeight.value = Math.max(heightPx, 1);
    }

    add(b: Burst): void {
        this.bursts.push({b, grains: b.kind === "dust" ? dustGrains(b) : [], feathers: b.kind === "feathers" ? strikeFeathers(b) : []});
    }

    /** Counts alive now (tests, the harness's log). */
    counts(now: number): {dust: number; feathers: number} {
        let dust = 0, feathers = 0;
        const g = {x: 0, y: 0, z: 0, size: 0, alpha: 0};
        const f = {x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, alpha: 0};
        for (const s of this.bursts) {
            for (const gr of s.grains) if (grainAt(gr, now - s.b.at, g)) dust++;
            for (const fe of s.feathers) if (featherAt(fe, now - s.b.at, f)) feathers++;
        }
        return {dust, feathers};
    }

    step(now: number): void {
        this.bursts = this.bursts.filter((s) => now - s.b.at < Math.max(DUST_LIFE, FEATHER_LIFE) + 0.5 && now - s.b.at > -30);
        const g = {x: 0, y: 0, z: 0, size: 0, alpha: 0};
        let n = 0;
        for (const s of this.bursts) {
            for (const gr of s.grains) {
                if (n >= DUST_MAX) break;
                if (!grainAt(gr, now - s.b.at, g)) continue;
                this.positions[n * 3] = g.x;
                this.positions[n * 3 + 1] = g.y;
                this.positions[n * 3 + 2] = g.z;
                this.alphas[n] = g.alpha;
                this.sizes[n] = g.size;
                const c = gr.shade < 0.3 ? DUST_DARK : DUST;
                this.tints[n * 3] = c.r;
                this.tints[n * 3 + 1] = c.g;
                this.tints[n * 3 + 2] = c.b;
                n++;
            }
        }
        this.dust.visible = n > 0;
        if (n > 0) {
            this.dustGeometry.setDrawRange(0, n);
            for (const name of ["position", "alpha", "size", "tint"]) (this.dustGeometry.getAttribute(name) as BufferAttribute).needsUpdate = true;
        }
        const f = {x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, alpha: 0};
        let m = 0;
        for (const s of this.bursts) {
            for (const fe of s.feathers) {
                if (m >= FEATHER_MAX) break;
                if (!featherAt(fe, now - s.b.at, f) || f.alpha <= 0.02) continue;
                const len = fe.length * Math.min(f.alpha * 1.5, 1);
                mx.compose(v.set(f.x, f.y, f.z), q.setFromEuler(e.set(f.rx, f.ry, f.rz)), sc.set(len, len, len));
                this.feathers.setMatrixAt(m, mx);
                this.feathers.setColorAt(m, fe.color);
                m++;
            }
        }
        this.feathers.count = m;
        this.feathers.visible = m > 0;
        if (m > 0) {
            this.feathers.instanceMatrix.needsUpdate = true;
            if (this.feathers.instanceColor) this.feathers.instanceColor.needsUpdate = true;
        }
    }

    clear(): void {
        this.bursts = [];
        this.dust.visible = false;
        this.feathers.visible = false;
        this.feathers.count = 0;
    }
}

const mx = new Matrix4();
const v = new Vector3();
const q = new Quaternion();
const e = new Euler();
const sc = new Vector3();

export const animBurst = new AnimBurst();

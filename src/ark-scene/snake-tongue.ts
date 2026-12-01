/**
 * PETS-RIG stage 11: a snake's forked tongue, flicked from the front of its mouth (one shared geometry, one instanced
 * mesh for every near snake, coloured by species, hidden beyond 15 m from the camera).
 *
 * Timing and size, measured (pets REFERENCE section 10, "Tongue"):
 * - Ryerson & Schwenk 2022 (Integr. Comp. Biol. 62:852, northern water snakes Nerodia sipedon, 297 aerial flicks of 33
 *   snakes, Table 1): a flick bout of 7.2 +- 1.1 oscillations (range 3 to 10) in air; one full oscillation (down-stroke
 *   and up-stroke) under 0.1 s; the greatest protrusion, 3.3 +- 0.2 cm, after the third oscillation; the tip's arc
 *   6.32 cm a stroke pair at 3.3 cm out (a swing of about +-0.48 rad).
 * - Ryerson & Schwenk 2014 (SICB abstract 45.4, five colubrids): the biggest (Coluber constrictor) 3-4 oscillations a
 *   flick and a smaller tongue for its size; the smallest (Storeria dekayi) 9-11.
 * Chosen, no measurement read (the per-minute rates of Gove & Burghardt 1983 could not be opened): a bout every 1.5 s on
 * the move, 2 s just stopped, 3 s in the awake coil, 9 s settled after a minute, none asleep or striking; the direction
 * (more when exploring, falling toward none when settled) is the open-field result of the Burghardt-era garter snake work.
 */
import {BufferGeometry, Color, DoubleSide, DynamicDrawUsage, Float32BufferAttribute, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshStandardMaterial, Vector3} from "three";

/** One full oscillation (s): Ryerson & Schwenk 2022, "under 0.1 s". */
export const TONGUE_PERIOD = 0.08;
/** The tongue drawn no further than this from the camera (m). */
export const TONGUE_DRAW_M = 15;

/**
 * Oscillations in a bout for a snake of this total length (m): between the three measured points, the smallest
 * colubrid (S. dekayi, ~0.3 m: 10), the water snake (N. sipedon, ~0.8 m: 7.2) and the biggest (C. constrictor, ~1.2 m:
 * 3.5); 3 and more for anything bigger (its smaller tongue), 10 at most. The adults' lengths are typical totals (taken).
 */
export function tongueOscillations(lengthM: number): number {
    const pts: [number, number][] = [[0.3, 10], [0.8, 7.2], [1.2, 3.5]];
    if (lengthM <= pts[0][0]) return 10;
    for (let k = 1; k < pts.length; k++) {
        if (lengthM <= pts[k][0]) {
            const [a, na] = pts[k - 1];
            const [b, nb] = pts[k];
            return Math.round(na + ((lengthM - a) / (b - a)) * (nb - na));
        }
    }
    return 3;
}

/**
 * How far the tongue reaches out of the mouth at most (m): 3.3 cm on a 0.8 m water snake (Ryerson & Schwenk 2022),
 * growing as the square root of the length beyond (chosen exponent: the biggest snakes have smaller tongues for their
 * size, Ryerson & Schwenk 2014), so a 4.4 m python's reaches 7.7 cm, a 0.43 m milk snake's 2.4 cm.
 */
export function tongueReach(lengthM: number): number {
    return 0.033 * Math.sqrt(Math.max(lengthM, 0.05) / 0.8);
}

/** A hash of a bout's number and the snake's seed (0-1). */
function hash01(n: number, seed: number): number {
    const s = Math.sin(n * 127.1 + seed * 311.7) * 43758.5453;
    return s - Math.floor(s);
}

/**
 * The tongue now: how far out (0 in the mouth, 1 at full reach) and its tip's swing (rad, + down). Bouts start at a
 * seeded moment in each `every`-second slot; each is the measured flick: out to 55% in 50 ms, oscillating at
 * `TONGUE_PERIOD`, down-stroke first, out to full reach by the third oscillation, drawn back in 60 ms after the last.
 */
export function tongueAt(clock: number, seed: number, lengthM: number, every: number): {out: number; swing: number} {
    if (!(every > 0)) return {out: 0, swing: 0};
    const n = tongueOscillations(lengthM);
    const bout = n * TONGUE_PERIOD + 0.06;
    const t0 = clock + seed * 97.3;
    const slot = Math.floor(t0 / every);
    const start = slot * every + hash01(slot, seed) * Math.max(every - bout, 0);
    const t = t0 - start;
    if (t < 0 || t > bout) return {out: 0, swing: 0};
    const ease = (v: number) => {
        const c = Math.min(Math.max(v, 0), 1);
        return c * c * (3 - 2 * c);
    };
    const osc = n * TONGUE_PERIOD;
    let out = 0.55 * ease(t / 0.05) + 0.45 * ease(t / (3 * TONGUE_PERIOD));
    if (t > osc) out *= 1 - ease((t - osc) / 0.06);
    const swing = t < osc ? 0.48 * Math.sin((2 * Math.PI * t) / TONGUE_PERIOD) * ease(t / 0.05) : 0;
    return {out, swing};
}

/**
 * Tongue colours (chosen from photographs, not measured): most of these snakes have a near-black tongue; the corn and
 * milk snakes a dark red-black, the Asian vine snake a pale green-grey, the pit vipers a dark red.
 */
const TONGUE_COLOUR: Record<string, number> = {
    "corn-snake": 0x3a1518,
    "milk-snake": 0x3a1518,
    "asian-vine-snake": 0x8b9579,
    "flat-nosed-pit-viper": 0x4a1a1e,
    "sundas-pit-viper": 0x4a1a1e
};
const DEFAULT_TONGUE = 0x1e1a1e;

/** The tongue's shape, one unit long along +z from its root: a stem, then two tines spreading (two crossed ribbons). */
function tongueGeometry(): BufferGeometry {
    const pos: number[] = [];
    const idx: number[] = [];
    // A ribbon along a segment, `w0` to `w1` wide (units of the reach), in the x-z plane and again in the y-z plane.
    const ribbon = (x0: number, z0: number, x1: number, z1: number, w0: number, w1: number) => {
        for (const vertical of [false, true]) {
            const b = pos.length / 3;
            const dx = z1 - z0;
            const dz = -(x1 - x0);
            const l = Math.hypot(dx, dz) || 1;
            const sx = vertical ? 0 : dx / l;
            const sz = vertical ? 0 : dz / l;
            const sy = vertical ? 1 : 0;
            pos.push(x0 - (sx * w0) / 2, -(sy * w0) / 2, z0 - (sz * w0) / 2);
            pos.push(x0 + (sx * w0) / 2, (sy * w0) / 2, z0 + (sz * w0) / 2);
            pos.push(x1 - (sx * w1) / 2, -(sy * w1) / 2, z1 - (sz * w1) / 2);
            pos.push(x1 + (sx * w1) / 2, (sy * w1) / 2, z1 + (sz * w1) / 2);
            idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
        }
    };
    // Stem 0-0.62, about 4.5% of the reach wide; tines 0.62-1, spreading to +-0.11, tapering to 1.5%.
    ribbon(0, 0, 0, 0.64, 0.045, 0.035);
    ribbon(0, 0.62, -0.11, 1, 0.03, 0.012);
    ribbon(0, 0.62, 0.11, 1, 0.03, 0.012);
    const g = new BufferGeometry();
    g.setAttribute("position", new Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
}

/** One frame's tongue: where its root is (world), the head's forward and up (world, unit), its reach (m), how far out and its swing. */
export type TongueDraw = {x: number; y: number; z: number; fx: number; fy: number; fz: number; ux: number; uy: number; uz: number; reach: number; out: number; swing: number; slug: string};

/** Every near snake's tongue in one instanced mesh. */
export class SnakeTongues {
    readonly mesh: InstancedMesh;
    private capacity = 0;
    private readonly m = new Matrix4();
    private readonly f = new Vector3();
    private readonly u = new Vector3();
    private readonly r = new Vector3();
    private readonly colour = new Color();

    constructor() {
        const material = new MeshStandardMaterial({color: 0xffffff, roughness: 0.35, metalness: 0, side: DoubleSide});
        this.mesh = new InstancedMesh(tongueGeometry(), material, 1);
        this.mesh.frustumCulled = false;
        this.mesh.count = 0;
        this.grow(16);
    }

    private grow(capacity: number) {
        this.capacity = capacity;
        const matrices = new InstancedBufferAttribute(new Float32Array(capacity * 16), 16);
        matrices.setUsage(DynamicDrawUsage);
        this.mesh.instanceMatrix = matrices;
        this.mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
    }

    set(list: readonly TongueDraw[]) {
        if (list.length > this.capacity) this.grow(Math.max(list.length, this.capacity * 2));
        let n = 0;
        for (const t of list) {
            if (t.out <= 0.001) continue;
            // The tip swung down (+) or up about the head's side axis, out of the mouth by `out` of its reach (nothing of it
            // behind the mouth: slid back along a swung line it showed under the chin, stage 11's first close-up).
            const f = this.f.set(t.fx, t.fy, t.fz).normalize();
            const r = this.r.crossVectors(f, this.u.set(t.ux, t.uy, t.uz)).normalize();
            const u = this.u.crossVectors(r, f).normalize();
            const c = Math.cos(t.swing);
            const s = Math.sin(t.swing);
            const dx = f.x * c - u.x * s, dy = f.y * c - u.y * s, dz = f.z * c - u.z * s;
            const ux = u.x * c + f.x * s, uy = u.y * c + f.y * s, uz = u.z * c + f.z * s;
            const L = t.reach;
            const out = t.out * L;
            this.m.set(r.x * L, ux * L, dx * out, t.x, r.y * L, uy * L, dy * out, t.y, r.z * L, uz * L, dz * out, t.z, 0, 0, 0, 1);
            this.mesh.setMatrixAt(n, this.m);
            this.mesh.setColorAt(n, this.colour.setHex(TONGUE_COLOUR[t.slug] ?? DEFAULT_TONGUE));
            n++;
        }
        this.mesh.count = n;
        this.mesh.instanceMatrix.needsUpdate = true;
        if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    }
}

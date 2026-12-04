/**
 * CONTACT CENSUS (lane CONTACT, 2026-12-01; the owner: "we need 1000x better collision detection", "better surface
 * detection of objects and things drawn in the world", "animals not properly moving in the backgrounds or teleporting
 * position"): the measure before the fixes, development only (`__arkDebug.census`, driven by
 * `scripts/ark-contact-census.mjs`).
 *
 * Every sample (a few a second while it runs), every animal drawn as a model on screen:
 * - **in a collider**: its body (a capsule along its heading, its own shape: `collide/bodies.ts`) against the colliders
 *   the walkers keep out of (`collide/`), within its height span; how deep, and in what kind;
 * - **on its surface**: the seat audit's probe (`seat/audit-probe.ts`: every vertex of the body as posed against the
 *   triangles drawn round it): hovering over what it rests on, sunk into it, inside a closed solid, its lowest point
 *   under the ground (feet through it). A few animals a sample, in turn (it reads triangles);
 * - **overlapping another**: two bodies' capsules within each other (their height spans meeting).
 * Jumps on screen are the teleport watch's (`teleport-watch.ts`), read by the driver per stop.
 *
 * And at a camera stop, **colliders against what is drawn** (`scanSolids`): a grid of points over the ground round the
 * view, each tested at two heights a body reaches (15 and 50 cm over the ground) for being inside a drawn closed solid
 * (horizontal rays both ways along x and along z through the drawn triangles: an odd count of crossings both ways is
 * inside; a single sheet, a fence's board, is not) and inside a collider. A drawn solid there with no collider; a
 * collider there with nothing drawn; a collider whose top is off the drawn top. Connected cells are one case.
 *
 * Costs nothing in production: the scene makes it only in development.
 */

import {BufferAttribute, Matrix4, Vector3, type InstancedMesh, type Material, type Mesh, type Object3D} from "three";
import type {Collider, ColliderSet} from "@/ark-scene/collide/colliders";
import {colliderDistance, segmentDistance} from "@/ark-scene/collide/colliders";
import {HARD, ROCK, SOFT, TREE, solidClass, solidLabel} from "@/ark-scene/seat/solids";
import {groundMask} from "@/ark-scene/seat/trigrid";
import {batchSlices, isBatched} from "@/ark-scene/seat/batched";
import {keptOf} from "@/ark-scene/seat/audit-probe";

export type CensusArea = "wild" | "zoo" | "farm" | "town";

/** One animal as drawn this frame (the scene's adapter fills it). */
export type CensusBody = {
    id: string;
    slug: string;
    area: CensusArea;
    /** Its base (the foot of its drawn box) and middle across. */
    x: number;
    y: number;
    z: number;
    yaw: number;
    /** Its body as the collisions see it (m). */
    radius: number;
    half: number;
    height: number;
    length: number;
    /** Its drawn level (near, far, rig) and its seat's kind (stand, lie, perch, cling, fly, swim, hang, ride…). */
    level: string;
    kind: string;
    /** The frame it was last drawn. */
    frame: number;
    /** The drawn ground under it (m). */
    ground: number;
};

/** The seat audit's probe on one animal (`SeatProbe.measure`). */
export type CensusSeat = {kind: string; level: string; gap: number | null; low: number | null; on: string; inside: number; of: number; middle: boolean; insideOf: string; leaping: boolean};

type Case = {what: string; id: string; slug: string; area: CensusArea; x: number; y: number; z: number; depth: number; detail: string; at: number; state?: unknown; hits?: number};

/** Seat kinds the colliders and the surfaces hold to (the rest are flying, swimming, carried, hung: left alone). */
const SEATED = new Set(["stand", "lie", "perch", "cling"]);
const GROUNDED = new Set(["stand", "lie", "perch", "cling", "act", "hop", "swing", "grow"]);
/** The seat audit's tolerance: 3 cm. */
export const CENSUS_TOLERANCE = 0.03;
/** A collider counts as entered past 5 cm (a body brushing a fence is not in it). */
export const CENSUS_COLLIDER_DEPTH = 0.05;
const DEPTH_BUCKETS = [0.05, 0.15, 0.3, 0.6, Infinity];

type Tally = {samples: number; animals: Set<string>};
const tally = (): Tally => ({samples: 0, animals: new Set()});

/** The penetration of two bodies' capsules in the plane (m; ≤ 0 apart). */
export function capsuleOverlap(a: {x: number; z: number; yaw: number; radius: number; half: number}, b: {x: number; z: number; yaw: number; radius: number; half: number}): number {
    const ax0 = a.x - Math.sin(a.yaw) * a.half;
    const az0 = a.z - Math.cos(a.yaw) * a.half;
    const ax1 = a.x + Math.sin(a.yaw) * a.half;
    const az1 = a.z + Math.cos(a.yaw) * a.half;
    const bx0 = b.x - Math.sin(b.yaw) * b.half;
    const bz0 = b.z - Math.cos(b.yaw) * b.half;
    const bx1 = b.x + Math.sin(b.yaw) * b.half;
    const bz1 = b.z + Math.cos(b.yaw) * b.half;
    // (Two segments' least distance: the ends against the other segment, unless they cross.)
    const crosses = segmentsCross(ax0, az0, ax1, az1, bx0, bz0, bx1, bz1);
    const d = crosses ? 0 : Math.min(segmentDistance(ax0, az0, bx0, bz0, bx1, bz1), segmentDistance(ax1, az1, bx0, bz0, bx1, bz1), segmentDistance(bx0, bz0, ax0, az0, ax1, az1), segmentDistance(bx1, bz1, ax0, az0, ax1, az1));
    return a.radius + b.radius - d;
}

function segmentsCross(ax: number, az: number, bx: number, bz: number, cx: number, cz: number, dx: number, dz: number): boolean {
    const o = (px: number, pz: number, qx: number, qz: number, rx: number, rz: number) => (qx - px) * (rz - pz) - (qz - pz) * (rx - px);
    const d1 = o(cx, cz, dx, dz, ax, az);
    const d2 = o(cx, cz, dx, dz, bx, bz);
    const d3 = o(ax, az, bx, bz, cx, cz);
    const d4 = o(ax, az, bx, bz, dx, dz);
    return d1 * d2 < 0 && d3 * d4 < 0;
}

/** The collider a body's capsule (three discs down its spine) is deepest in, within its height span, and how deep (m). */
export function bodyInCollider(set: ColliderSet, b: {x: number; z: number; yaw: number; radius: number; half: number; y: number; height: number}, skip?: (c: Collider) => boolean): {collider: Collider; depth: number} | null {
    let best: {collider: Collider; depth: number} | null = null;
    const sx = Math.sin(b.yaw) * b.half;
    const sz = Math.cos(b.yaw) * b.half;
    const near: Collider[] = [];
    for (const k of b.half > 0.01 ? [-1, 0, 1] : [0]) {
        const x = b.x + sx * k;
        const z = b.z + sz * k;
        for (const c of set.near(x, z, b.radius + 0.01, near)) {
            if (c.soft || (skip && skip(c))) continue;
            if (c.gap > 0 && b.radius * 2 < c.gap) continue;
            // (Its height span in the collider's, 2 cm spared at the top: on a rock's top or a log, or under the rails, it is clear.)
            if (!(b.y + b.height > c.y0 && b.y < c.y1 - 0.02)) continue;
            const depth = b.radius - colliderDistance(c, x, z);
            if (depth > 0 && (!best || depth > best.depth)) best = {collider: c, depth};
        }
    }
    return best;
}

export class ContactCensus {
    private running = false;
    private everyMs = 250;
    private lastAt = 0;
    private seatTurn = 0;
    samples = 0;
    private readonly bodies: Record<CensusArea, Set<string>> = {wild: new Set(), zoo: new Set(), farm: new Set(), town: new Set()};
    private readonly bodySamples: Record<CensusArea, number> = {wild: 0, zoo: 0, farm: 0, town: 0};
    /** By area: in a collider (by kind and depth), off its surface, inside a drawn solid, feet through, overlapping. */
    private readonly counts = new Map<string, Tally>();
    private readonly cases: Case[] = [];
    private readonly seen = new Map<string, number>();

    /** Each animal's last seat verdict and its run of the same (off its surface in two probes running is persistent). */
    private readonly runs = new Map<string, {verdict: string; n: number}>();

    constructor(private readonly deps: {
        bodies: () => CensusBody[];
        /** What the scene has it doing (its clip, on the move, its seat's offset, the path that posed it), for the cases. */
        state?: (id: string) => unknown;
        colliders: () => ColliderSet | null;
        /** The seat probe on one animal (null: not drawn as a model now). */
        seat: (id: string) => CensusSeat | null;
        seatBegin: () => void;
        seatEnd: () => void;
        frame: () => number;
    }) {}

    start(everyMs = 250) {
        this.everyMs = everyMs;
        this.running = true;
    }

    stop() {
        this.running = false;
    }

    /** The scene's frame end: a sample when one is due. */
    tick(nowMs: number) {
        if (!this.running || nowMs - this.lastAt < this.everyMs) return;
        this.lastAt = nowMs;
        this.sample();
    }

    private bump(key: string, id: string) {
        let t = this.counts.get(key);
        if (!t) this.counts.set(key, (t = tally()));
        t.samples++;
        t.animals.add(id);
    }

    private keep(c: Case) {
        // (One case per animal and what: its deepest, and how many samples had it.)
        const key = `${c.what}|${c.id}`;
        const at = this.seen.get(key);
        if (at !== undefined) {
            const hits = (this.cases[at].hits ?? 1) + 1;
            if (this.cases[at].depth < c.depth) this.cases[at] = {...c, state: this.deps.state?.(c.id.split("|")[0]) ?? null};
            this.cases[at].hits = hits;
            return;
        }
        this.seen.set(key, this.cases.length);
        this.cases.push({...c, hits: 1, state: this.deps.state?.(c.id.split("|")[0]) ?? null});
    }

    /** One animal now, all measures (the driver's confirmation before a still). */
    measureOne(id: string): {collider: {id: string; kind: string; depth: number} | null; seat: CensusSeat | null; body: CensusBody | null; state: unknown} {
        const b = this.deps.bodies().find((x) => x.id === id) ?? null;
        const set = this.deps.colliders();
        const hit = b && set ? bodyInCollider(set, b, b.kind === "perch" || b.kind === "cling" ? (c) => c.kind === "trunk" || c.kind === "fence" || c.kind === "post" || c.kind === "rock" : undefined) : null;
        this.deps.seatBegin();
        const seat = this.deps.seat(id);
        this.deps.seatEnd();
        return {collider: hit ? {id: hit.collider.id, kind: hit.collider.kind, depth: Math.round(hit.depth * 1000) / 1000} : null, seat, body: b, state: this.deps.state?.(id) ?? null};
    }

    /** One sample now: every animal drawn this frame or the last. */
    sample(seatMost = 24) {
        const frame = this.deps.frame();
        const set = this.deps.colliders();
        const all = this.deps.bodies().filter((b) => frame - b.frame <= 1);
        this.samples++;
        const now = Math.round(performance.now() / 100) / 10;
        for (const b of all) {
            this.bodies[b.area].add(b.id);
            this.bodySamples[b.area]++;
            this.bump(`${b.area}|drawn`, b.id);
            if (!GROUNDED.has(b.kind)) continue;
            this.bump(`${b.area}|grounded`, b.id);
            if (set) {
                // (On a tree, a wall, a fence or a rock it clings to or perches on, that thing is under it: not counted as in it.
                // A rock's collider reaches its highest point over all it covers, lane CONTACT M3: one perched on its
                // shoulder is under that top. The seat probe still sees one in the drawn rock.)
                const held = b.kind === "perch" || b.kind === "cling";
                const hit = bodyInCollider(set, b, held ? (c) => c.kind === "trunk" || c.kind === "fence" || c.kind === "post" || c.kind === "rock" : undefined);
                if (hit && hit.depth > CENSUS_COLLIDER_DEPTH) {
                    const bucket = DEPTH_BUCKETS.find((d) => hit.depth <= d)!;
                    this.bump(`${b.area}|collider`, b.id);
                    this.bump(`${b.area}|collider:${hit.collider.kind}`, b.id);
                    this.bump(`${b.area}|collider<=${bucket === Infinity ? "inf" : bucket}`, b.id);
                    this.keep({what: `in-${hit.collider.kind}`, id: b.id, slug: b.slug, area: b.area, x: b.x, y: b.y, z: b.z, depth: Math.round(hit.depth * 1000) / 1000, detail: `${hit.collider.id} (${b.kind}, r ${b.radius.toFixed(2)})`, at: now});
                }
            }
        }
        // Overlaps: every two drawn bodies on the ground whose capsules and height spans meet.
        const grid = new Map<number, CensusBody[]>();
        const ground = all.filter((b) => GROUNDED.has(b.kind));
        for (const b of ground) {
            const k = (Math.floor(b.x / 2) + 32768) * 65536 + (Math.floor(b.z / 2) + 32768);
            const at = grid.get(k);
            if (at) at.push(b);
            else grid.set(k, [b]);
        }
        const pairs = new Set<string>();
        for (const a of ground) {
            const i = Math.floor(a.x / 2);
            const j = Math.floor(a.z / 2);
            for (let di = -2; di <= 2; di++)
                for (let dj = -2; dj <= 2; dj++) {
                    const list = grid.get((i + di + 32768) * 65536 + (j + dj + 32768));
                    if (!list) continue;
                    for (const b of list) {
                        if (b.id <= a.id) continue;
                        if (!(a.y + a.height > b.y && b.y + b.height > a.y)) continue;
                        const depth = capsuleOverlap(a, b);
                        if (depth <= Math.max(0.02, 0.25 * Math.min(a.radius, b.radius))) continue;
                        const key = `${a.id}|${b.id}`;
                        if (pairs.has(key)) continue;
                        pairs.add(key);
                        const same = a.slug === b.slug ? "same" : "other";
                        this.bump(`${a.area}|overlap`, key);
                        this.bump(`${a.area}|overlap:${same}`, key);
                        this.keep({what: "overlap", id: key, slug: `${a.slug}+${b.slug}`, area: a.area, x: (a.x + b.x) / 2, y: Math.min(a.y, b.y), z: (a.z + b.z) / 2, depth: Math.round(depth * 1000) / 1000, detail: `${a.kind}/${b.kind} r ${a.radius.toFixed(2)}/${b.radius.toFixed(2)}`, at: now});
                    }
                }
        }
        // The seat probe on a few drawn near, in turn.
        const near = ground.filter((b) => b.level !== "far" && SEATED.has(b.kind));
        if (near.length) {
            this.deps.seatBegin();
            const n = Math.min(seatMost, near.length);
            for (let k = 0; k < n; k++) {
                const b = near[(this.seatTurn + k) % near.length];
                const m = this.deps.seat(b.id);
                if (!m) continue;
                this.bump(`${b.area}|seated`, b.id);
                const inside = m.middle || m.inside >= 2;
                const verdict = inside ? "inside" : m.gap === null ? "nothing" : (m.low ?? 0) > CENSUS_TOLERANCE && !m.leaping ? "floating" : m.gap < -CENSUS_TOLERANCE ? "sunk" : "ok";
                const run = this.runs.get(b.id);
                const n = run && run.verdict === verdict ? run.n + 1 : 1;
                this.runs.set(b.id, {verdict, n});
                if (n === 2 && verdict !== "ok") this.bump(`${b.area}|persistent-${verdict}`, b.id);
                if (inside) {
                    this.bump(`${b.area}|inside-drawn`, b.id);
                    this.keep({what: "inside-drawn", id: b.id, slug: b.slug, area: b.area, x: b.x, y: b.y, z: b.z, depth: m.inside / Math.max(m.of, 1), detail: `${m.insideOf} (${m.inside}/${m.of} points${m.middle ? ", middle" : ""}, ${m.kind})`, at: now});
                }
                if (m.gap === null) {
                    this.bump(`${b.area}|nothing-under`, b.id);
                    continue;
                }
                if ((m.low ?? 0) > CENSUS_TOLERANCE && !m.leaping) {
                    this.bump(`${b.area}|floating`, b.id);
                    this.keep({what: "floating", id: b.id, slug: b.slug, area: b.area, x: b.x, y: b.y, z: b.z, depth: Math.round((m.low ?? 0) * 1000) / 1000, detail: `over ${m.on} (${m.kind}, ${m.level})`, at: now});
                } else if (m.gap < -CENSUS_TOLERANCE) {
                    this.bump(`${b.area}|sunk`, b.id);
                    this.keep({what: "sunk", id: b.id, slug: b.slug, area: b.area, x: b.x, y: b.y, z: b.z, depth: Math.round(-m.gap * 1000) / 1000, detail: `in ${m.on} (${m.kind}, ${m.level})`, at: now});
                }
                // (Its lowest point under the drawn ground: a foot through it.)
                if ((m.low ?? 0) < -0.06 && /ground|floor|^$/.test(m.on)) this.bump(`${b.area}|feet-through`, b.id);
            }
            this.deps.seatEnd();
            this.seatTurn = (this.seatTurn + n) % Math.max(near.length, 1);
        }
    }

    /** The numbers by area: samples and distinct animals for each measure; and the worst cases. */
    report(worst = 40) {
        const areas: CensusArea[] = ["wild", "zoo", "farm", "town"];
        const byArea = Object.fromEntries(
            areas.map((area) => {
                const rows: Record<string, {samples: number; animals: number}> = {};
                this.counts.forEach((t, key) => {
                    const [a, what] = key.split("|");
                    if (a === area) rows[what] = {samples: t.samples, animals: t.animals.size};
                });
                return [area, {animals: this.bodies[area].size, animalSamples: this.bodySamples[area], ...rows}];
            })
        );
        return {samples: this.samples, byArea, worst: [...this.cases].sort((a, b) => b.depth - a.depth).slice(0, worst), cases: this.cases.length};
    }

    /** Every case kept (for the driver's own ranking). */
    allCases(): Case[] {
        return this.cases.slice();
    }

    reset() {
        this.samples = 0;
        this.counts.clear();
        this.cases.length = 0;
        this.seen.clear();
        this.runs.clear();
        for (const a of Object.keys(this.bodies) as CensusArea[]) {
            this.bodies[a].clear();
            this.bodySamples[a] = 0;
        }
    }
}

// MARK: Colliders against what is drawn

type Slice = {cls: number; label: string};

/** The drawn closed things round a square: every drawn triangle of a solid (rock, built, wood, tree), in the world. */
let scanStamp = 0;

function gatherTriangles(scene: Object3D, x0: number, z0: number, x1: number, z1: number, y0: number, y1: number): {tri: Float32Array; owner: Int32Array; slices: Slice[]; count: number; unknown: string[]} {
    const out: number[] = [];
    const owners: number[] = [];
    const slices: Slice[] = [];
    const unknown = new Set<string>();
    const world = new Matrix4();
    const inst = new Matrix4();
    const v = new Vector3();
    const walk = (object: Object3D, shown: boolean) => {
        const visible = shown && object.visible;
        const mesh = object as Mesh;
        if (visible && mesh.isMesh && !mesh.userData?.solidProxy && mesh.geometry?.getAttribute?.("position") && !mesh.geometry.getAttribute("arkInstance") && !mesh.geometry.getAttribute("arkRigA")) {
            const label = solidLabel(mesh);
            let cls = label === "||" ? 0 : solidClass(label);
            if (cls < 0) {
                unknown.add(label);
                cls = HARD;
            }
            // (The wild island's canopy trees are drawn whole in one mesh, "soft" to the seat for what rests on their
            // leaves; at a body's height only their trunks are there.)
            if (/^canopy\|/.test(label)) cls = TREE;
            const material = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as Material | undefined;
            // (A batched mesh whose instances stand where they are drawn, the zoo's rockwork: per geometry, `seat/batched.ts`.)
            const batch = isBatched(mesh) ? batchSlices(mesh, --scanStamp) : null;
            const parts = batch ? batch.map((slice) => ({geometry: slice.geometry, instanced: slice as {count: number; getMatrixAt(i: number, m: Matrix4): unknown} | null})) : [{geometry: mesh.geometry, instanced: (mesh as InstancedMesh).isInstancedMesh ? (mesh as InstancedMesh) : null}];
            for (const {geometry, instanced} of parts) {
            if (cls > 0 && cls !== SOFT && material && (!instanced || instanced.count > 0)) {
                const position = keptOf(geometry.getAttribute("position") as BufferAttribute);
                const index = geometry.index ? keptOf(geometry.index) : null;
                const first = Math.max(geometry.drawRange.start, 0);
                const count = Math.min(index ? index.count : position.count, first + (Number.isFinite(geometry.drawRange.count) ? geometry.drawRange.count : Infinity));
                if (position.count >= 3 && count >= 3) {
                    const groundTris = groundMask(geometry, Math.ceil(count / 3));
                    const slice = slices.length;
                    slices.push({cls, label});
                    for (let i = 0; i < (instanced ? instanced.count : 1); i++) {
                        if (instanced) {
                            instanced.getMatrixAt(i, inst);
                            world.multiplyMatrices(mesh.matrixWorld, inst);
                        } else world.copy(mesh.matrixWorld);
                        // (Its box, roughly: the instance's position within the square's reach of 20 m.)
                        const e = world.elements;
                        if (instanced && (e[12] < x0 - 20 || e[12] > x1 + 20 || e[14] < z0 - 20 || e[14] > z1 + 20)) continue;
                        for (let t = first; t + 2 < count; t += 3) {
                            if (groundTris && groundTris[t / 3]) continue;
                            let ax = 0;
                            let ay = 0;
                            let az = 0;
                            let lo = Infinity;
                            let hiX = -Infinity;
                            let loZ = Infinity;
                            let hiZ = -Infinity;
                            let loY = Infinity;
                            let hiY = -Infinity;
                            const start = out.length;
                            for (let k = 0; k < 3; k++) {
                                const vi = index ? index.getX(t + k) : t + k;
                                v.set(position.getX(vi), position.getY(vi), position.getZ(vi)).applyMatrix4(world);
                                out.push(v.x, v.y, v.z);
                                lo = Math.min(lo, v.x);
                                hiX = Math.max(hiX, v.x);
                                loZ = Math.min(loZ, v.z);
                                hiZ = Math.max(hiZ, v.z);
                                loY = Math.min(loY, v.y);
                                hiY = Math.max(hiY, v.y);
                                ax += v.x;
                                ay += v.y;
                                az += v.z;
                            }
                            if (hiX < x0 || lo > x1 || hiZ < z0 || loZ > z1 || hiY < y0 || loY > y1 || !Number.isFinite(ax + ay + az)) out.length = start;
                            else owners.push(slice);
                        }
                    }
                }
            }
            }
        }
        for (const child of object.children) walk(child, visible);
    };
    walk(scene, true);
    return {tri: new Float32Array(out), owner: Int32Array.from(owners), slices, count: owners.length, unknown: Array.from(unknown).sort()};
}

export type ScanCase = {what: "drawn-no-collider" | "collider-no-drawn" | "collider-top-off"; x: number; z: number; area: number; height: number; by: number; label: string; collider: string};

/**
 * Colliders against what is drawn over the square (cx ± half, cz ± half) at `step` m: per point, whether a drawn closed
 * solid and a collider are at 15 and 50 cm over the ground, and the drawn top against the collider's top there.
 */
export function scanSolids(scene: Object3D, set: ColliderSet, ground: (x: number, z: number) => number, cx: number, cz: number, half = 30, step = 0.5): {points: number; drawnSolid: number; colliderSolid: number; both: number; drawnOnly: number; colliderOnly: number; topOff: number; cases: ScanCase[]; triangles: number; labels: Record<string, number>; unknown: string[]; ms: number} {
    const started = performance.now();
    const n = Math.round((2 * half) / step) + 1;
    const x0 = cx - half;
    const z0 = cz - half;
    const g = new Float32Array(n * n);
    let gLo = Infinity;
    let gHi = -Infinity;
    for (let j = 0; j < n; j++)
        for (let i = 0; i < n; i++) {
            const h = ground(x0 + i * step, z0 + j * step);
            g[j * n + i] = h;
            if (Number.isFinite(h)) {
                gLo = Math.min(gLo, h);
                gHi = Math.max(gHi, h);
            }
        }
    const margin = 18;
    const {tri, owner, slices, count, unknown} = gatherTriangles(scene, x0 - margin, z0 - margin, x0 + 2 * half + margin, z0 + 2 * half + margin, gLo - 0.5, gHi + 40);
    const HEIGHTS = [0.15, 0.5];
    // Inside, by parity: crossings of the line at each point's height through each triangle, along rows (x) and columns (z).
    const insideAt = [new Uint8Array(n * n), new Uint8Array(n * n)];
    const labelAt = new Int32Array(n * n).fill(-1);
    const topAt = new Float32Array(n * n).fill(-Infinity);
    for (const axis of [0, 1] as const) {
        // Bin the triangles by the row (axis 0: z; axis 1: x) lines they span.
        const bins: number[][] = Array.from({length: n}, () => []);
        for (let t = 0; t < count; t++) {
            const o = t * 9;
            const a = axis === 0 ? 2 : 0;
            const lo = Math.min(tri[o + a], tri[o + 3 + a], tri[o + 6 + a]);
            const hi = Math.max(tri[o + a], tri[o + 3 + a], tri[o + 6 + a]);
            const base = axis === 0 ? z0 : x0;
            const r0 = Math.max(Math.ceil((lo - base) / step), 0);
            const r1 = Math.min(Math.floor((hi - base) / step), n - 1);
            for (let r = r0; r <= r1; r++) bins[r].push(t);
        }
        for (let r = 0; r < n; r++) {
            const line = (axis === 0 ? z0 : x0) + r * step;
            for (let hk = 0; hk < HEIGHTS.length; hk++) {
                const rise = HEIGHTS[hk];
                // Where along the line (u: x for rows, z for columns) the line at its height crosses a triangle, and whose.
                const crossings: Array<[number, number]> = [];
                for (const t of bins[r]) {
                    const o = t * 9;
                    // The triangle's cut by the plane (z = line or x = line): a segment in (u, y).
                    const pts: Array<[number, number]> = [];
                    for (let k = 0; k < 3; k++) {
                        const p = o + k * 3;
                        const q = o + ((k + 1) % 3) * 3;
                        const pc = axis === 0 ? tri[p + 2] : tri[p];
                        const qc = axis === 0 ? tri[q + 2] : tri[q];
                        if ((pc - line) * (qc - line) > 0 || pc === qc) continue;
                        const s = (line - pc) / (qc - pc);
                        if (s < 0 || s > 1) continue;
                        const pu = axis === 0 ? tri[p] : tri[p + 2];
                        const qu = axis === 0 ? tri[q] : tri[q + 2];
                        pts.push([pu + (qu - pu) * s, tri[p + 1] + (tri[q + 1] - tri[p + 1]) * s]);
                    }
                    if (pts.length < 2) continue;
                    const [[ua, ya], [ub, yb]] = pts;
                    // The probe's height along the line between ua and ub: the ground's at the nearest point, plus the rise.
                    const um = (ua + ub) / 2;
                    const idx = Math.min(Math.max(Math.round((um - (axis === 0 ? x0 : z0)) / step), 0), n - 1);
                    const gh = axis === 0 ? g[r * n + idx] : g[idx * n + r];
                    if (!Number.isFinite(gh)) continue;
                    const h = gh + rise;
                    if ((ya - h) * (yb - h) > 0 || ya === yb) continue;
                    const s = (h - ya) / (yb - ya);
                    crossings.push([ua + (ub - ua) * s, owner[t]]);
                }
                if (!crossings.length) continue;
                // Each point: odd crossings of one mesh before it and odd after it is inside that mesh. (Lane SURFACES
                // 12-04: counted over every mesh together, one mesh crossed once (open, or grazed at a vertex) turned all
                // the line to the next mesh's wall "inside", named after the nearest crossing: on the wild island, 37 m2
                // of ground and a sandstone butte's foot as "an old termite mound, 15 m tall" 18 m from the mound.)
                const byOwner = new Map<number, number[]>();
                for (const [u, o] of crossings) {
                    const list = byOwner.get(o);
                    if (list) list.push(u);
                    else byOwner.set(o, [u]);
                }
                byOwner.forEach((list, o) => {
                    if (list.length < 2) return;
                    list.sort((p, q) => p - q);
                    let c = 0;
                    for (let i = 0; i < n; i++) {
                        const u = (axis === 0 ? x0 : z0) + i * step;
                        while (c < list.length && list[c] < u) c++;
                        if (c % 2 === 1 && (list.length - c) % 2 === 1) {
                            const at = axis === 0 ? r * n + i : i * n + r;
                            insideAt[hk][at] |= 1 << axis;
                            if (labelAt[at] < 0) labelAt[at] = o;
                        }
                    }
                });
            }
        }
    }
    // The drawn top (rock and built, not a tree's crown) straight over each point: the triangles by cell.
    {
        const cellOf = new Map<number, number[]>();
        for (let t = 0; t < count; t++) {
            const cls = slices[owner[t]].cls;
            if (!(cls & (ROCK | HARD))) continue;
            const o = t * 9;
            const i0 = Math.max(Math.ceil((Math.min(tri[o], tri[o + 3], tri[o + 6]) - x0) / step), 0);
            const i1 = Math.min(Math.floor((Math.max(tri[o], tri[o + 3], tri[o + 6]) - x0) / step), n - 1);
            const j0 = Math.max(Math.ceil((Math.min(tri[o + 2], tri[o + 5], tri[o + 8]) - z0) / step), 0);
            const j1 = Math.min(Math.floor((Math.max(tri[o + 2], tri[o + 5], tri[o + 8]) - z0) / step), n - 1);
            for (let j = j0; j <= j1; j++)
                for (let i = i0; i <= i1; i++) {
                    const k = j * n + i;
                    const at = cellOf.get(k);
                    if (at) at.push(t);
                    else cellOf.set(k, [t]);
                }
        }
        cellOf.forEach((list, k) => {
            const px = x0 + (k % n) * step;
            const pz = z0 + Math.floor(k / n) * step;
            let top = -Infinity;
            for (const t of list) {
                const o = t * 9;
                const y = heightInTriangle(px, pz, tri[o], tri[o + 1], tri[o + 2], tri[o + 3], tri[o + 4], tri[o + 5], tri[o + 6], tri[o + 7], tri[o + 8]);
                if (y !== null && y > top) top = y;
            }
            topAt[k] = top;
        });
    }
    // Each point against the colliders (hard ones: not shrubs, not soft, not the garden pond).
    const near: Collider[] = [];
    const kindOf = new Int32Array(n * n).fill(-1);
    const colliderIds: string[] = [];
    const colliderTop = new Float32Array(n * n).fill(NaN);
    const type = new Uint8Array(n * n); // 1 drawn-only, 2 collider-only, 3 top off
    let drawnSolid = 0;
    let colliderSolid = 0;
    let both = 0;
    let drawnOnly = 0;
    let colliderOnly = 0;
    let topOff = 0;
    for (let j = 0; j < n; j++)
        for (let i = 0; i < n; i++) {
            const k = j * n + i;
            const x = x0 + i * step;
            const z = z0 + j * step;
            const gh = g[k];
            if (!Number.isFinite(gh)) continue;
            const drawn = insideAt[0][k] === 3 || insideAt[1][k] === 3;
            let inC: Collider | null = null;
            let edge = false;
            for (const c of set.near(x, z, 0.3, near)) {
                // (Shrubs, brambles and beds are plants; the garden pond is drawn water over dry ground. A raised pool's rim counts.)
                if (c.soft || c.kind === "shrub" || c.id === "pond:garden") continue;
                const d = colliderDistance(c, x, z);
                const spans = HEIGHTS.some((h) => gh + h > c.y0 && gh + h < c.y1);
                if (!spans) continue;
                if (d < -0.15) inC = inC && inC.y1 > c.y1 ? inC : c;
                else if (d < 0.3) edge = true;
            }
            if (drawn) drawnSolid++;
            if (inC) colliderSolid++;
            if (drawn && inC) both++;
            if (drawn && !inC && !edge) {
                drawnOnly++;
                type[k] = 1;
            } else if (inC && !drawn && !(topAt[k] > gh + 0.1) && !(inC.gap > 0) && inC.kind !== "fence") {
                // (A hedge's collider, its gap for a small animal, is drawn as foliage: not a closed solid here. A fence is
                // drawn as rails, wire and mesh: sheets, never a closed solid to this test.)
                colliderOnly++;
                type[k] = 2;
            } else if (inC && drawn && Number.isFinite(topAt[k]) && inC.kind !== "fence" && inC.kind !== "trunk" && inC.kind !== "post") {
                const off = inC.y1 - topAt[k];
                if (Math.abs(off) > Math.max(0.25, 0.25 * (topAt[k] - gh))) {
                    topOff++;
                    type[k] = 3;
                    colliderTop[k] = off;
                }
            }
            if (inC) {
                let id = colliderIds.indexOf(inC.id);
                if (id < 0) id = colliderIds.push(inC.id) - 1;
                kindOf[k] = id;
            }
        }
    // Connected cells of one kind of mismatch: one case each.
    const cases: ScanCase[] = [];
    const done = new Uint8Array(n * n);
    for (let k = 0; k < n * n; k++) {
        if (!type[k] || done[k]) continue;
        const what = type[k];
        const stack = [k];
        done[k] = 1;
        let cells = 0;
        let sx = 0;
        let sz = 0;
        let height = 0;
        let by = 0;
        const labels = new Map<number, number>();
        const ids = new Map<number, number>();
        while (stack.length) {
            const c = stack.pop()!;
            cells++;
            const i = c % n;
            const j = Math.floor(c / n);
            sx += x0 + i * step;
            sz += z0 + j * step;
            if (Number.isFinite(topAt[c])) height = Math.max(height, topAt[c] - g[c]);
            if (what === 3) by = Math.abs(colliderTop[c]) > Math.abs(by) ? colliderTop[c] : by;
            if (labelAt[c] >= 0) labels.set(labelAt[c], (labels.get(labelAt[c]) ?? 0) + 1);
            if (kindOf[c] >= 0) ids.set(kindOf[c], (ids.get(kindOf[c]) ?? 0) + 1);
            for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                const ii = i + di;
                const jj = j + dj;
                if (ii < 0 || jj < 0 || ii >= n || jj >= n) continue;
                const q = jj * n + ii;
                if (!done[q] && type[q] === what) {
                    done[q] = 1;
                    stack.push(q);
                }
            }
        }
        const label = labels.size ? slices[Array.from(labels.entries()).sort((a, b) => b[1] - a[1])[0][0]].label : "";
        const collider = ids.size ? colliderIds[Array.from(ids.entries()).sort((a, b) => b[1] - a[1])[0][0]] : "";
        cases.push({what: what === 1 ? "drawn-no-collider" : what === 2 ? "collider-no-drawn" : "collider-top-off", x: Math.round((sx / cells) * 100) / 100, z: Math.round((sz / cells) * 100) / 100, area: cells * step * step, height: Math.round(height * 100) / 100, by: Math.round(by * 100) / 100, label, collider});
    }
    cases.sort((a, b) => b.area - a.area);
    const bySlice = new Map<string, number>();
    for (let t = 0; t < count; t++) bySlice.set(slices[owner[t]].label, (bySlice.get(slices[owner[t]].label) ?? 0) + 1);
    return {points: n * n, drawnSolid, colliderSolid, both, drawnOnly, colliderOnly, topOff, cases, triangles: count, labels: Object.fromEntries(bySlice), unknown, ms: Math.round(performance.now() - started)};
}

/** The height of a triangle straight over (x, z), or null when the point is not over it. */
function heightInTriangle(x: number, z: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number): number | null {
    const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    if (Math.abs(d) < 1e-12) return null;
    const l1 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d;
    const l2 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d;
    const l3 = 1 - l1 - l2;
    if (l1 < -1e-6 || l2 < -1e-6 || l3 < -1e-6) return null;
    return l1 * ay + l2 * by + l3 * cy;
}

/** For the tests: TREE is a solid the scan counts (trunks); SOFT is not. */
export const SCAN_CLASSES = {counted: ROCK | HARD | TREE, skipped: SOFT};

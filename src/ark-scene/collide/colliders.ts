/**
 * The world's solid things as colliders (motion pass L5, the owner: "animals walk through fences and rocks"): every
 * fence, building, trunk, rock, log and hay bale as drawn, from the lanes' own sources (never hand-copied numbers), so
 * when the scenery lane moves a tree or replaces a rock, the colliders move with it.
 *
 * - Fences: the house plots' picket runs (`home-layout.ts` picketRuns: the gate is a gap), the smallholdings' paddock
 *   rails (`paddockFence`: a gate is a gap; no rail where a rock stands, which is then the rock), and the farm's field
 *   fences (`decor.ts` "fence" items: `vegetation.ts` fence(), posts at ±1.2 m, rails 2.45 m long at 0.45 and 0.85 m).
 *   A rail fence's rails start 0.4 m up and its posts reach the ground, so a hen walks under the rails; a picket fence
 *   is solid to the ground but its gaps let anything narrower than `PICKET_GAP` through.
 * - Buildings: each house plot's cottage (`cottageStyle(plot).scale` of `COTTAGE`), each smallholding's barn or shed
 *   (`barnStyle(plot).size`), and what the props lay on a plot that is solid (`plotKeepOuts`: the compost bin, the water
 *   butt, the hay shelter and its loose hay, the troughs, the coop). Vegetable beds are walked over.
 * - Trunks: every decor and forest-fill tree as drawn (`tree-assets.ts` assetTrunk for an asset tree, `vegetation.ts`
 *   trunkOf otherwise), from the foot to where the leaves hide it. Shrubs are soft (walked into, not counted).
 * - Rocks: `map/rocks.ts` drawnRocks (the scenery lane makes it list every solid rock: decor rocks, outcrops, boulders).
 * - Fallen logs (`floor-assets.ts`: floorLogs on v3, floorObstacles on v2) and hay bales (decor "hay": a bale on its
 *   side), lamp posts.
 * - Soft, for the paths only: shrubs (walkers go round them, as the walk grid always kept them; a body brushing one is
 *   not passing through anything). And the garden pond with its ring of stones (drawn water over dry ground: walkers
 *   drink at its edge, never walk in; ducks and frogs on its surface are on it).
 *
 * Everything is a pure function of the world and the hamlet's plots: every viewer has the same colliders.
 */

import {hostNames} from "@/ark-scene/host-ids";
import {noHamlet, onHamletSwitch} from "@/ark-scene/no-hamlet";
import {forestFill, worldDecor, type DecorItem} from "@/ark-scene/decor";
import {moundTop, savannaMounds} from "@/ark-scene/mounds";
import {drawnMoundReach} from "@/ark-scene/collide/mound-reach";
import {assetTreePlacement, assetTrunk} from "@/ark-scene/tree-assets";
import {placedTrunk, type Trunk} from "@/ark-scene/tree-climb";
import {shrubCore, trunkOf} from "@/ark-scene/vegetation";
import {canopyTree, COTTAGE, DECOR_SINK} from "@/ark-scene/micro-decor";
import {drawnRocks} from "@/ark-scene/map/rocks";
import {rockParts} from "@/ark-scene/collide/rock-parts";
import {floorLogs, floorObstacles} from "@/ark-scene/floor-assets";
import {barnStyle, cottageStyle, defaultHomePlots, GARDEN, paddockFence, paddockRect, paddockSegments, PADDOCK_POST_TOP, picketRuns, PICKET_POST_TOP, plotFrame, plotKeepOuts, type HomePlot} from "@/ark-scene/props/home-layout";
import {arkWildWorld, arkWorld, onArkWorld, sampleGround} from "@/ark-scene/world";
import {basaltBlocks, fallsBlocks} from "@/ark-scene/islands/wild/falls";
import {jungleTrees} from "@/ark-scene/islands/wild/jungle";
import {columnTalus, landformPieces, landformSteps} from "@/ark-scene/islands/wild/art/landforms";
import {GARDEN_POND} from "@/ark-scene/micro-decor";
import {POND_STONES} from "@/ark-scene/world-sampler";
import {ballRadius, coneDistance, CONE_MIN_R, type SolidBall, type TrunkCone} from "@/ark-control/solids";
import {BUTTRESS_FINS, buttressFins, jungleFeet} from "@/ark-scene/islands/wild/art/canopy-kit";
import {flareDistance, flareOutline, flareReach, hasFlare, type TrunkFlare} from "@/ark-control/trunk-flare";

export type ColliderKind = "fence" | "building" | "trunk" | "rock" | "log" | "hay" | "post" | "shrub" | "pond" | "cliff";

type ColliderBase = {
    kind: ColliderKind;
    /** Stable id (kind and source), for reports. */
    id: string;
    /** Its foot and its top (m). A body wholly above the top or below the foot is clear of it. */
    y0: number;
    y1: number;
    /** Its middle and how far any part of it reaches from there (m), for the index. */
    cx: number;
    cz: number;
    reach: number;
    /** A gap a body narrower than this (m across) slips through (a picket fence's), else 0. */
    gap: number;
    /** Soft: paths go round it, but a body may brush into it (a shrub). */
    soft?: boolean;
};

/** A vertical cylinder; a drawn trunk's leans and tapers up its height (`cone`: `solids.ts` TrunkCone, the foot at (cx, cz)). */
export type CircleCollider = ColliderBase & {shape: "circle"; r: number; cone?: TrunkCone; ball?: SolidBall};
/** An oriented box (`map/rocks.ts` DrawnRock's frame: local x = dx cos − dz sin, local z = dx sin + dz cos). */
export type BoxCollider = ColliderBase & {shape: "box"; cos: number; sin: number; hx0: number; hx1: number; hz0: number; hz1: number};
/** A thick line (a fence's rails, a picket run): every point within `r` of the segment a–b. */
export type SegmentCollider = ColliderBase & {shape: "segment"; ax: number; az: number; bx: number; bz: number; r: number};
export type Collider = CircleCollider | BoxCollider | SegmentCollider;

/** A picket fence's gaps (m): anything narrower slips between the pickets (a mouse, a beetle, a frog). */
export const PICKET_GAP = 0.06;
/**
 * p3 (solid): how narrow a body goes into a bush, a bramble patch or a flower bed (m across): a mouse, a lizard, a beetle,
 * a small bird; a cat, a dog, a fox, a hen or a horse goes round (the owner: "I just saw a horse go through a bush").
 */
export const BUSH_GAP = 0.16;

/** The shrub's drawn core blobs (`vegetation.ts` shrubCore), its own frame. */
const SHRUB_CORE = shrubCore();
/** A rail fence's lowest rail's underside over the ground (m): anything lower walks under the rails. */
export const RAIL_CLEAR = 0.4;

/**
 * The collider is the host's own: its trunk, or its rock (a rock drawn as fitted circles is `rock:<host>:<part>`, lane
 * CONTACT; what is attached to a rock is on every part of it).
 */
export function ofHost(c: Collider, host: string | null | undefined): boolean {
    if (!host) return false;
    if (c.id === `trunk:${host}` || c.id === `rock:${host}`) return true;
    return c.kind === "rock" && c.id.length > host.length + 6 && c.id.startsWith(`rock:${host}:`);
}

/**
 * The signed distance from a point to a collider's footprint (m, negative inside). A drawn trunk (`cone`) is met over a
 * body's height span (`span`: its feet to its top); with none, at its foot.
 */
export function colliderDistance(c: Collider, x: number, z: number, span?: BodySpan): number {
    switch (c.shape) {
        case "circle":
            if (c.cone && span) return coneDistance(c.cx, c.cz, c.r, c.cone, x, z, Math.max(span.lo, c.y0), Math.min(span.hi, c.y1));
            if (c.ball && span) return Math.hypot(x - c.cx, z - c.cz) - ballRadius(c.r, c.ball, span.lo, span.hi);
            if (c.cone?.flare) return Math.min(Math.hypot(x - c.cx, z - c.cz) - c.r, flareDistance(c.cone.flare, x, z));
            return Math.hypot(x - c.cx, z - c.cz) - c.r;
        case "box": {
            const dx = x - c.cx;
            const dz = z - c.cz;
            const lx = dx * c.cos - dz * c.sin;
            const lz = dx * c.sin + dz * c.cos;
            const qx = Math.max(c.hx0 - lx, lx - c.hx1);
            const qz = Math.max(c.hz0 - lz, lz - c.hz1);
            return Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0);
        }
        case "segment":
            return segmentDistance(x, z, c.ax, c.az, c.bx, c.bz) - c.r;
    }
}

/** A body's height span (m): its feet to its top, where it meets a drawn trunk (`colliderDistance`). */
export type BodySpan = {lo: number; hi: number};

/** A collider as it stands at height `y`: a drawn trunk's slice there (its axis and radius at that height), else itself. */
export function colliderAt(c: Collider, y: number): Collider {
    if (c.shape === "circle" && c.ball) {
        const r = Math.max(ballRadius(c.r, c.ball, y, y), CONE_MIN_R);
        return {...c, r, reach: r};
    }
    if (c.shape !== "circle" || !c.cone) return c;
    const h = Math.max(y - c.cone.y, 0);
    const r = Math.max(c.r + c.cone.taper * h, CONE_MIN_R);
    return {shape: "circle", kind: c.kind, id: c.id, y0: c.y0, y1: c.y1, cx: c.cx + c.cone.lx * h, cz: c.cz + c.cone.lz * h, reach: r, gap: c.gap, r, ...(c.soft ? {soft: true} : {})};
}

export function segmentDistance(x: number, z: number, ax: number, az: number, bx: number, bz: number): number {
    const vx = bx - ax;
    const vz = bz - az;
    const length = vx * vx + vz * vz;
    const t = length > 0 ? Math.min(Math.max(((x - ax) * vx + (z - az) * vz) / length, 0), 1) : 0;
    return Math.hypot(x - (ax + vx * t), z - (az + vz * t));
}

/** Does a body's height span (base to base + height) reach into the collider's (with 2 cm to spare at its top)? */
export function spansCollider(c: Collider, base: number, height: number): boolean {
    if (!Number.isFinite(base)) return true;
    return base + height > c.y0 && base < c.y1 - 0.02;
}

/** Which colliders a body is subject to: a picket gap lets a narrow one through; the rails pass over a low one. */
export function bodyMeets(c: Collider, radius: number): boolean {
    return !(c.gap > 0 && radius * 2 < c.gap);
}

/** A gap in a fence to walk through (a garden's gate, a paddock's): its middle, its way across (unit) and its width (m). */
export type Gate = {id: string; x: number; z: number; nx: number; nz: number; width: number};

const CELL = 4;
const key = (i: number, j: number) => (i + 32768) * 65536 + (j + 32768);

/** The colliders, indexed by 4 m cell (each listed in every cell its reach covers). */
export class ColliderSet {
    readonly list: readonly Collider[];
    readonly version: string;
    /** The fences' gates (the walk grid steps through them: its cells are coarser than a gate). */
    readonly gates: readonly Gate[];
    private readonly cells = new Map<number, Collider[]>();
    // (PERF audit 12-04: `near` kept each collider once with `out.includes`, a pass over what it had for every one it
    // met: in a town's crowded cells most of a clear run's sweep (a clinger's crawl search: 0.6 s frames). Now a stamp a
    // collider, the same list in the same order.)
    private readonly index = new Map<Collider, number>();
    private readonly seen: Uint32Array;
    private stamp = 0;

    constructor(list: Collider[], version: string, gates: Gate[] = []) {
        this.list = list;
        this.version = version;
        this.gates = gates;
        list.forEach((c, i) => {
            if (!this.index.has(c)) this.index.set(c, i);
        });
        this.seen = new Uint32Array(list.length);
        for (const c of list) {
            for (let i = Math.floor((c.cx - c.reach) / CELL); i <= Math.floor((c.cx + c.reach) / CELL); i++) {
                for (let j = Math.floor((c.cz - c.reach) / CELL); j <= Math.floor((c.cz + c.reach) / CELL); j++) {
                    const k = key(i, j);
                    const at = this.cells.get(k);
                    if (at) at.push(c);
                    else this.cells.set(k, [c]);
                }
            }
        }
    }

    /** Every collider whose reach comes within `r` of a point (each once, in index order). */
    near(x: number, z: number, r: number, out: Collider[] = []): Collider[] {
        out.length = 0;
        const i0 = Math.floor((x - r) / CELL);
        const i1 = Math.floor((x + r) / CELL);
        const j0 = Math.floor((z - r) / CELL);
        const j1 = Math.floor((z + r) / CELL);
        if (i0 === i1 && j0 === j1) {
            const at = this.cells.get(key(i0, j0));
            if (at) for (const c of at) out.push(c);
            return out;
        }
        if (++this.stamp === 0xffffffff) {
            this.seen.fill(0);
            this.stamp = 1;
        }
        const stamp = this.stamp;
        const seen = this.seen;
        for (let i = i0; i <= i1; i++) {
            for (let j = j0; j <= j1; j++) {
                const at = this.cells.get(key(i, j));
                if (!at) continue;
                for (const c of at) {
                    const k = this.index.get(c)!;
                    if (seen[k] === stamp) continue;
                    seen[k] = stamp;
                    out.push(c);
                }
            }
        }
        return out;
    }

    private readonly scratch: Collider[] = [];
    /** `clearance`'s last cells (`near` is the cells' alone: a sweep's next step mostly asks the same ones). */
    private readonly around: Collider[] = [];
    private aroundAt = [NaN, NaN, NaN, NaN];

    /** `near` for `clearance`: the last list again while the point's cells are the same. */
    private nearCells(x: number, z: number, r: number): Collider[] {
        const i0 = Math.floor((x - r) / CELL);
        const i1 = Math.floor((x + r) / CELL);
        const j0 = Math.floor((z - r) / CELL);
        const j1 = Math.floor((z + r) / CELL);
        const at = this.aroundAt;
        if (at[0] === i0 && at[1] === i1 && at[2] === j0 && at[3] === j1) return this.around;
        at[0] = i0;
        at[1] = i1;
        at[2] = j0;
        at[3] = j1;
        return this.near(x, z, r, this.around);
    }

    /**
     * How far a point is from the nearest collider a body of this radius meets (m, negative inside one), up to `cap`.
     * With a base and height, only colliders its height span reaches into count.
     */
    clearance(x: number, z: number, radius = 0, cap = 4, base = -Infinity, height = Infinity, span = spanOf(base, height)): number {
        let best = cap;
        for (const c of this.nearCells(x, z, cap)) {
            if (!bodyMeets(c, radius) || !spansCollider(c, base, height)) continue;
            const d = colliderDistance(c, x, z, span);
            if (d < best) best = d;
        }
        return best;
    }

    /** The collider a body (a disc of `radius`, optionally `height` tall from `base`) overlaps most, and by how much (m), or null. */
    deepest(x: number, z: number, radius: number, base = -Infinity, height = Infinity, kinds?: ReadonlySet<ColliderKind>, span = spanOf(base, height)): {collider: Collider; depth: number} | null {
        let best: {collider: Collider; depth: number} | null = null;
        for (const c of this.near(x, z, radius + 0.01, this.scratch)) {
            if ((kinds && !kinds.has(c.kind)) || !bodyMeets(c, radius) || !spansCollider(c, base, height)) continue;
            const depth = radius - colliderDistance(c, x, z, span);
            if (depth > 0 && (!best || depth > best.depth)) best = {collider: c, depth};
        }
        return best;
    }

    /** A body of this radius at (x, z) overlaps something solid (on the ground, or within its height span). */
    blocked(x: number, z: number, radius: number, base = -Infinity, height = Infinity, span = spanOf(base, height)): boolean {
        for (const c of this.near(x, z, radius + 0.01, this.scratch)) {
            if (!bodyMeets(c, radius) || !spansCollider(c, base, height)) continue;
            if (colliderDistance(c, x, z, span) < radius) return true;
        }
        return false;
    }

    /**
     * How far along a → b (0–1) a body of this radius goes before it touches a collider (1: all the way). Marched by the
     * distance to the nearest collider (a disc never steps past what it could touch), so a thin fence is never skipped;
     * `slack` lets it graze (m). A start already inside one: 0. (`span`: the body's height span, for a drawn trunk.)
     */
    sweep(ax: number, az: number, bx: number, bz: number, radius: number, slack = 0.01, span?: BodySpan): number {
        const length = Math.hypot(bx - ax, bz - az);
        const need = radius - slack;
        let s = 0;
        for (let guard = 0; guard < 4000; guard++) {
            const t = length > 0 ? s / length : 1;
            const x = ax + (bx - ax) * t;
            const z = az + (bz - az) * t;
            const free = this.clearance(x, z, radius, radius + 2, -Infinity, Infinity, span) - need;
            if (free < 0) return Math.max(t, 0);
            if (s >= length) return 1;
            s = Math.min(s + Math.max(free, 0.02), length);
        }
        return 1;
    }

    /** How far a point is from the nearest solid thing of any kind, whatever its gaps and height (m), up to `cap`: the paths'. */
    distance(x: number, z: number, cap = 4, skip?: (c: Collider) => boolean): number {
        let best = cap;
        for (const c of this.near(x, z, cap, this.scratch)) {
            if (skip && skip(c)) continue;
            const d = colliderDistance(c, x, z);
            if (d < best) best = d;
        }
        return best;
    }

    /** `sweep` against every solid thing, whatever its gaps and height (the paths': a walker never threads a picket fence). */
    sweepAll(ax: number, az: number, bx: number, bz: number, radius: number, slack = 0.01, skip?: (c: Collider) => boolean): number {
        const length = Math.hypot(bx - ax, bz - az);
        const need = radius - slack;
        let s = 0;
        for (let guard = 0; guard < 4000; guard++) {
            const t = length > 0 ? s / length : 1;
            const free = this.distance(ax + (bx - ax) * t, az + (bz - az) * t, radius + 2, skip) - need;
            if (free < 0) return Math.max(t, 0);
            if (s >= length) return 1;
            s = Math.min(s + Math.max(free, 0.02), length);
        }
        return 1;
    }

    /** A straight run from a to b for a body of this radius touches nothing solid. */
    segmentClear(ax: number, az: number, bx: number, bz: number, radius: number, slack = 0.01): boolean {
        return this.sweep(ax, az, bx, bz, radius, slack) >= 1;
    }
}

/** A body's height span from its base and height (none where the base is not known: a trunk is met at its foot). */
function spanOf(base: number, height: number): BodySpan | undefined {
    return Number.isFinite(base) ? {lo: base, hi: base + (Number.isFinite(height) ? height : 0)} : undefined;
}

// MARK: Building the set

/** The trunk of a decor or forest-fill tree as drawn: its radius (world m), its foot and how high it shows. */
function trunkCollider(item: DecorItem, host: string): CircleCollider | null {
    const asset = assetTrunk(item);
    let radius: number;
    let height: number;
    if (asset) {
        // (assetTrunk is in the decor item's own units: the item's scale makes it the world's.)
        radius = asset.radius * item.scale;
        height = asset.height * item.scale;
    } else if (item.kind === "canopy") {
        const tree = canopyTree(item.variant);
        radius = tree.base * item.scale;
        height = tree.height * item.scale;
    } else {
        const trunk = trunkOf(item.kind, item.variant);
        if (!trunk) return null;
        radius = trunk.radius * item.scale;
        height = trunk.height * item.scale;
    }
    const y0 = item.y - DECOR_SINK - 0.2;
    const y1 = y0 + Math.max(height, 0.5);
    // Lane SURFACES (coordinator 70, 2026-12-03, "the tapered trunk collider"): an asset tree's trunk as drawn, its axis
    // from its foot, its lean and its taper (`drawnTrunks`), not a cylinder at the asset's base radius round its item:
    // a body walked into one stopped 2.6 cm from the bark (median), 25 cm at p95, short of it or in it.
    // (World v3 only: v2 stays byte for byte, `ark-world-v2-identical`.)
    const drawn = arkWorld() === "v3" ? drawnTrunks().get(host) : undefined;
    if (drawn && drawn.r0 > CONE_MIN_R) {
        // Lane SURFACES (the owner 12-05 via coordinator 70, a steered tiger "INTO a big rainforest tree's flared
        // buttress base"): where its drawn foot flares past the cone (the emergents, the kapoks, the mangroves' prop
        // roots), that foot as drawn too (`trunk-flare.ts`), for the walk grid's paths, practice and the server alike.
        const flare = drawnFlare(item);
        const cone: TrunkCone = {y: drawn.y, lx: drawn.lx, lz: drawn.lz, taper: drawn.taper, ...(flare ? {flare} : {})};
        let reach = drawn.r0 + (Math.hypot(drawn.lx, drawn.lz) + Math.max(drawn.taper, 0)) * Math.max(y1 - drawn.y, 0);
        let foot = y0;
        if (flare) {
            reach = Math.max(reach, Math.hypot(flare.x - drawn.x, flare.z - drawn.z) + flareReach(flare));
            // (Down to the lowest ground under the foot's outline: on a slope its downhill side stands over the ground,
            // and a body walked in under it.)
            for (const p of flareOutline(flare)) foot = Math.min(foot, sampleGround(p.x, p.z).height - 0.2);
        }
        return {shape: "circle", kind: "trunk", id: `trunk:${host}`, cx: drawn.x, cz: drawn.z, r: drawn.r0, reach, y0: foot, y1, gap: 0, cone};
    }
    return {shape: "circle", kind: "trunk", id: `trunk:${host}`, cx: item.x, cz: item.z, r: radius, reach: radius, y0, y1, gap: 0};
}

/** A placed asset tree's foot as drawn, where it flares past its trunk (`trunk-flare.ts`); null for any other. */
function drawnFlare(item: DecorItem): TrunkFlare | null {
    // (World v3 only: v2 stays as it was, `ark-world-v2-identical`.)
    if (arkWorld() !== "v3") return null;
    const placed = assetTreePlacement(item);
    if (!placed || !hasFlare(placed.id)) return null;
    return {asset: placed.id, x: placed.x, y: placed.y, z: placed.z, rot: placed.rotation, k: placed.scale};
}

const TREE_KINDS = new Set<DecorItem["kind"]>(["broadleaf", "rainforest", "conifer", "acacia", "palm", "orchard", "canopy", "cactus"]);

function box(kind: ColliderKind, id: string, cx: number, cz: number, rotation: number, hx0: number, hx1: number, hz0: number, hz1: number, y0: number, y1: number): BoxCollider {
    return {shape: "box", kind, id, cx, cz, cos: Math.cos(rotation), sin: Math.sin(rotation), hx0, hx1, hz0, hz1, y0, y1, reach: Math.hypot(Math.max(-hx0, hx1), Math.max(-hz0, hz1)), gap: 0};
}

function segment(kind: ColliderKind, id: string, a: {x: number; z: number}, b: {x: number; z: number}, r: number, y0: number, y1: number, gap = 0): SegmentCollider {
    const cx = (a.x + b.x) / 2;
    const cz = (a.z + b.z) / 2;
    return {shape: "segment", kind, id, ax: a.x, az: a.z, bx: b.x, bz: b.z, r, cx, cz, reach: Math.hypot(b.x - a.x, b.z - a.z) / 2 + r, y0, y1, gap};
}

function post(id: string, x: number, z: number, r: number, top: number): CircleCollider {
    const g = sampleGround(x, z).height;
    return {shape: "circle", kind: "post", id, cx: x, cz: z, r, reach: r, y0: g - 0.2, y1: g + top, gap: 0};
}

/** A rail fence between two posts (world): the rails (from `RAIL_CLEAR` up) and a post at each end (to the ground). */
function railFence(out: Collider[], id: string, a: {x: number; z: number}, b: {x: number; z: number}, top: number, posts: [boolean, boolean]) {
    const ga = sampleGround(a.x, a.z).height;
    const gb = sampleGround(b.x, b.z).height;
    const low = Math.min(ga, gb);
    out.push(segment("fence", `${id}:rails`, a, b, 0.05, low + RAIL_CLEAR, Math.max(ga, gb) + top));
    if (posts[0]) out.push(post(`${id}:post0`, a.x, a.z, 0.07, top));
    if (posts[1]) out.push(post(`${id}:post1`, b.x, b.z, 0.07, top));
}

/** The plots' buildings, fences and solid props. */
function plotColliders(out: Collider[], plots: HomePlot[]) {
    for (const plot of plots) {
        const frame = plotFrame(plot);
        const turn = plot.rotation;
        if (plot.kind === "house") {
            const k = cottageStyle(plot).scale;
            const hw = (COTTAGE.width / 2) * k;
            const hd = (COTTAGE.depth / 2) * k;
            out.push(box("building", `house:${plot.id}`, plot.x, plot.z, turn, -hw, hw, -hd, hd, frame.floor - 0.6, frame.floor + (COTTAGE.wall + COTTAGE.ridge) * k));
            // The picket fence (the gate's gap between its two front runs).
            picketRuns().forEach(([ax, az, bx, bz], n) => {
                const a = frame.toWorld(ax, az);
                const b = frame.toWorld(bx, bz);
                const g = Math.min(sampleGround(a.x, a.z).height, sampleGround(b.x, b.z).height);
                out.push(segment("fence", `picket:${plot.id}:${n}`, a, b, 0.05, g - 0.2, g + PICKET_POST_TOP + 0.1, PICKET_GAP));
            });
        } else {
            if (plot.barn !== false) {
                const [sx, sy, sz] = barnStyle(plot).size;
                // (vegetation.ts barnGeometry: about 6.4 by 4.4 m, its roof's ridge about 5.6 m up.)
                out.push(box("building", `barn:${plot.id}`, plot.x, plot.z, turn, -3.2 * sx, 3.2 * sx, -2.2 * sz, 2.2 * sz, frame.floor - 0.6, frame.floor + 5.6 * sy));
            }
            paddockFence(plot).forEach((part, n) => {
                const a = frame.toWorld(part.a.x, part.a.z);
                const b = frame.toWorld(part.b.x, part.b.z);
                if (part.rails) railFence(out, `paddock:${plot.id}:${n}`, a, b, PADDOCK_POST_TOP, [part.post, false]);
                else if (part.post) out.push(post(`paddock:${plot.id}:${n}:post0`, a.x, a.z, 0.07, PADDOCK_POST_TOP));
            });
        }
        // What the props lay on the plot that is solid (vegetable beds are walked over).
        plotKeepOuts(plot).forEach((keep, n) => {
            if (keep.what === "beds") return;
            const cx = (keep.x0 + keep.x1) / 2;
            const cz = (keep.z0 + keep.z1) / 2;
            const at = frame.toWorld(cx, cz);
            const g = sampleGround(at.x, at.z).height;
            const tall = keep.what === "hay_shelter" ? 2.7 : keep.what === "coop" ? 1.5 : keep.what === "trough" ? 0.6 : keep.what === "water_butt" ? 1.1 : keep.what === "hay" ? 0.5 : 1;
            out.push(box("building", `${keep.what}:${plot.id}:${n}`, at.x, at.z, turn, keep.x0 - cx, keep.x1 - cx, keep.z0 - cz, keep.z1 - cz, g - 0.3, g + tall));
        });
    }
}

/**
 * Two collider sets as one (Part C, one world: the wild island's and another island's, each in the world frame and apart
 * across the strait): every query near a point answers from what is near it on either island. The same object for the
 * same two sets (a scene's frame asks it each time).
 */
const unions = new WeakMap<ColliderSet, WeakMap<ColliderSet, ColliderSet>>();
export function unionColliders(a: ColliderSet, b: ColliderSet): ColliderSet {
    let byOther = unions.get(a);
    if (!byOther) unions.set(a, (byOther = new WeakMap()));
    let both = byOther.get(b);
    if (!both) byOther.set(b, (both = new ColliderSet([...a.list, ...b.list], `${a.version}+${b.version}`, [...a.gates, ...b.gates])));
    return both;
}

/** The plots' gates: each house's garden gate (`GARDEN`), each paddock's (`paddockSegments`' gate). */
export function buildGates(plots: HomePlot[] | null): Gate[] {
    const out: Gate[] = [];
    for (const plot of plots ?? defaultHomePlots()) {
        const frame = plotFrame(plot);
        const across = (lx: number, lz: number, ux: number, uz: number) => {
            const a = frame.toWorld(lx, lz);
            const b = frame.toWorld(lx + ux, lz + uz);
            const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
            return {x: a.x, z: a.z, nx: (b.x - a.x) / l, nz: (b.z - a.z) / l};
        };
        if (plot.kind === "house") {
            const g = across((GARDEN.gateFrom + GARDEN.gateTo) / 2, GARDEN.gateZ, 0, 1);
            out.push({id: `gate:${plot.id}`, ...g, width: GARDEN.gateTo - GARDEN.gateFrom});
        } else {
            for (const segment of paddockSegments(paddockRect(plot))) {
                if (!segment.gate) continue;
                const mx = (segment.a.x + segment.b.x) / 2;
                const mz = (segment.a.z + segment.b.z) / 2;
                const dx = segment.b.x - segment.a.x;
                const dz = segment.b.z - segment.a.z;
                const g = across(mx, mz, -dz, dx);
                out.push({id: `gate:${plot.id}`, ...g, width: Math.hypot(dx, dz)});
            }
        }
    }
    return out;
}

/**
 * The wild island's asset trees' trunks as drawn, by host (lane SURFACES, PC-FEEL's case 2026-12-03: a woodpecker perched
 * on a limb place 0.57 m from its trunk's axis, above the trunk collider's top and inside the drawn near-detail trunk):
 * each tree's axis, its lean and its taper fitted from its asset's own bark (`tree-climb.ts` placedTrunk), placed as the
 * renderer places it (`assetTreePlacement`): the places on it, and its collider (`trunkCollider`: its `cone`).
 * Hosts named as `buildColliders` names them; a tree drawn in its own shape (no asset) has none.
 */
export function drawnTrunks(): Map<string, Trunk> {
    if (trunksKept) return trunksKept;
    const out = new Map<string, Trunk>();
    const decor = worldDecor();
    const fill = forestFill();
    const jungle = jungleTrees();
    const hosts = [hostNames("decor", decor), hostNames("fill", fill), hostNames("jungle", jungle)];
    [decor, fill as DecorItem[], jungle as DecorItem[]].forEach((items, k) => {
        items.forEach((item, i) => {
            if (!TREE_KINDS.has(item.kind)) return;
            const placed = assetTreePlacement(item);
            if (!placed) return;
            const trunk = placedTrunk(placed.id, {root: {x: placed.x, y: placed.y, z: placed.z}, rotation: placed.rotation, scale: placed.scale});
            if (trunk) out.set(hosts[k][i], trunk);
        });
    });
    trunksKept = out;
    return out;
}
let trunksKept: Map<string, Trunk> | null = null;
onArkWorld(() => {
    trunksKept = null;
});

/**
 * A tree host's drawn trunk for this sampler, in its frame: the town's own (`treeTrunk`), else on the wild island its
 * asset tree's (`drawnTrunks`); null: none known (its places are kept as they are).
 */
export function drawnTrunkOf(sampler: {treeTrunk?(host: string): Trunk | null}, wild: boolean): (host: string) => Trunk | null {
    const own = sampler.treeTrunk ? (host: string) => sampler.treeTrunk!(host) : null;
    const trunks = wild ? drawnTrunks() : null;
    return (host) => own?.(host) ?? trunks?.get(host) ?? null;
}

/**
 * Each drawn rock's id (`map/rocks.ts` drawnRocks, in its order): a decor rock named by its host, `rock:decor<i>`, as its
 * faces and tops are; any other drawn rock by its place in the list, `rock:<n>`. Its colliders are `<id>:<k>`, and the
 * walkers' drawn rock is the same id (`collide/rock-surfaces.ts`).
 */
export function drawnRockIds(): string[] {
    const decor = worldDecor();
    const decorHosts = hostNames("decor", decor);
    const rockHosts = new Map<string, string>();
    decor.forEach((item, i) => {
        if (item.kind === "rock") rockHosts.set(`${item.x.toFixed(2)},${item.z.toFixed(2)}`, decorHosts[i]);
    });
    return drawnRocks().map((rock, n) => {
        const host = rockHosts.get(`${rock.x.toFixed(2)},${rock.z.toFixed(2)}`);
        return host ? `rock:${host}` : `rock:${n}`;
    });
}

/** Every collider in the world for these plots (the hamlet's: `map/hamlet.ts` hamletPlotsFor; today's by default). */
export function buildColliders(plots: HomePlot[] | null): Collider[] {
    const steps = colliderSteps(plots);
    for (;;) {
        const step = steps.next();
        if (step.done) return step.value;
    }
}

/**
 * The same colliders, built with pauses (ARK-SMOOTH: one task of seconds at a phone's speed while the Ark loaded, the
 * trunks', rocks' and ground's samples): the sampler's own build takes it a piece at a time (`world-sampler.ts`,
 * `colliderSetSteps`). The same list.
 */
export function* colliderSteps(plots: HomePlot[] | null): Generator<void, Collider[]> {
    const out: Collider[] = [];
    // (Named by the scenery's own hosts, `decor<i>` and `fill<i>` (sampler.ts): a perch on a tree names its tree.)
    const decor = worldDecor();
    yield;
    // (WORLD-LAYOUT streaming (b): v3's hosts by chunk, `host-ids.ts`.)
    const decorHosts = hostNames("decor", decor);
    const fill = forestFill();
    yield;
    const fillHosts = hostNames("fill", fill);
    const jungle = jungleTrees();
    yield;
    const jungleHosts = hostNames("jungle", jungle);
    const items: Array<{item: DecorItem; host: string}> = [...decor.map((item, i) => ({item, host: decorHosts[i]})), ...fill.map((item, i) => ({item: item as DecorItem, host: fillHosts[i]})), ...jungle.map((item, j) => ({item: item as DecorItem, host: jungleHosts[j]}))];
    for (let n = 0; n < items.length; n++) {
        const {item, host} = items[n];
        if (n % 16 === 0) yield;
        if (TREE_KINDS.has(item.kind)) {
            const trunk = trunkCollider(item, host);
            if (trunk) out.push(trunk);
        } else if (item.kind === "fence") {
            // vegetation.ts fence(): rails 2.45 m along the item's own x (turned by its rotation about y), posts at ±1.2 m.
            const ux = Math.cos(item.rotation);
            const uz = -Math.sin(item.rotation);
            const a = {x: item.x - ux * 1.225, z: item.z - uz * 1.225};
            const b = {x: item.x + ux * 1.225, z: item.z + uz * 1.225};
            railFence(out, `field-fence:${n}`, a, b, 1, [false, false]);
            out.push(post(`field-fence:${n}:post0`, item.x - ux * 1.2, item.z - uz * 1.2, 0.07, 1));
            out.push(post(`field-fence:${n}:post1`, item.x + ux * 1.2, item.z + uz * 1.2, 0.07, 1));
        } else if (item.kind === "hay") {
            // vegetation.ts hay(): a bale 1.15 m long on its side (along its own x), 1.24 m across.
            const s = item.scale;
            out.push(box("hay", `hay:${n}`, item.x, item.z, item.rotation, -0.575 * s, 0.575 * s, -0.62 * s, 0.62 * s, item.y - 0.1, item.y + 1.24 * s));
        } else if (item.kind === "lamp") {
            out.push(post(`lamp:${n}`, item.x, item.z, 0.1, 2.6));
        } else if (item.kind === "shrub") {
            // (p3 (solid): solid to a body wider than its stems' gaps, BUSH_GAP; it was soft, and a body pushed off its
            // neighbours stood in it.) Lane SURFACES (the owner 12-04, "shrubs: the woody solid part as solid, leaves soft"):
            // each leafy blob's dense core as drawn (`vegetation.ts` shrubCore, turned, scaled and placed as its instance is), a
            // ball (`SolidBall`: as wide as the drawn ball where a body meets it); the leaf cards round it are soft. It was one 0.5 m circle 1.2 m
            // high at its scale, wider than the drawn core on one side and short of it on another.
            const s = item.scale;
            if (arkWorld() !== "v3") {
                const r = 0.5 * s;
                out.push({shape: "circle", kind: "shrub", id: `shrub:${n}`, cx: item.x, cz: item.z, r, reach: r, y0: item.y - 0.2, y1: item.y + 1.2 * s, gap: BUSH_GAP});
                continue;
            }
            const c = Math.cos(item.rotation);
            const sn = Math.sin(item.rotation);
            const base = item.y - DECOR_SINK;
            SHRUB_CORE.forEach((b, k) => {
                const r = b.r * s;
                const y = base + b.y * s;
                const rv = b.r * b.squash * s;
                out.push({shape: "circle", kind: "shrub", id: `shrub:${n}:${k}`, cx: item.x + (b.x * c + b.z * sn) * s, cz: item.z + (b.z * c - b.x * sn) * s, r, reach: r, y0: y - rv, y1: y + rv, gap: BUSH_GAP, ball: {y, rv}});
            });
        }
    }
    // (Islands mode, `no-hamlet.ts`: no garden pond.)
    if (!noHamlet()) {
        const g = sampleGround(GARDEN_POND.x, GARDEN_POND.z).height;
        const r = GARDEN_POND.radius + POND_STONES;
        out.push({shape: "circle", kind: "pond", id: "pond:garden", cx: GARDEN_POND.x, cz: GARDEN_POND.z, r, reach: r, y0: g - 1, y1: g + 0.4, gap: 0});
    }
    const rockIds = drawnRockIds();
    const rocks = drawnRocks();
    for (let n = 0; n < rocks.length; n++) {
        const rock = rocks[n];
        if (n % 16 === 0) yield;
        const id = rockIds[n];
        // (Lane CONTACT: as drawn, its shape's own footprint where it stands out of its ground, `rock-parts.ts`; its box
        // was mostly air at the corners and between a cluster's boulders. A shape not known keeps the box.)
        const parts = rock.placed ? rockParts(rock.placed, id) : [];
        if (parts.length) {
            out.push(...parts);
            continue;
        }
        out.push({shape: "box", kind: "rock", id, cx: rock.x, cz: rock.z, cos: rock.cos, sin: rock.sin, hx0: rock.hx0, hx1: rock.hx1, hz0: rock.hz0, hz1: rock.hz1, y0: rock.y0, y1: rock.y1, reach: rock.reach, gap: 0});
    }
    // Lane SURFACES (the owner 12-05 via coordinator 70: background animals "must keep out of the flare" too): the
    // jungle's buttress fins as drawn (`canopy-kit.ts` buttressFins, placed as `jungle-render.ts` draws them), each a
    // thick line from the trunk to its tip as high as it runs up the trunk, for the walk grid's paths and the recipe
    // legs. Soft: a steered body meets the fins as the drawn surfaces they are (`rock-surfaces.ts` drawnButtressPlaces:
    // onto one, or stopped at it), as the server does. World v3 only.
    if (arkWorld() === "v3") {
        const fins = buttressFins(BUTTRESS_FINS);
        jungleFeet().forEach((f, j) => {
            if (!f.buttress) return;
            const c = Math.cos(f.yaw);
            const sn = Math.sin(f.yaw);
            fins.forEach((fin, k) => {
                // (The foot's turn about y, as three turns it: x' = x cos + z sin, z' = −x sin + z cos.)
                const dx = fin.dx * c + fin.dz * sn;
                const dz = -fin.dx * sn + fin.dz * c;
                const a = {x: f.x + dx * fin.from * f.r, z: f.z + dz * fin.from * f.r};
                const b = {x: f.x + dx * fin.out * f.r, z: f.z + dz * fin.out * f.r};
                out.push({...segment("rock", `buttress:${j}:${k}`, a, b, fin.w * f.r, f.y - 0.3 * f.r, f.y + fin.up * f.r), soft: true});
            });
        });
    }
    // v3: each log as three thick lines end to end, `log:<k>:<n>`, its drawn log `log:<k>` (`rock-surfaces.ts`
    // drawnLogPlaces), out to its drawn ends (the logs audit, 12-05: three circles at ±0.66 of its half length stopped about
    // 0.3 m short of them, `floorLogs`). v2 as it was.
    if (arkWorld() === "v3") {
        floorLogs().forEach((log, k) => {
            const r = Math.max(log.radius, 0.05);
            for (let n = 0; n < 3; n++) {
                const t0 = (n * 2) / 3 - 1;
                const t1 = ((n + 1) * 2) / 3 - 1;
                const a = {x: log.x + log.ux * log.half * t0, z: log.z + log.uz * log.half * t0};
                const b = {x: log.x + log.ux * log.half * t1, z: log.z + log.uz * log.half * t1};
                const ga = sampleGround(a.x, a.z).height;
                const gb = sampleGround(b.x, b.z).height;
                out.push(segment("log", `log:${k}:${n}`, a, b, r, Math.min(ga, gb) - 0.2, Math.max(ga, gb) + r * 1.6));
            }
        });
    } else {
        floorObstacles().forEach((log, n) => {
            const g = sampleGround(log.x, log.z).height;
            // (floorObstacles' radius is the log's own plus 0.1 m: the drawn log is about that less.)
            const r = Math.max(log.radius - 0.1, 0.05);
            out.push({shape: "circle", kind: "log", id: `log:${n}`, cx: log.x, cz: log.z, r, reach: r, y0: g - 0.2, y1: g + r * 1.6, gap: 0});
        });
    }
    // p4 (waterfall): the bigger wild island's falls (`islands/wild/falls.ts`): the cliff's mass is solid, slice by
    // slice. (Its plunge pool is real water since p5, `islands/wild/crater.ts` PLUNGE_POOL: the map keeps walkers out of it
    // and lets swimmers in, so it has no collider.)
    if (arkWildWorld()) {
        fallsBlocks().forEach((b, n) => {
            const hx = (b.x1 - b.x0) / 2;
            const hz = (b.z1 - b.z0) / 2;
            out.push({shape: "box", kind: "cliff", id: `cliff:falls:${n}`, cx: b.x0 + hx, cz: b.z0 + hz, cos: 1, sin: 0, hx0: -hx, hx1: hx, hz0: -hz, hz1: hz, y0: b.y0, y1: b.y1, reach: Math.hypot(hx, hz), gap: 0});
        });
        // WORLD-LAYOUT v3: the basalt dressing round the falls (none on v2).
        basaltBlocks().forEach((b, n) => {
            const hx = (b.x1 - b.x0) / 2;
            const hz = (b.z1 - b.z0) / 2;
            out.push({shape: "box", kind: "rock", id: `rock:basalt:${n}`, cx: b.x0 + hx, cz: b.z0 + hz, cos: 1, sin: 0, hx0: -hx, hx1: hx, hz0: -hz, hz1: hz, y0: b.y0, y1: b.y1, reach: Math.hypot(hx, hz), gap: 0});
        });
        // WORLD-ART's Tripo landforms (`art/landforms.ts`, v3 only): a standing piece as its footprint's circle (a little
        // inside its widest), a lying one (driftwood: laid along z, then turned by its yaw) as a thick line.
        yield* landformSteps();
        landformPieces().forEach((p, n) => {
            // (Bergy bits float in the sea: nothing walks into them.)
            if (p.float) return;
            const id = `landform:${p.asset}:${n}`;
            if (p.lie) {
                const ex = Math.sin(p.yaw) * p.radius;
                const ez = Math.cos(p.yaw) * p.radius;
                const r = p.height / 2;
                out.push({shape: "segment", kind: "log", id, ax: p.x - ex, az: p.z - ez, bx: p.x + ex, bz: p.z + ez, r, cx: p.x, cz: p.z, reach: p.radius + r, y0: p.y - r, y1: p.y + r, gap: 0});
            } else if (p.asset === "crater-ridge-a") {
                // (A ridge laid along the rim's crest, its length on its local x, turned by its yaw: three circles along it.)
                const ux = Math.cos(p.yaw);
                const uz = -Math.sin(p.yaw);
                const r = p.radius / 3;
                for (const t of [-0.6, 0, 0.6]) out.push({shape: "circle", kind: "rock", id: `${id}:${t}`, cx: p.x + ux * t * p.radius, cz: p.z + uz * t * p.radius, r, reach: r, y0: p.y, y1: p.y + p.height, gap: 0});
            } else {
                const r = p.radius * 0.85;
                out.push({shape: "circle", kind: "rock", id, cx: p.x, cz: p.z, r, reach: r, y0: p.y, y1: p.y + p.height, gap: 0});
            }
        });
        // Lane SURFACES 12-04 (the owner: "'termite mound' tall props: fix label and collider"): the savanna's old termite
        // mounds had none; each a circle to its drawn top, `mound:<k>` (the walkers': its drawn shape,
        // `rock-surfaces.ts` drawnMoundPlaces, which replaces it). World v3 only. (12-04, a wild zebra in a slumped mound:
        // the circle is the mound's drawn reach over a shin's height, `mound-reach.ts`, not its site's smaller foot, so
        // the wild walkers' paths go round it as drawn.)
        if (arkWorld() === "v3") {
            const mounds = savannaMounds();
            for (let k = 0; k < mounds.length; k++) {
                const m = mounds[k];
                yield;
                const r = drawnMoundReach(m);
                out.push({shape: "circle", kind: "rock", id: `mound:${k}`, cx: m.x, cz: m.z, r, reach: r, y0: m.y - 0.2, y1: m.y + moundTop(m), gap: 0});
            }
        }
        // The blocks fallen onto the sandstone columns' talus (`art/sandstone.ts`): each a circle inside its footprint.
        for (const {id, block: b} of columnTalus()) {
            const r = 0.42 * Math.min(b.sx, b.sz);
            out.push({shape: "circle", kind: "rock", id, cx: b.x, cz: b.z, r, reach: r, y0: b.y, y1: b.y + b.sy, gap: 0});
        }
    }
    yield;
    plotColliders(out, plots ?? defaultHomePlots());
    return out;
}

let shared: {key: string; set: ColliderSet} | null = null;
// Islands mode flips (`no-hamlet.ts`): the default plots' key is the same, the world is not.
onHamletSwitch(() => {
    shared = null;
});
// And the world (`world.ts`: the bigger wild island's scenery, P3).
onArkWorld(() => {
    shared = null;
});

/** The plots' key (the same `world-sampler.ts` keys its walk grid's rebuild by). */
export function plotsKey(plots: HomePlot[] | null): string {
    return plots ? plots.map((p) => `${p.id}@${p.x.toFixed(2)},${p.z.toFixed(2)},${p.rotation.toFixed(3)},${p.kind},${p.barn === false ? 0 : 1}`).join(";") : "default";
}

/** The collider set for these plots, built once (and again when the plots change). */
export function colliderSetFor(plots: HomePlot[] | null): ColliderSet {
    const k = plotsKey(plots);
    if (shared && shared.key === k) return shared.set;
    return keepColliders(plots, k, buildColliders(plots));
}

/** `colliderSetFor` with pauses (ARK-SMOOTH): the set it keeps is the one `colliderSetFor` then answers. */
export function* colliderSetSteps(plots: HomePlot[] | null): Generator<void, ColliderSet> {
    const k = plotsKey(plots);
    if (shared && shared.key === k) return shared.set;
    const list = yield* colliderSteps(plots);
    // (Asked for all at once meanwhile: that one.)
    if (shared && (shared as {key: string}).key === k) return (shared as {set: ColliderSet}).set;
    yield;
    return keepColliders(plots, k, list);
}

function keepColliders(plots: HomePlot[] | null, k: string, list: Collider[]): ColliderSet {
    const counts = new Map<string, number>();
    for (const c of list) counts.set(c.kind, (counts.get(c.kind) ?? 0) + 1);
    const version = `collide:${Array.from(counts.entries()).map(([kind, n]) => `${kind}${n}`).join(".")}:${k.length}`;
    shared = {key: k, set: new ColliderSet(list, version, buildGates(plots))};
    return shared.set;
}

/** Drop the shared set (the scenery changed under it: tests). */
export function resetColliders() {
    shared = null;
}

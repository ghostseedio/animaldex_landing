/**
 * Lane ARBOREAL: the scene's side of the canopy range trip (`positions/canopy-range.ts`, the rule the engine shares),
 * behind the server's `voyage_config.canopy_range` (the snapshot's `canopy_range`; `?canopyRange=1` in development).
 * While it is on, a tree-living kind on the wild island (canopy-ways.json) is drawn where the shared rule has it: on its
 * roost asleep; awake, sitting at a tree's hold, then tree to tree to the next one (swinging arm over arm, leaping,
 * clinging and leaping trunk to trunk, running and bounding, gliding down and climbing back up, or climbing slowly), or,
 * a semi-terrestrial kind's share of the time, down its trunk and out on the ground (a ring-tailed lemur, tail up).
 * The hops are drawn with `canopy-travel.ts`'s poses (the same pendulum, arcs and holds as the round trips), the hold
 * points with the scene's own surface normals. Off (the default), nothing here runs and today's look is unchanged.
 */

import {CANOPY_RANGE_VERSION, canopyRange, canopyRangeAt, hopsEnd, rangeSeed, type CanopyMode, type CanopyRange, type CanopyWorld, type RangeAt, type RangeBlock, type RangeMemo} from "@/ark-scene/positions/canopy-range";
import {atHold, canopyKindOf, canopyPoseAt, FROM_HOLD, leadOf, type Anchor, type CanopyKind, type CanopyRoute, type Hop} from "@/ark-scene/canopy-travel";
import {allAttachPoints, type AttachPoint} from "@/ark-scene/sampler";
import {jungleHolds, jungleTrees} from "@/ark-scene/islands/wild/jungle";
import {arkWorld} from "@/ark-scene/world";
import type {SurfaceFrame} from "@/ark-scene/grounding/stand";
import type {LocoCanopy} from "@/ark-scene/locomotion/brachiate";

type Vec = {x: number; y: number; z: number};
type Ways = {modes: Record<string, CanopyMode & {radius: number}>; species: Record<string, [string, number, number]>};
type Graph = {worlds: Record<string, CanopyWorld & {ids: string[]}>};

let data: {world: CanopyWorld & {ids: string[]}; ways: Ways; key: string} | null = null;
let loading: Promise<void> | null = null;

/** The canopy graph's world for the world in use: v3 (the grown wild island, its jungle and lianas), else v2. */
function graphKey(): "v2" | "v3" {
    return arkWorld() === "v3" ? "v3" : "v2";
}

/**
 * The graph (the world's: v2 341 kB, v3 2.7 MB) and the ways, loaded once the switch is first seen on (never in the page
 * while it is off); again, and every range rebuilt, when the world changes (the v3 switch's moment).
 */
export function canopyRangeLoad(): void {
    const key = graphKey();
    if ((data && data.key === key) || loading) return;
    const graph = key === "v3" ? import("@/ark-scene/positions/canopy-graph-v3.json") : import("@/ark-scene/positions/canopy-graph.json");
    loading = Promise.all([graph, import("@/ark-scene/positions/canopy-ways.json")]).then(([graph, ways]) => {
        const g = ((graph as {default?: unknown}).default ?? graph) as Graph;
        data = {world: g.worlds[key], ways: ((ways as {default?: unknown}).default ?? ways) as Ways, key};
        owners.clear();
        loading = null;
    });
}

/** For the tests and the probe: the data given directly (node has no dynamic JSON import of the bundle's kind). */
export function canopyRangeData(graph: unknown, ways: unknown, key: "v2" | "v3" = "v2"): void {
    data = {world: (graph as Graph).worlds[key], ways: ways as Ways, key};
    owners.clear();
}

/** PC-FEEL item 6: the graph and the ways as loaded (live control builds the steered one's range from them), or null. */
export function canopyRangeSourceNow(): {world: CanopyWorld; ways: Ways} | null {
    return data && data.key === graphKey() ? {world: data.world, ways: data.ways} : null;
}

/** `?canopy=1` (or `?canopyRange=1`; development only: never in a production build), read once. */
let asked: boolean | null = null;

/** Whether the range is on: the server's switch (the snapshot's `canopy_range`), or `?canopy=1` in development. */
export function canopyRangeOn(snapshot: {canopy_range?: number | boolean | null} | null | undefined): boolean {
    if (process.env.NODE_ENV !== "production" && (globalThis as {__arkCanopyRangeOff?: boolean}).__arkCanopyRangeOff) return false;
    if (asked === null) {
        const q = typeof location !== "undefined" && process.env.NODE_ENV !== "production" ? new URLSearchParams(location.search) : null;
        asked = q !== null && (q.get("canopy") === "1" || q.get("canopyRange") === "1");
    }
    // (On only for this rule: `true`, or the version this client runs; another version is a rule it does not have.)
    const sent = snapshot?.canopy_range;
    if (!asked && !(sent === true || sent === CANOPY_RANGE_VERSION)) return false;
    if (!data || data.key !== graphKey()) canopyRangeLoad();
    return data !== null && data.key === graphKey();
}

/** A kind's way through its range (canopy-ways.json; else its genus's, canopy-travel.ts), or null (not a tree-dweller). */
export function canopyWayOf(slug: string, scientific?: string | null): {name: string; mode: CanopyMode & {radius: number}; share: number; tail: boolean} | null {
    if (!data) return null;
    const row = data.ways.species[slug];
    if (row) return {name: row[0], mode: data.ways.modes[row[0]], share: row[1], tail: row[2] === 1};
    const kind = canopyKindOf(slug, scientific);
    if (!kind) return null;
    const name = kind.mode === "brachiate" && kind.slow ? "clamber" : kind.mode;
    return {name, mode: data.ways.modes[name], share: 0.85, tail: kind.tail};
}

type Own = {range: CanopyRange | null; seed: number; rank: number; kind: CanopyKind; tail: boolean; block: {k: number; route: CanopyRoute | null; anchors: Anchor[]} | null; awake?: (t: number) => boolean; memo?: RangeMemo};
const owners = new Map<string, Own>();
let pointsOf: AttachPoint[] | null = null;
let byId = new Map<string, AttachPoint>();

function pointById(id: string): AttachPoint | null {
    const all = allAttachPoints();
    if (pointsOf !== all) {
        pointsOf = all;
        byId = new Map([...all, ...(jungleTrees().length ? (jungleHolds() as unknown as AttachPoint[]) : [])].map((p) => [p.id, p]));
    }
    return byId.get(id) ?? null;
}

let buildWindow = 0;
let buildSpent = 0;

/** Its range, built once (the leader's for a troop: every member travels the same holds, a few seconds behind). */
function ownOf(animal: {id: string; model_slug: string; scientific_name?: string | null}, home: {x: number; z: number}, leader: string | null, rank: number, length: number): Own | null {
    let own = owners.get(animal.id);
    if (own) return own;
    const way = canopyWayOf(animal.model_slug, animal.scientific_name);
    if (!way || !way.mode || !data) {
        owners.set(animal.id, (own = {range: null, seed: 0, rank: 0, kind: {mode: "run", tail: false, slow: false, why: ""}, tail: false, block: null}));
        return own;
    }
    // (A few ranges a frame, 4-40 ms each: at most about 8 ms of them in any 50 ms; the rest a frame or two later, on their
    // schedule's pose till then.)
    const now = typeof performance !== "undefined" ? performance.now() : Date.now();
    if (now - buildWindow > 50 || now < buildWindow) {
        buildWindow = now;
        buildSpent = 0;
    }
    if (buildSpent > 8) return null;
    const range = canopyRange(data.world, way.mode, way.name, way.share, length, home, way.mode.radius);
    buildSpent += (typeof performance !== "undefined" ? performance.now() : Date.now()) - now;
    const style = way.mode.style;
    const kind: CanopyKind = {mode: style === "swing" ? "brachiate" : style === "run" || style === "slow" ? "run" : "leap", tail: way.tail, slow: way.name === "clamber" || style === "slow", why: way.name};
    owners.set(animal.id, (own = {range, seed: rangeSeed(leader ?? animal.id), rank: leader ? Math.max(rank, 1) : 0, kind, tail: way.tail, block: null, memo: {k: 0, block: null}}));
    return own;
}

/** A local node as canopy-travel's hold: its point, its surface's normal (the scene's own), under a limb or not. */
function anchorOf(range: CanopyRange, node: number): Anchor {
    const id = data!.world.ids[range.hold[node]];
    const p = pointById(id);
    const n = p ? p.normal : {x: 0, y: 1, z: 0};
    return {id, tree: String(range.tree[node]), x: range.x[node], y: range.y[node], z: range.z[node], nx: n.x, ny: n.y, nz: n.z, under: (range.flags[node] & 1) !== 0};
}

/** The block's hops as a canopy-travel route (the same seconds, so the engine's and the drawing's times agree). */
function routeOf(own: Own, block: RangeBlock): {route: CanopyRoute | null; anchors: Anchor[]} {
    const range = own.range!;
    const anchors = new Map<number, Anchor>();
    const anchor = (n: number) => {
        let a = anchors.get(n);
        if (!a) anchors.set(n, (a = anchorOf(range, n)));
        return a;
    };
    anchor(block.from);
    anchor(block.to);
    if (!block.hops.length) return {route: null, anchors: Array.from(anchors.values())};
    const hops: Hop[] = block.hops.map((h) => ({from: anchor(h.a), to: anchor(h.b), style: h.style === "swing" ? "swing" : h.style === "leap" || h.style === "cling" || h.style === "glide" ? "leap" : "run", start: h.start, seconds: h.seconds, rise: h.rise}));
    // (canopy-travel's swing needs its hops' styles one way: a swinger's route is all swings and climbs.)
    const end = hopsEnd(block.hops);
    return {route: {kind: own.kind, length: range.length, reach: range.reach, hops, seconds: FROM_HOLD + end + 1, home: hops[0].from, farEnd: 1e9}, anchors: Array.from(anchors.values())};
}

const norm = (v: Vec): Vec => {
    const l = Math.hypot(v.x, v.y, v.z) || 1;
    return {x: v.x / l, y: v.y / l, z: v.z / l};
};

/** Sitting at a hold: on a limb's top (its back to the surface's normal), under a limb (a swinger hanging), or upright on a trunk's face. */
function sitPose(own: Own, a: Anchor, facing: Vec): {centre: Vec; up: Vec; forward: Vec; hand: Vec | null} {
    const range = own.range!;
    if (Math.abs(a.ny) < 0.5 && !a.under) {
        // (A trunk's face: clinging upright, its back away from the bark, its head up.)
        const n = norm({x: a.nx, y: 0, z: a.nz});
        const lift = range.length * 0.18;
        return {centre: {x: a.x + n.x * lift, y: a.y, z: a.z + n.z * lift}, up: n, forward: {x: 0, y: 1, z: 0}, hand: null};
    }
    const route = {kind: own.kind, length: range.length, reach: range.reach, hops: [], seconds: 0, home: a, farEnd: 0} as unknown as CanopyRoute;
    return atHold(a, facing, route, false);
}

export type RangeFrame = SurfaceFrame & {air: boolean; hand: Vec | null; arms: LocoCanopy | null; leap: number | null; canopy: true; range: RangeAt["phase"]};

/** Each ranged animal's last phase (for the probe and the harness; not read by the scene). */
export const rangePhases = new Map<string, {phase: string; epoch: number; tree: number; style: string | null; at?: number[]; drawn?: number[]}>();

/** Its own range (built once), or null: not a tree-dweller, no range round its home, or the range off. */
function rangeOwn(animal: {id: string; model_slug: string; scientific_name?: string | null}, sched: {home: {x: number; z: number}; length?: number; group?: {leader: {id: string; home: {x: number; z: number}; length?: number}; rank: number} | null}, length: number, awake: (t: number) => boolean): Own | null {
    if (!data) return null;
    const leader = sched.group?.leader ?? null;
    // (Its range from its record's length, the schedule's (`arkBody(...).display`), the one the engine has too: never the
    // drawn length, which changes as its model comes in. A troop member: its leader's, so the very same range.)
    const own = ownOf(animal, leader ? leader.home : sched.home, leader ? leader.id : null, sched.group?.rank ?? 0, (leader ? leader.length : sched.length) ?? length);
    if (!own || !own.range) return null;
    own.awake = awake;
    return own;
}

/** Its range (the steered one's: practice's crossings and the validator's), or null (not a tree-dweller here, not built yet). */
export function canopyRangeOfAnimal(
    animal: {id: string; model_slug: string; scientific_name?: string | null},
    sched: {home: {x: number; z: number}; length?: number; group?: {leader: {id: string; home: {x: number; z: number}; length?: number}; rank: number} | null},
    length: number,
    awake: (t: number) => boolean
): CanopyRange | null {
    return rangeOwn(animal, sched, length, awake)?.range ?? null;
}

/**
 * Where the shared rule has it at `epoch` (its body's middle, its heading on the ground, what it is doing), for
 * everything that reads its schedule's pose (the dot on the map, picking, the camera, the draw budget), or null.
 */
export function canopyRangePlace(
    animal: {id: string; model_slug: string; scientific_name?: string | null},
    sched: {home: {x: number; z: number}; length?: number; group?: {leader: {id: string; home: {x: number; z: number}; length?: number}; rank: number} | null},
    epoch: number,
    length: number,
    awake: (t: number) => boolean
): {x: number; y: number; z: number; yaw: number; phase: RangeAt["phase"]; moving: boolean} | null {
    const own = rangeOwn(animal, sched, length, awake);
    if (!own) return null;
    const at = canopyRangeAt(own.range!, own.seed, epoch, awake, own.rank, own.memo);
    const moving = at.phase === "hop" || at.phase === "down" || at.phase === "walk" || at.phase === "up";
    return {x: at.x, y: at.y, z: at.z, yaw: Math.atan2(at.hx, at.hz), phase: at.phase, moving};
}

/**
 * Its frame now on its range, or null (the switch off, not a tree-dweller here, no range round its home). `awake`: the
 * schedule's own hour rule (the island's hours, its sleep), the one the engine uses (positions.ts awakeAtHour).
 */
export function canopyRangeFrame(
    animal: {id: string; model_slug: string; scientific_name?: string | null},
    sched: {home: {x: number; z: number}; length?: number; group?: {leader: {id: string; home: {x: number; z: number}; length?: number}; rank: number} | null},
    epoch: number,
    length: number,
    asleep: boolean,
    groundAt: (x: number, z: number) => number,
    awake: (t: number) => boolean
): RangeFrame | null {
    const own = rangeOwn(animal, sched, length, awake);
    if (!own) return null;
    const range = own.range!;
    const at = canopyRangeAt(range, own.seed, epoch, awake, own.rank, own.memo);
    const block = at.block;
    if (!own.block || own.block.k !== block.k) own.block = {k: block.k, ...routeOf(own, block)};
    const route = own.block.route;
    const facing = (() => {
        const to = range.tree[block.to] !== range.tree[block.from] ? block.to : block.from;
        const dx = range.x[to] - range.x[block.from];
        const dz = range.z[to] - range.z[block.from];
        const l = Math.hypot(dx, dz);
        return l > 0.2 ? {x: dx / l, y: 0, z: dz / l} : {x: Math.sin(own.seed), y: 0, z: Math.cos(own.seed)};
    })();
    let centre: Vec;
    let up: Vec;
    let forward: Vec;
    let hand: Vec | null = null;
    let air = false;
    let arms: LocoCanopy | null = null;
    let leap: number | null = null;
    let style: string | null = null;
    const anchorFor = (node: number) => own.block!.anchors.find((a) => a.id === data!.world.ids[range.hold[node]]) ?? anchorOf(range, node);
    if (at.phase === "hop" && route && !asleep) {
        const h = block.hops[at.hop];
        style = h.style;
        const pose = canopyPoseAt(route, FROM_HOLD + h.start + at.u * h.seconds)!;
        centre = pose.centre;
        up = pose.up;
        forward = pose.forward;
        hand = pose.hand;
        air = pose.air;
        if (pose.phase === "leap") leap = pose.u ?? null;
        if (pose.phase === "swing" || pose.phase === "flight" || pose.phase === "hold") arms = {phase: pose.phase, hand: pose.hand, next: pose.next ?? null, lead: pose.lead ?? leadOf(at.hop), u: pose.u ?? 0, brachiate: own.kind.mode === "brachiate"};
        // (A glide: flat out and level-backed on the way down, not pitched nose-first.)
        if (h.style === "glide") {
            up = {x: 0, y: 1, z: 0};
            forward = norm({x: forward.x, y: 0, z: forward.z});
        }
    } else if (at.phase === "down" || at.phase === "up" || at.phase === "walk" || at.phase === "forage") {
        // On the ground (a crossing there, or a ground block's forage): out along the limb to its trunk and down its face
        // head up, along the walk on the ground (its tail up, a ring-tail's), and up the next trunk the same way.
        if (at.phase === "down" || at.phase === "up") {
            const node = at.phase === "down" ? at.at : at.next;
            const top = {x: range.x[node], y: range.y[node], z: range.z[node]};
            const foot = at.foot!;
            const k = at.phase === "down" ? at.u : 1 - at.u;
            // (The trunk's face toward the walk: out from its axis through the walk's end.)
            const tree = range.world.trees[range.tree[node]];
            const out = norm({x: foot[0] - tree[0], y: 0, z: foot[1] - tree[1]});
            const face = {x: tree[0] + out.x * (tree[2] + range.length * 0.18), z: tree[1] + out.z * (tree[2] + range.length * 0.18)};
            const footY = groundAt(foot[0], foot[1]);
            if (k < 0.15) {
                const u = k / 0.15;
                centre = {x: top.x + (face.x - top.x) * u, y: top.y + range.length * 0.18, z: top.z + (face.z - top.z) * u};
                up = {x: 0, y: 1, z: 0};
                forward = norm({x: face.x - top.x, y: 0, z: face.z - top.z});
            } else if (k < 0.92) {
                const u = (k - 0.15) / 0.77;
                centre = {x: face.x, y: top.y + (footY + range.length * 0.45 - top.y) * u, z: face.z};
                up = out;
                forward = {x: 0, y: 1, z: 0};
            } else {
                const u = (k - 0.92) / 0.08;
                centre = {x: face.x + (foot[0] - face.x) * u, y: footY + range.length * (0.45 - 0.27 * u), z: face.z + (foot[1] - face.z) * u};
                up = norm({x: out.x * (1 - u), y: u, z: out.z * (1 - u)});
                forward = norm({x: at.phase === "down" ? at.hx : -at.hx, y: 1 - u, z: at.phase === "down" ? at.hz : -at.hz});
            }
        } else {
            centre = {x: at.x, y: groundAt(at.x, at.z) + range.length * 0.18, z: at.z};
            up = {x: 0, y: 1, z: 0};
            forward = {x: at.hx, y: 0, z: at.hz};
        }
    } else {
        // Sitting at a hold, or asleep on its roost.
        const node = at.phase === "sleep" ? range.roost : at.at;
        const sit = sitPose(own, anchorFor(node), facing);
        centre = sit.centre;
        up = sit.up;
        forward = sit.forward;
        hand = sit.hand;
    }
    rangePhases.set(animal.id, {phase: at.phase, epoch, tree: range.tree[at.at] ?? -1, style, at: [at.x, at.y, at.z], drawn: [centre.x, centre.y, centre.z]});
    const drop = length * 0.18;
    const x = centre.x - up.x * drop;
    const y = centre.y - up.y * drop;
    const z = centre.z - up.z * drop;
    const d = forward.x * up.x + forward.y * up.y + forward.z * up.z;
    const t = norm({x: forward.x - d * up.x, y: forward.y - d * up.y, z: forward.z - d * up.z});
    return {x, y, z, nx: up.x, ny: up.y, nz: up.z, tx: t.x, ty: t.y, tz: t.z, air, hand, arms, leap, canopy: true, range: at.phase};
}

export const CANOPY_RANGE_SCENE_VERSION = CANOPY_RANGE_VERSION;

/**
 * For the harness (`canopy-entry.ts`): the first moment from `from` (s, `step` apart) an animal already drawn on its
 * range is in a hop of this style between two trees ("ground": down its trunk), from the pure rule (nothing drawn).
 */
export function rangeFind(id: string, style: string, from: number, seconds: number, step = 0.5): {epoch: number; tree: number; to: number} | null {
    const own = owners.get(id);
    if (!own || !own.range || !own.awake) return null;
    for (let t = from; t < from + seconds; t += step) {
        const at = canopyRangeAt(own.range, own.seed, t, own.awake, own.rank);
        if (at.hop < 0) continue;
        const h = at.block.hops[at.hop];
        if (h.style === style && own.range.tree[h.a] !== own.range.tree[h.b] && at.u < 0.35) return {epoch: t, tree: own.range.tree[h.a], to: own.range.tree[h.b]};
    }
    return null;
}

/** The animals drawn on a range so far (for the harness). */
export function rangeIds(): string[] {
    return Array.from(owners.entries()).filter(([, o]) => o.range).map(([id]) => id);
}

/**
 * A steered small climber up in a tree (a ladybird on a leaf), the owner 2026-12-01: "the bugs on leaves are still
 * uncontrollable" (and 11-30: they should move along the leaves and branches, and fall off near the edge or go to the
 * underside). Before this, a bug drawn on a leaf started in the core's climb mode, whose only free axis is up and down a
 * trunk: pushed any other way it stood still.
 *
 * The tree's own places are its surface here: the drawn lod0 attach points the scene puts small animals on
 * (`tree-attach.json`: leaves, branches, limbs and bark, each with its surface's normal and its along-direction). Each is a
 * small patch round its point, in its plane:
 *   - pushed, it walks across its patch the way it is pushed (the push laid onto the patch; into a steep face, up it);
 *   - off its patch's rim with another of the tree's places ahead within a twig's reach, it crawls over to it;
 *   - off a single leaf's rim with nothing ahead, it goes round the edge onto the leaf's underside (and back again);
 *   - off the rim of the underside or of wood with nothing ahead, it loses its hold and falls (Jump: lets go at once);
 *   - near the ground (the bottom of the trunk's bark), it steps off onto the ground.
 * Pure: the room keeps the hold and draws the frame. (Practice only, like the room: the shared Ark's steering is the
 * server's, player-control stage 1 walks the ground; the canopy is a later stage there.)
 */
import type {ControlInput} from "@/ark-control/movement";
import type {SurfacePoint} from "@/ark-scene/micro";

export type CanopyPoint = {
    id: string;
    /** The tree it is on: a crawl goes only to its own tree's places. */
    host: string;
    x: number;
    y: number;
    z: number;
    /** Out of the surface. */
    nx: number;
    ny: number;
    nz: number;
    /** Its patch's radius (m): a leaf's half length, a branch's or the bark's reach round the point. */
    r: number;
    /** A single leaf (a blade): it has an underside to go round onto. */
    blade: boolean;
    /** Which of the tree's places it is (the drawn attach point's tag), where known. */
    tag?: "leaf" | "branch" | "bark";
};

export type CanopyHold = {
    on: CanopyPoint;
    /** On the leaf's underside (its normal turned down). */
    under: boolean;
    x: number;
    y: number;
    z: number;
    /** Its heading along the surface (unit). */
    tx: number;
    ty: number;
    tz: number;
    /** Crawling over to another place (along the twig between them), or null. */
    to: CanopyPoint | null;
    /** Pushed against its patch's rim this long (s): a moment there before it goes round the edge or lets go. */
    rim: number;
};

export type CanopyStep = {hold: CanopyHold | null; off: {x: number; y: number; z: number; fall: boolean} | null; note: string | null};

/** How far a crawl reaches for the next place along a twig (m): the drawn trees' places are 0.4–0.8 m apart (median). */
export const CANOPY_REACH_M = 1.2;
/** Held this close over the ground (m), it steps off onto it rather than falls. */
const GROUND_STEP_M = 0.25;
/** Pushed at a leaf's rim this long (s) before it goes round onto the underside; at the underside's or wood's rim, before it lets go. */
export const RIM_TURN_S = 0.35;
export const RIM_FALL_S = 0.9;
/** Drawn this far out of the surface (m), so a leaf's two sides are told apart. */
const SKIN_M = 0.004;

type V = {x: number; y: number; z: number};
const dot = (a: V, b: V) => a.x * b.x + a.y * b.y + a.z * b.z;
const len = (a: V) => Math.hypot(a.x, a.y, a.z);
const sub = (a: V, b: V): V => ({x: a.x - b.x, y: a.y - b.y, z: a.z - b.z});
const add = (a: V, b: V, k = 1): V => ({x: a.x + b.x * k, y: a.y + b.y * k, z: a.z + b.z * k});
const unit = (a: V): V => {
    const l = len(a) || 1;
    return {x: a.x / l, y: a.y / l, z: a.z / l};
};

function normalOf(p: CanopyPoint, under: boolean): V {
    const n = unit({x: p.nx, y: p.ny, z: p.nz});
    return under ? {x: -n.x, y: -n.y, z: -n.z} : n;
}

/** `v` laid onto the plane with normal `n`. */
function onPlane(v: V, n: V): V {
    return add(v, n, -dot(v, n));
}

/** A heading on the patch: the given one laid on it, else the patch's own uphill, else any. */
function headingOn(n: V, want: V): V {
    const t = onPlane(want, n);
    if (len(t) > 1e-4) return unit(t);
    const up = onPlane({x: 0, y: 1, z: 0}, n);
    if (len(up) > 1e-4) return unit(up);
    return unit(onPlane({x: 0, y: 0, z: 1}, n));
}

/** The place it is drawn on at the start: the nearest of the tree's places within a body's reach of where it is. */
export function canopyAt(points: readonly CanopyPoint[], x: number, y: number, z: number, yaw: number, reach = 0.35): CanopyHold | null {
    let best: CanopyPoint | null = null;
    let bestD = reach;
    for (const p of points) {
        const d = Math.hypot(p.x - x, p.y - y, p.z - z);
        if (d < bestD) {
            bestD = d;
            best = p;
        }
    }
    if (!best) return null;
    // (Below a leaf's plane: on its underside, as the scene drew it.)
    const n = normalOf(best, false);
    const under = best.blade && dot(sub({x, y, z}, best), n) < -1e-3;
    const nn = normalOf(best, under);
    const at = settle(best, nn, {x, y, z});
    const t = headingOn(nn, {x: Math.sin(yaw), y: 0, z: Math.cos(yaw)});
    return {on: best, under, ...at, tx: t.x, ty: t.y, tz: t.z, to: null, rim: 0};
}

/** A point laid on a patch's plane (its skin), kept within its rim. */
function settle(p: CanopyPoint, n: V, at: V): V {
    let local = onPlane(sub(at, p), n);
    const d = len(local);
    if (d > p.r) local = {x: (local.x / d) * p.r, y: (local.y / d) * p.r, z: (local.z / d) * p.r};
    return add(add(p, local), n, SKIN_M);
}

/** The surface frame the scene draws it on. */
export function canopyFrame(h: CanopyHold): SurfacePoint {
    const n = h.to ? unit(add(normalOf(h.on, h.under), normalOf(h.to, false))) : normalOf(h.on, h.under);
    const t = headingOn(n, {x: h.tx, y: h.ty, z: h.tz});
    return {x: h.x, y: h.y, z: h.z, nx: n.x, ny: n.y, nz: n.z, tx: t.x, ty: t.y, tz: t.z};
}

/**
 * One step. `points` are the tree's places near it (any tree's: only its own host's are used), `ground` the ground's
 * height, `pace` its walking speed (m/s).
 */
export function canopyStep(points: readonly CanopyPoint[], h: CanopyHold, input: ControlInput, pace: number, dt: number, ground: (x: number, z: number) => number, holdEnds = false): CanopyStep {
    if (input.jump) return {hold: null, off: {x: h.x, y: h.y, z: h.z, fall: true}, note: "let go"};
    const amount = Math.min(Math.max(input.amount, 0), 1);
    const push = Math.hypot(input.dirX, input.dirZ) > 1e-6 && amount > 0.05 ? {x: input.dirX, y: 0, z: input.dirZ} : null;
    if (!push && !input.vertical) return {hold: h.rim ? {...h, rim: 0} : h, off: null, note: null};
    const want = unit(push ?? {x: h.tx, y: 0, z: h.tz});
    const step = pace * Math.max(amount, input.vertical ? 1 : 0) * dt;
    // Crawling over to another place: straight along the twig, then onto it.
    if (h.to) {
        const left = sub(h.to, h);
        // (Pushed back the way it came: it turns back to where it was.)
        const back = push && dot(want, onPlane(left, {x: 0, y: 1, z: 0})) < -0.3 * len(onPlane(left, {x: 0, y: 1, z: 0}));
        const goal = back ? h.on : h.to;
        const g = sub(goal, h);
        const gd = len(g);
        if (gd <= step + 0.02) {
            const n = normalOf(goal, false);
            const at = settle(goal, n, goal);
            const t = headingOn(n, g);
            return {hold: {on: goal, under: false, ...at, tx: t.x, ty: t.y, tz: t.z, to: null, rim: 0}, off: null, note: back ? null : `onto ${goal.id}`};
        }
        const u = unit(g);
        return {hold: {...h, ...add(h, u, step), tx: u.x, ty: u.y, tz: u.z, to: back ? h.on : h.to, rim: 0}, off: null, note: null};
    }
    const n = normalOf(h.on, h.under);
    // The push laid onto the patch; pushed into a steep face (the bark), up it; Space/C climb up and down it.
    let dir = onPlane(want, n);
    if (len(dir) < 0.3) dir = add(dir, headingOn(n, {x: 0, y: 1, z: 0}), Math.max(0, -dot(want, n)));
    if (input.vertical) dir = add(dir, headingOn(n, {x: 0, y: 1, z: 0}), Math.sign(input.vertical));
    if (len(dir) < 1e-4) return {hold: h, off: null, note: null};
    dir = unit(dir);
    const next = add(h, dir, step);
    const local = onPlane(sub(next, h.on), n);
    if (len(local) <= h.on.r) {
        const at = add(add(h.on, local), n, SKIN_M);
        return {hold: {...h, ...at, tx: dir.x, ty: dir.y, tz: dir.z, rim: 0}, off: null, note: null};
    }
    // Past its patch's rim. Another of its tree's places ahead within a twig's reach: crawl over to it.
    let best: CanopyPoint | null = null;
    let bestScore = Infinity;
    for (const p of points) {
        if (p.host !== h.on.host || p.id === h.on.id) continue;
        const to = sub(p, h);
        const d = len(to);
        if (d > CANOPY_REACH_M || d < 1e-4) continue;
        const ahead = dot(unit(to), dir);
        if (ahead < 0.5) continue;
        const score = d / ahead;
        if (score < bestScore) {
            bestScore = score;
            best = p;
        }
    }
    if (best) {
        const u = unit(sub(best, h));
        return {hold: {...h, ...add(h, u, step), tx: u.x, ty: u.y, tz: u.z, to: best, rim: 0}, off: null, note: null};
    }
    // Near the ground: steps off onto it.
    const g = ground(h.x, h.z);
    if (h.y - g < GROUND_STEP_M) return {hold: null, off: {x: next.x, y: g, z: next.z, fall: false}, note: "off onto the ground"};
    // At the rim, a moment first (it holds on, turned the way it is pushed).
    const rim = h.rim + dt;
    if (rim < (h.on.blade && !h.under ? RIM_TURN_S : RIM_FALL_S)) return {hold: {...h, tx: dir.x, ty: dir.y, tz: dir.z, rim}, off: null, note: null};
    // A single leaf's rim: round onto its other side (heading back in over it).
    if (h.on.blade && !h.under) {
        const nn = normalOf(h.on, true);
        const at = settle(h.on, nn, h);
        const t = headingOn(nn, {x: -dir.x, y: -dir.y, z: -dir.z});
        return {hold: {...h, ...at, under: true, tx: t.x, ty: t.y, tz: t.z, rim: 0}, off: null, note: "round onto the leaf's underside"};
    }
    // (A climber with hands and claws, `holdEnds`, a squirrel, a marten: at wood's end with nothing ahead it holds on there,
    // turned the way it is pushed; Jump lets go. Lane SURFACES: steered out along a branch, 18 of 19 martens fell.)
    if (holdEnds && !h.under) return {hold: {...h, tx: dir.x, ty: dir.y, tz: dir.z, rim: Math.min(rim, RIM_FALL_S)}, off: null, note: null};
    // The underside's rim or wood's end with nothing ahead: it loses its hold.
    return {hold: null, off: {x: next.x, y: next.y, z: next.z, fall: true}, note: h.under ? "off the leaf's underside: fell" : "off the end: fell"};
}

/**
 * Lane SURFACES (the owner, 2026-12-02: "tree branches and leaves detection and accuracy"): the tree's place an animal
 * coming down or reaching out at (x, y, z) takes hold of: the nearest within `reach` across and from `below` under its
 * feet to `above` over them. A bird perches on wood that faces up (a branch's top; a leaf only bears an insect-sized
 * flyer, `leaves`); a climber reaching out from the trunk takes a branch. Null: none there.
 */
export function canopyCatch(points: readonly CanopyPoint[], x: number, y: number, z: number, o: {reach: number; below: number; above: number; leaves: boolean; bark: boolean; up: number}): CanopyPoint | null {
    let best: CanopyPoint | null = null;
    let bestD = Infinity;
    for (const p of points) {
        if (p.blade && !o.leaves) continue;
        if (p.tag === "bark" && !o.bark) continue;
        if (p.ny < o.up) continue;
        const across = Math.hypot(p.x - x, p.z - z);
        const dy = y - p.y;
        if (across > o.reach + p.r || dy > o.below || dy < -o.above) continue;
        const d = Math.hypot(Math.max(across - p.r, 0), dy);
        if (d < bestD) {
            bestD = d;
            best = p;
        }
    }
    return best;
}

/** A climber this long or longer (m) holds on at a branch's end rather than falling off it (a bug lets go). */
export const CANOPY_HOLD_ENDS_D = 0.06;

/**
 * Lane SURFACES: whether a steered animal takes hold of a tree's place this step, practice and live alike: a flyer coming
 * down (or asked to land) onto a branch's top under it, up to 1 m (a branch inside the trunk's solid, a cylinder at its
 * foot's radius all the way up, is reached from over the cylinder's top); a climber up a trunk pushed on with a branch
 * in reach. Its hold there, and whether it perched; null: neither.
 */
export function takeHold(
    points: (x: number, z: number, r: number) => readonly CanopyPoint[],
    who: {canFly: boolean; canClimb: boolean; radius: number; D: number},
    was: {mode: string},
    next: {x: number; y: number; z: number; yaw: number; mode: string; vy: number},
    input: Pick<ControlInput, "land" | "vertical" | "amount">,
    ground: number
): {hold: CanopyHold; perched: boolean; on: CanopyPoint} | null {
    const flyer = next.mode === "air" && who.canFly && (input.land || next.vy < 0 || input.vertical < -0.3);
    const climber = next.mode === "climb" && was.mode === "climb" && who.canClimb && input.amount > 0.3 && next.y - ground > 0.5;
    if (!flyer && !climber) return null;
    const reach = Math.max(who.radius + 0.15, 0.25);
    const near = points(next.x, next.z, reach + 1);
    const leaves = who.D < CANOPY_HOLD_ENDS_D;
    const p = flyer
        ? canopyCatch(near, next.x, next.y, next.z, {reach, below: 1, above: 0.05, leaves, bark: false, up: 0.3})
        : canopyCatch(near, next.x, next.y, next.z, {reach: reach + 0.2, below: 0.6, above: 0.6, leaves, bark: false, up: -1});
    if (!p) return null;
    const hold = canopyAt([p], p.x, p.y + 0.01, p.z, next.yaw, Infinity);
    return hold ? {hold, perched: flyer, on: p} : null;
}

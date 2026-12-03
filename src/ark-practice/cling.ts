/**
 * Practice: a steered wall climber up a wall (lane CLIMB, the owner 2026-12-01: "when i try to steer the gecko it doesn't
 * get near to house walls but i should be able to climb up them from the floor").
 *
 * The movement core's cells know trunks (a cell's climb top), not walls: on the ground a steered gecko met a house's
 * collider and stopped there (the binturong fix, `room.ts` solid). Here, one that clings to any surface (its data:
 * `behaviour-profile.ts` surface "any" / "upside": geckos, spiders, beetles, snails; not a cat, which climbs trees) walking
 * into a solid thing's side (a building, a garden room, a rock, a cliff, a log) goes onto it instead:
 *
 * - **on the face**: its feet on the collider's side (the same colliders as the walk: never through it), its body turned
 *   onto the face over a short corner, the stick's push into the wall up it, back down it, left and right along it (round
 *   a corner of the building on to the next wall);
 * - **over the top edge**: at the top of the face (the drawn roof's edge where there is one, else the collider's top) onto
 *   the top, and over it as on the ground (a roof's pitch from the drawn roof's surface, `topAt`); off its edge it goes
 *   head first down the face it comes to;
 * - **back to the ground**: down the face to its foot, and off onto the ground.
 *
 * Pure: no DOM, no three. The scene draws it from `clingFrame` (its surface frame: the body's up and its heading).
 */

import {colliderAt, colliderDistance, type Collider, type ColliderKind, type ColliderSet} from "@/ark-scene/collide/colliders";

/** What a clinging body climbs: a solid thing with sides (not a fence's rails, a hay bale's, a shrub, a pond's rim). */
export const CLING_KINDS: ReadonlySet<ColliderKind> = new Set<ColliderKind>(["building", "rock", "cliff", "log", "trunk"]);
/** Its feet this far out of the face (m): on it, not in it. */
export const CLING_SKIN = 0.004;
/** The stick must push this much into the face (of its tilt) to start up it. */
export const CLING_PUSH = 0.35;
/** The turn from the ground onto the face, and from the face over the top, takes this long (s). */
export const CLING_TURN_S = 0.3;
/** Within this of the foot of the face (m) and going down: back on the ground. */
const FOOT = 0.015;
/**
 * A drawn top is trusted up to this far over the collider's own top (m): the town's colliders stand to the plan's
 * heights, the drawn roofs and their towers higher (a hall's roof 2 m over its collider, a church's steeple 8 m).
 */
const DRAWN_OVER = 12;
/** On a top, a rise or drop sharper than this in one step (m, and 4 × the step) is a sheer side (a steeple's): it stops there. */
const SHEER = 0.25;

export type ClingSurfaces = {
    colliders: ColliderSet;
    /** The ground's height. */
    ground: (x: number, z: number) => number;
    /** The drawn top of a solid at (x, z) (a roof's surface, a wall's coping, a rock's top), or null: none known (the collider's top then). */
    topAt?: ((x: number, z: number) => number | null) | null;
};

export type Cling = {
    /** On a solid thing's side, or on its top. */
    on: "face" | "top";
    /** The collider it is on. */
    id: string;
    /** Its feet: on the surface. */
    x: number;
    y: number;
    z: number;
    /** The surface's normal (the body's up). On a face: level, out of it. */
    nx: number;
    ny: number;
    nz: number;
    /** Its heading, unit, along the surface. */
    hx: number;
    hy: number;
    hz: number;
    /** The turn onto this surface: from this normal, `turn` s ago (0 when done). */
    from: {nx: number; ny: number; nz: number} | null;
    turn: number;
};

export type ClingInput = {dirX: number; dirZ: number; amount: number};

/** The point on a collider's footprint nearest (x, z), and the level outward normal there. */
export function nearestOnCollider(c: Collider, x: number, z: number): {x: number; z: number; nx: number; nz: number} {
    switch (c.shape) {
        case "circle": {
            const dx = x - c.cx;
            const dz = z - c.cz;
            const d = Math.hypot(dx, dz) || 1;
            return {x: c.cx + (dx / d) * c.r, z: c.cz + (dz / d) * c.r, nx: dx / d, nz: dz / d};
        }
        case "segment": {
            const vx = c.bx - c.ax;
            const vz = c.bz - c.az;
            const l2 = vx * vx + vz * vz;
            const t = l2 > 0 ? Math.min(Math.max(((x - c.ax) * vx + (z - c.az) * vz) / l2, 0), 1) : 0;
            const px = c.ax + vx * t;
            const pz = c.az + vz * t;
            const dx = x - px;
            const dz = z - pz;
            const d = Math.hypot(dx, dz) || 1;
            return {x: px + (dx / d) * c.r, z: pz + (dz / d) * c.r, nx: dx / d, nz: dz / d};
        }
        case "box": {
            // In the box's frame (`colliders.ts`: lx = dx cos − dz sin, lz = dx sin + dz cos).
            const dx = x - c.cx;
            const dz = z - c.cz;
            let lx = dx * c.cos - dz * c.sin;
            let lz = dx * c.sin + dz * c.cos;
            // (On its side counts as inside: the nearest side's normal, not a zero one.)
            const inside = lx >= c.hx0 && lx <= c.hx1 && lz >= c.hz0 && lz <= c.hz1;
            let nlx = 0;
            let nlz = 0;
            if (inside) {
                // The nearest side.
                const d = [lx - c.hx0, c.hx1 - lx, lz - c.hz0, c.hz1 - lz];
                const k = d.indexOf(Math.min(...d));
                if (k === 0) (lx = c.hx0), (nlx = -1);
                else if (k === 1) (lx = c.hx1), (nlx = 1);
                else if (k === 2) (lz = c.hz0), (nlz = -1);
                else (lz = c.hz1), (nlz = 1);
            } else {
                const qx = Math.min(Math.max(lx, c.hx0), c.hx1);
                const qz = Math.min(Math.max(lz, c.hz0), c.hz1);
                nlx = lx - qx;
                nlz = lz - qz;
                const d = Math.hypot(nlx, nlz) || 1;
                nlx /= d;
                nlz /= d;
                lx = qx;
                lz = qz;
            }
            // Back to the world (the inverse turn).
            return {x: c.cx + lx * c.cos + lz * c.sin, z: c.cz - lx * c.sin + lz * c.cos, nx: nlx * c.cos + nlz * c.sin, nz: -nlx * c.sin + nlz * c.cos};
        }
    }
}

/** The face's top at a point on it: the drawn top just inside the edge (a roof's eave, a gable's slope), else the collider's top. */
function faceTop(s: ClingSurfaces, c: Collider, x: number, z: number, nx: number, nz: number): number {
    const drawn = s.topAt?.(x - nx * 0.06, z - nz * 0.06) ?? null;
    return drawn !== null && drawn > c.y0 && drawn <= c.y1 + DRAWN_OVER ? drawn : c.y1;
}

/** The top's height at a point over a collider (the drawn top, else its own top), or null: not over it. */
function topHere(s: ClingSurfaces, c: Collider, x: number, z: number): number | null {
    // (A drawn trunk's top: its slice there, `colliderAt`.)
    if (colliderDistance(colliderAt(c, c.y1), x, z) > 0) return null;
    const drawn = s.topAt?.(x, z) ?? null;
    return drawn !== null && drawn > c.y0 && drawn <= c.y1 + DRAWN_OVER ? drawn : c.y1;
}

/**
 * Whether a step on the ground from (x, z) towards `to` walks into a climbable thing's side, and which: the climbable
 * collider nearest the body within its reach, pushed into by the stick. Null: none (it stays blocked or walks on).
 */
export function clingTarget(set: ColliderSet, x: number, z: number, radius: number, input: ClingInput, ground: number): Collider | null {
    if (input.amount < 0.1) return null;
    let best: Collider | null = null;
    let near = Infinity;
    for (const c of set.near(x, z, radius + 0.1)) {
        if (!CLING_KINDS.has(c.kind) || c.soft || c.y1 < ground + 0.05 || c.y0 > ground + 0.3) continue;
        const d = colliderDistance(colliderAt(c, ground), x, z);
        if (d > radius + 0.06 || d >= near) continue;
        const face = nearestOnCollider(colliderAt(c, ground), x, z);
        // Pushed into it: the stick's way against the face's outward normal.
        const push = -(input.dirX * face.nx + input.dirZ * face.nz);
        if (push < CLING_PUSH) continue;
        best = c;
        near = d;
    }
    return best;
}

/** Onto a collider's face from the ground at (x, z): its feet at the face's foot, facing up it, turning onto it. */
export function clingStart(s: ClingSurfaces, c: Collider, x: number, z: number): Cling {
    const f = nearestOnCollider(colliderAt(c, s.ground(x, z)), x, z);
    const px = f.x + f.nx * CLING_SKIN;
    const pz = f.z + f.nz * CLING_SKIN;
    return {on: "face", id: c.id, x: px, y: s.ground(px, pz) + 0.01, z: pz, nx: f.nx, ny: 0, nz: f.nz, hx: 0, hy: 1, hz: 0, from: {nx: 0, ny: 1, nz: 0}, turn: CLING_TURN_S};
}

/**
 * Already on a climbable thing where it is drawn (steered while asleep on a house's wall, or on its roof): on that face at
 * its height, or on that top; null when it is not on one (on the ground, or nothing climbable within `radius`).
 */
export function clingAt(s: ClingSurfaces, x: number, y: number, z: number, radius: number, yaw: number): Cling | null {
    const ground = s.ground(x, z);
    if (y - ground < 0.03) return null;
    let best: Cling | null = null;
    let near = Infinity;
    for (const whole of s.colliders.near(x, z, radius + 0.15)) {
        if (!CLING_KINDS.has(whole.kind) || whole.soft || y < whole.y0) continue;
        // (A drawn trunk where it is at this height: its lean and taper, `colliderAt`.)
        const c = colliderAt(whole, y);
        const d = colliderDistance(c, x, z);
        const top = topHere(s, c, x, z);
        if (top !== null && Math.abs(y - top) < 0.25) {
            // On its top.
            return {on: "top", id: c.id, x, y: top + CLING_SKIN, z, nx: 0, ny: 1, nz: 0, hx: Math.sin(yaw), hy: 0, hz: Math.cos(yaw), from: null, turn: 0};
        }
        if (Math.abs(d) > radius + 0.15 || Math.abs(d) >= near) continue;
        const f = nearestOnCollider(c, x, z);
        const fx = f.x + f.nx * CLING_SKIN;
        const fz = f.z + f.nz * CLING_SKIN;
        if (y > faceTop(s, c, fx, fz, f.nx, f.nz)) continue;
        near = Math.abs(d);
        best = {on: "face", id: c.id, x: fx, y, z: fz, nx: f.nx, ny: 0, nz: f.nz, hx: 0, hy: 1, hz: 0, from: null, turn: 0};
    }
    return best;
}

export type ClingStep = {cling: Cling | null; /** Off it onto the ground here (when `cling` is null). */ off?: {x: number; z: number; y: number}};

/**
 * One step on the thing: `input` is the stick's way in the world (as on the ground: `dirX`, `dirZ` unit, `amount` 0–1),
 * `speed` its climbing pace (m/s). On a face the push into it is up, away from it down, across it along it; on a top, the
 * stick's way over it as on the ground.
 */
export function clingStep(s: ClingSurfaces, cling: Cling, input: ClingInput, speed: number, dt: number): ClingStep {
    const c = s.colliders.list.find((q) => q.id === cling.id) ?? null;
    if (!c) return {cling: null, off: {x: cling.x + cling.nx * 0.05, z: cling.z + cling.nz * 0.05, y: s.ground(cling.x, cling.z)}};
    const turn = Math.max(cling.turn - dt, 0);
    const step = speed * Math.min(input.amount, 1) * dt;
    if (cling.on === "face") {
        // The stick on the face: into it is up, out of it down; across it along it.
        const up = -(input.dirX * cling.nx + input.dirZ * cling.nz);
        const ax = -cling.nz;
        const az = cling.nx;
        const side = input.dirX * ax + input.dirZ * az;
        const len = Math.hypot(up, side);
        if (input.amount < 0.05 || len < 1e-3) return {cling: {...cling, turn, from: turn > 0 ? cling.from : null}};
        const du = (up / len) * step;
        const ds = (side / len) * step;
        // Along the face, then back onto it (round a corner of the building: onto the next wall's face; up a drawn trunk,
        // onto its bark at the new height, `colliderAt`).
        const f = nearestOnCollider(colliderAt(c, cling.y + du), cling.x + ax * ds - cling.nx * 0.02, cling.z + az * ds - cling.nz * 0.02);
        const x = f.x + f.nx * CLING_SKIN;
        const z = f.z + f.nz * CLING_SKIN;
        const ground = s.ground(x, z);
        let y = cling.y + du;
        const hx = ax * (side / len);
        const hz = az * (side / len);
        const hy = up / len;
        const hl = Math.hypot(hx, hy, hz) || 1;
        // Down to its foot: off onto the ground, facing away from the wall.
        if (y <= ground + FOOT && du < 0) return {cling: null, off: {x: x + f.nx * 0.03, z: z + f.nz * 0.03, y: ground}};
        y = Math.max(y, ground + 0.01);
        const top = faceTop(s, c, x, z, f.nx, f.nz);
        if (y >= top && du > 0) {
            // Over the top edge: onto the top just inside it, its body turned onto it, heading on in.
            const ix = x - f.nx * 0.05;
            const iz = z - f.nz * 0.05;
            const h = topHere(s, c, ix, iz) ?? top;
            return {cling: {on: "top", id: c.id, x: ix, y: h + CLING_SKIN, z: iz, nx: 0, ny: 1, nz: 0, hx: -f.nx, hy: 0, hz: -f.nz, from: {nx: f.nx, ny: 0, nz: f.nz}, turn: CLING_TURN_S}};
        }
        const turned = f.nx * cling.nx + f.nz * cling.nz < 0.999;
        return {cling: {...cling, x, y, z, nx: f.nx, ny: 0, nz: f.nz, hx: hx / hl, hy: hy / hl, hz: hz / hl, from: turned ? {nx: cling.nx, ny: 0, nz: cling.nz} : turn > 0 ? cling.from : null, turn: turned ? Math.max(turn, CLING_TURN_S * 0.5) : turn}};
    }
    // On the top: over it as on the ground.
    if (input.amount < 0.05) return {cling: {...cling, turn, from: turn > 0 ? cling.from : null}};
    const x = cling.x + input.dirX * step;
    const z = cling.z + input.dirZ * step;
    const h = topHere(s, c, x, z);
    if (h === null) {
        // Off the edge: head first down the face it comes to.
        const f = nearestOnCollider(c, x, z);
        const fx = f.x + f.nx * CLING_SKIN;
        const fz = f.z + f.nz * CLING_SKIN;
        const y = Math.min(cling.y, faceTop(s, c, fx, fz, f.nx, f.nz)) - 0.02;
        return {cling: {on: "face", id: c.id, x: fx, y, z: fz, nx: f.nx, ny: 0, nz: f.nz, hx: 0, hy: -1, hz: 0, from: {nx: cling.nx, ny: cling.ny, nz: cling.nz}, turn: CLING_TURN_S}};
    }
    // A sheer rise or drop (a tower's side, a lower roof's edge): it stops there.
    if (Math.abs(h + CLING_SKIN - cling.y) > Math.max(SHEER, step * 4)) return {cling: {...cling, turn, from: turn > 0 ? cling.from : null}};
    // The top's slope (a roof's pitch): its normal from the drawn top round it.
    const e = 0.08;
    const gx = ((topHere(s, c, x + e, z) ?? h) - (topHere(s, c, x - e, z) ?? h)) / (2 * e);
    const gz = ((topHere(s, c, x, z + e) ?? h) - (topHere(s, c, x, z - e) ?? h)) / (2 * e);
    const nl = Math.hypot(gx, 1, gz);
    const nx = -gx / nl;
    const ny = 1 / nl;
    const nz = -gz / nl;
    // Heading: the stick's way laid onto the slope.
    const hy = input.dirX * gx + input.dirZ * gz;
    const hl = Math.hypot(input.dirX, hy, input.dirZ) || 1;
    return {cling: {...cling, x, y: h + CLING_SKIN, z, nx, ny, nz, hx: input.dirX / hl, hy: hy / hl, hz: input.dirZ / hl, turn, from: turn > 0 ? cling.from : null}};
}

/** The body's frame now: its up (eased from the last surface's over the turn) and its heading laid onto it. */
export function clingFrame(cling: Cling): {x: number; y: number; z: number; nx: number; ny: number; nz: number; tx: number; ty: number; tz: number} {
    let nx = cling.nx;
    let ny = cling.ny;
    let nz = cling.nz;
    if (cling.from && cling.turn > 0) {
        const u = 1 - cling.turn / CLING_TURN_S;
        const k = u * u * (3 - 2 * u);
        nx = cling.from.nx + (nx - cling.from.nx) * k;
        ny = cling.from.ny + (ny - cling.from.ny) * k;
        nz = cling.from.nz + (nz - cling.from.nz) * k;
        const l = Math.hypot(nx, ny, nz) || 1;
        nx /= l;
        ny /= l;
        nz /= l;
    }
    const d = cling.hx * nx + cling.hy * ny + cling.hz * nz;
    let tx = cling.hx - nx * d;
    let ty = cling.hy - ny * d;
    let tz = cling.hz - nz * d;
    let l = Math.hypot(tx, ty, tz);
    if (l < 1e-4) {
        tx = -nz;
        ty = 0;
        tz = nx;
        l = Math.hypot(tx, tz) || 1;
    }
    return {x: cling.x, y: cling.y, z: cling.z, nx, ny, nz, tx: tx / l, ty: ty / l, tz: tz / l};
}

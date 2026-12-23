/**
 * The collisions' last word on where an animal stands (motion pass L5), after its schedule (and recipe, and
 * liveliness) put it somewhere: pure functions of its pose, its body, the world's solid things and its neighbours'
 * poses at the same moment, so every viewer sees the same.
 *
 * 1. `pushOut`: a body standing in something solid (a stay spot by a rock whose foot is too close for a crocodile, a
 *    hamlet spot beside a trough) is moved out of it, the shortest way, until it only touches. Paths are already clear
 *    (`behaviour-nav.ts`); this is for where things stand.
 * 2. `separation`: two bodies overlapping each other (two grazers on one patch, a herd member and its neighbour) are
 *    eased apart, each by its share of the overlap (the smaller moves more), from both poses as the schedule gives them:
 *    one step, symmetric, so it never depends on who was worked out first. A recipe's pair (a predator reaching its
 *    prey, two rivals in a contest) may touch; a sleeping huddle of one group (`sleep.ts` huddle, pile, cluster, row)
 *    lies together as the sleep lane laid it.
 * 3. `clipMove`: that easing never carries a body into anything solid: it stops where it would touch (so never through
 *    a fence to its far side).
 */

import {bodyMeets, colliderDistance, ofHost, spansCollider, type Collider, type ColliderSet} from "@/ark-scene/collide/colliders";

export type ResolveBody = {
    id: string;
    /** Half its width (m), half its spine (m), its height (m): `bodies.ts`. */
    radius: number;
    half: number;
    height: number;
    /** Its group (its leader's id) and whether its kind sleeps together (huddled, piled, clustered, in a row). */
    group?: string | null;
    huddles?: boolean;
    /**
     * The steepest ground a push may move it onto (rise over run; a walker's: twice what its walk takes, the cliff
     * measure of `ark-collide/metrics.ts`). Absent: no limit (a flyer, a swimmer, a climber).
     */
    maxSlope?: number;
};

export type ResolvePose = {
    x: number;
    y: number;
    z: number;
    yaw: number;
    aloft: boolean;
    /** Asleep (a huddle lies together). */
    asleep?: boolean;
    /** The animal its recipe pairs it with now (they may touch). */
    partner?: string | null;
    /** The surface points it is on (`attach.ts`): what each is on is its surface, not something it stands in. */
    attached?: ReadonlyArray<{x: number; z: number; r?: number; host?: string}> | null;
    /** Held where it is (perched up on a branch or a rock's top: moving it would leave it in the air); others move round it. */
    fixed?: boolean;
    /**
     * At its spot, not on its way (resting, grazing, asleep): it gives way a fifth as much as one walking past it (decision
     * 204: a seal at rest slid aside, backwards, as one swam by; the one moving goes round).
     */
    still?: boolean;
};

/**
 * Where a penned animal's middle may stand (lane PENKEEP, 2026-11-24): its pen's turned box, its margin in from the rails
 * (`islands/town/placement.ts` penMarginOf, zooMargin), world frame. The collisions keep every pose and every push inside
 * it and the scene's bound (`keepInPen`) holds to the same box and the same body, so the bound finds the collisions'
 * answer already kept and leaves it (a paddock's horses pushed apart past the inset were pulled back onto one line by the
 * bound, inside each other for a minute; the bound's 1.65 m circle round a horse flipped it 5 m across a trough).
 */
export type KeepBox = {x: number; z: number; cos: number; sin: number; hx: number; hz: number; margin: number};

/**
 * How far past its keep box a body wedged between it and something solid in the pen may stand (m): a horse turning
 * between a paddock's trough and the inset by its rails (0.87 m between them; a horse across them needs 1.21 m each
 * side) is moved out of the trough toward the rails by the overlap, instead of jumping round the trough's end (0.77 m
 * in a frame). As far as its body's own reach leaves of the margin, 5 cm short, and at least KEEP_GIVE: the rails are
 * solid to its body as well (`islands/town/colliders.ts`), so it never stands in them; only the margin's spare (a head
 * put down, `penMarginOf`) is given up, and only while it is wedged.
 */
export const KEEP_GIVE = 0.25;

/** The give (m) for this body in this keep box (`KEEP_GIVE`), whichever way it faces. */
export function keepGive(k: KeepBox, body: {half: number; radius: number}): number {
    return Math.min(Math.max(KEEP_GIVE, k.margin - body.half - body.radius - 0.05), k.margin);
}

/**
 * The give along each of the box's own axes for this body facing `yaw` (`keepGive`): the margin less how far its body
 * reaches that way as it faces, 5 cm short. Lane ELEPHANTS: a giraffe walking along its paddock's side, between a rock
 * and the box's edge (0.2 m between them, its body 0.54 m to each side), took the give its full length would need
 * facing the rails (0.30 m) and stayed wedged. The ring search round it then swapped sides as it turned, 3–5 m in a
 * frame. Lengthwise along the rails it reaches only its width that way. The same for the collisions and the scene's bound.
 */
export function keepGrow(k: KeepBox, body: {half: number; radius: number}, yaw: number): {x: number; z: number} {
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const alongX = Math.abs(fx * k.cos + fz * k.sin);
    const alongZ = Math.abs(-fx * k.sin + fz * k.cos);
    const give = (along: number) => Math.min(Math.max(KEEP_GIVE, k.margin - body.half * along - body.radius - 0.05), k.margin);
    return {x: give(alongX), z: give(alongZ)};
}

/** A pen's keep box: `pen` (its middle, size and turn, in the frame `ox`, `oz` is the world's origin in), `margin` in from its rails. */
export function keepBoxOf(pen: {x: number; z: number; w: number; d: number; rot: number}, margin: number, ox = 0, oz = 0): KeepBox {
    return {x: ox + pen.x, z: oz + pen.z, cos: Math.cos(pen.rot), sin: Math.sin(pen.rot), hx: Math.max(pen.w / 2 - margin, 0), hz: Math.max(pen.d / 2 - margin, 0), margin: Math.max(margin, 0)};
}

/** The nearest point of a keep box (grown by `grow`) to (x, z) (itself when inside). */
export function intoKeep(k: KeepBox, x: number, z: number, grow: number | {x: number; z: number} = 0): {x: number; z: number} {
    const dx = x - k.x;
    const dz = z - k.z;
    const lx = dx * k.cos + dz * k.sin;
    const lz = -dx * k.sin + dz * k.cos;
    const hx = k.hx + (typeof grow === "number" ? grow : grow.x);
    const hz = k.hz + (typeof grow === "number" ? grow : grow.z);
    if (Math.abs(lx) <= hx && Math.abs(lz) <= hz) return {x, z};
    const qx = Math.min(Math.max(lx, -hx), hx);
    const qz = Math.min(Math.max(lz, -hz), hz);
    return {x: k.x + qx * k.cos - qz * k.sin, z: k.z + qx * k.sin + qz * k.cos};
}

/** Whether (x, z) is inside a keep box (grown by `grow`; a millimetre's give). */
export function inKeep(k: KeepBox, x: number, z: number, grow: number | {x: number; z: number} = 0): boolean {
    const dx = x - k.x;
    const dz = z - k.z;
    const gx = typeof grow === "number" ? grow : grow.x;
    const gz = typeof grow === "number" ? grow : grow.z;
    return Math.abs(dx * k.cos + dz * k.sin) <= k.hx + gx + 1e-3 && Math.abs(-dx * k.sin + dz * k.cos) <= k.hz + gz + 1e-3;
}

/** Whether its body, as it faces at (x, z), stands in nothing solid (what `pushOut` would leave where it is). */
export function bodyClear(set: ColliderSet, body: ResolveBody, pose: ResolvePose, x: number, z: number): boolean {
    return !deepest(set, body, x, z, pose.y, pose.yaw, pose.attached, pose.fixed);
}

/** How much more a still body holds its place against one on its way (decision 204). */
export const STILL_WEIGHT = 4;

/** Touching is not overlapping: what is left of an overlap after the easing (m, as a share of the smaller radius). */
export const SEPARATION_SLACK = 0.1;
/** A recipe's pair may come this close (a share of their radii summed): a predator reaches its prey. */
export const PARTNER_CONTACT = 0.6;

function exempt(c: Collider, attached: ResolvePose["attached"], fixed?: boolean): boolean {
    // (Perched up in a tree: among its own branches, the trunk beside it is the tree it is in.)
    if (fixed && c.kind === "trunk") return true;
    if (!attached) return false;
    for (const q of attached) if (ofHost(c, q.host) || colliderDistance(c, q.x, q.z) < (q.r ?? 0.15)) return true;
    return false;
}

/** Points along a body's spine (middle first), at most its radius apart. */
function spinePoints(body: ResolveBody, x: number, z: number, yaw: number): Array<[number, number]> {
    if (body.half < 1e-3) return [[x, z]];
    const n = Math.min(Math.ceil(body.half / Math.max(body.radius, 0.02)), 4);
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const out: Array<[number, number]> = [[x, z]];
    for (let k = 1; k <= n; k++) {
        const d = (body.half * k) / n;
        out.push([x + fx * d, z + fz * d], [x - fx * d, z - fz * d]);
    }
    return out;
}

const scratch: Collider[] = [];

/** The deepest overlap of a body with something solid it meets (its capsule, its height), its spine point and the outward way. */
function deepest(set: ColliderSet, body: ResolveBody, x: number, z: number, y: number, yaw: number, attached: ResolvePose["attached"], fixed?: boolean): {depth: number; nx: number; nz: number} | null {
    let best: {depth: number; nx: number; nz: number} | null = null;
    // (Nothing solid within its whole reach: clear, from one look round its middle.)
    if (set.distance(x, z, body.half + body.radius + 0.05) >= body.half + body.radius + 0.01) return null;
    for (const [px, pz] of spinePoints(body, x, z, yaw)) {
        for (const c of set.near(px, pz, body.radius + 0.01, scratch)) {
            if (c.soft || !bodyMeets(c, body.radius) || !spansCollider(c, y, body.height) || exempt(c, attached, fixed)) continue;
            const d = colliderDistance(c, px, pz);
            const depth = body.radius - d;
            if (depth <= 0.002 || (best && depth <= best.depth)) continue;
            // Outward: the distance's own gradient (a circle's radius, a box's face, a fence's side).
            const e = 0.01;
            let gx = colliderDistance(c, px + e, pz) - colliderDistance(c, px - e, pz);
            let gz = colliderDistance(c, px, pz + e) - colliderDistance(c, px, pz - e);
            const l = Math.hypot(gx, gz);
            if (l < 1e-6) {
                gx = px - c.cx;
                gz = pz - c.cz;
            }
            const m = Math.hypot(gx, gz) || 1;
            best = {depth, nx: gx / m, nz: gz / m};
        }
    }
    return best;
}

/**
 * `!deepest(...)` for many places within `far` of one point (NIGHT-5: a wedged one's ring search asks thousands of times
 * a frame while it moves, 145 to 195 ms of a frame on /ark). What it could meet at all (its kind, gap, height and what it
 * is on: the same wherever it stands) is worked out once; each place is then measured against those near it alone. The
 * same answer to the bit: something met is within its radius, so within the whole reach `deepest` looks round first. That
 * needs a true distance, which a flared trunk's foot need not be: one of those met is measured from the middle too, as
 * `deepest`'s first look does, and asked of `deepest` itself where that look would not see it. (Those last: dearest.)
 */
function clearRound(set: ColliderSet, body: ResolveBody, pose: ResolvePose, cx: number, cz: number, far: number): (x: number, z: number) => boolean {
    const whole = body.half + body.radius;
    const flared = (c: Collider) => c.shape === "circle" && Boolean(c.cone?.flare);
    const solid = set
        .near(cx, cz, far + whole + 0.05)
        .filter((c) => !c.soft && bodyMeets(c, body.radius) && spansCollider(c, pose.y, body.height) && !exempt(c, pose.attached, pose.fixed))
        .sort((a, b) => Number(flared(a)) - Number(flared(b)));
    const spine = spinePoints(body, 0, 0, pose.yaw);
    return (x, z) => {
        for (const c of solid) {
            const reach = c.reach + body.radius;
            for (const [ox, oz] of spine) {
                const px = x + ox;
                const pz = z + oz;
                if (Math.abs(px - c.cx) > reach || Math.abs(pz - c.cz) > reach || body.radius - colliderDistance(c, px, pz) <= 0.002) continue;
                if (!flared(c)) return false;
                const seen = c.reach + whole;
                if (Math.abs(x - c.cx) <= seen && Math.abs(z - c.cz) <= seen && colliderDistance(c, x, z) < whole + 0.01) return false;
                return !deepest(set, body, x, z, pose.y, pose.yaw, pose.attached, pose.fixed);
            }
        }
        return true;
    };
}

/**
 * Out of anything solid it stands in, until it only touches: a few steps along the deepest overlap's outward way; wedged
 * (between two trunks, a fence and a wall), the nearest point round it where its body is clear, searched outwards in
 * rings (the same for every caller), out to 3 m or its own length and a metre, whichever is more (a true-size whale's
 * tail by a rock in the shallows). Nowhere within that: as the steps left it.
 */
export function pushOut(set: ColliderSet, body: ResolveBody, pose: ResolvePose, keep?: KeepBox | null): {x: number; z: number; moved: number} {
    let x = pose.x;
    let z = pose.z;
    if (pose.fixed) return {x, z, moved: 0};
    // (Penned: inside its keep box first, and every step and the ring search's answer inside it too.)
    if (keep) ({x, z} = intoKeep(keep, x, z));
    const sx = x;
    const sz = z;
    // (Aloft too: only what its height reaches into, a trunk below the crown on a low flight, a barn's wall.)
    let stuck = false;
    for (let step = 0; step < 6; step++) {
        const hit = deepest(set, body, x, z, pose.y, pose.yaw, pose.attached, pose.fixed);
        if (!hit) {
            stuck = false;
            break;
        }
        stuck = true;
        x += hit.nx * (hit.depth + 0.003);
        z += hit.nz * (hit.depth + 0.003);
        if (keep) ({x, z} = intoKeep(keep, x, z));
    }
    // (Wedged between its keep box and something solid: out of it by the overlap, up to KEEP_GIVE past the box.)
    const give = keep ? keepGrow(keep, body, pose.yaw) : null;
    if (stuck && keep && give) {
        let wx = x;
        let wz = z;
        for (let step = 0; step < 6; step++) {
            const hit = deepest(set, body, wx, wz, pose.y, pose.yaw, pose.attached, pose.fixed);
            if (!hit) return {x: wx, z: wz, moved: Math.hypot(wx - pose.x, wz - pose.z)};
            ({x: wx, z: wz} = intoKeep(keep, wx + hit.nx * (hit.depth + 0.003), wz + hit.nz * (hit.depth + 0.003), give));
        }
    }
    if (stuck && deepest(set, body, x, z, pose.y, pose.yaw, pose.attached, pose.fixed)) {
        const step = Math.max(body.radius * 0.5, 0.05);
        const most = Math.max(3, 2 * body.half + body.radius + 1);
        const clear = clearRound(set, body, pose, sx, sz, most + step);
        for (let ring = 1; ring * step <= most; ring++) {
            const d = ring * step;
            const n = Math.max(8, Math.ceil((Math.PI * 2 * d) / step));
            for (let k = 0; k < n; k++) {
                const a = (k / n) * Math.PI * 2;
                const px = sx + Math.sin(a) * d;
                const pz = sz + Math.cos(a) * d;
                if (keep && !inKeep(keep, px, pz)) continue;
                if (clear(px, pz)) return {x: px, z: pz, moved: Math.hypot(px - pose.x, pz - pose.z)};
            }
        }
    }
    return {x, z, moved: Math.hypot(x - pose.x, z - pose.z)};
}

/** The way out of the solid thing that stops a move at (x, z) (its outward normal there), or null. */
function blockerNormal(set: ColliderSet, body: ResolveBody, x: number, z: number, pose: ResolvePose): {nx: number; nz: number} | null {
    const hit = deepest(set, body, x, z, pose.y, pose.yaw, pose.attached, pose.fixed);
    return hit ? {nx: hit.nx, nz: hit.nz} : null;
}

/**
 * From a (clear) to b, as far as its body gets before it would touch something solid it meets; stopped by something, the
 * rest of the move slides along it (its part along the thing's face), as far as that goes in turn.
 */
export function clipMove(set: ColliderSet, body: ResolveBody, from: {x: number; z: number}, to: {x: number; z: number}, pose: ResolvePose, slide = true, keep?: KeepBox | null): {x: number; z: number} {
    const length = Math.hypot(to.x - from.x, to.z - from.z);
    if (length < 1e-4) return {x: to.x, z: to.z};
    // (Sampled at a quarter of its radius: an easing is a fraction of a body; the last clear sample is kept.)
    const steps = Math.min(Math.ceil(length / Math.max(body.radius * 0.25, 0.01)), 24);
    let x = from.x;
    let z = from.z;
    const grow = keep && !inKeep(keep, from.x, from.z) ? keepGrow(keep, body, pose.yaw) : 0;
    for (let s = 1; s <= steps; s++) {
        const t = s / steps;
        let px = from.x + (to.x - from.x) * t;
        let pz = from.z + (to.z - from.z) * t;
        // (Penned: the way taken inside its keep box, along the inset where the move would leave it; from a place in its
        // give, wedged by the inset against something (`pushOut`), within that give: clamped back onto the inset, a
        // giraffe beside a rock stood in the rock, its push dropped for a frame, 1.1 m.)
        if (keep) ({x: px, z: pz} = intoKeep(keep, px, pz, grow));
        const normal = blockerNormal(set, body, px, pz, pose);
        if (normal) {
            if (!slide) break;
            // The rest, along the face.
            const rx = to.x - x;
            const rz = to.z - z;
            const into = rx * normal.nx + rz * normal.nz;
            if (into >= 0) break;
            return clipMove(set, body, {x, z}, {x: x + rx - normal.nx * into, z: z + rz - normal.nz * into}, pose, false, keep);
        }
        x = px;
        z = pz;
    }
    return {x, z};
}

/**
 * `clipMove` for a penned body (lane PENKEEP): every step of the move, and of its slide along what stops it, inside its
 * keep box (a slide along a trough's face ran out past the inset by the rails; put back, it was in the trough, so the
 * push was dropped for a few frames and then made all at once, 0.77 m in a frame).
 */
export function clipKept(set: ColliderSet, body: ResolveBody, from: {x: number; z: number}, to: {x: number; z: number}, pose: ResolvePose, keep: KeepBox | null | undefined): {x: number; z: number} {
    return clipMove(set, body, from, to, pose, true, keep);
}

/** The closest points of two segments (2D) and their distance. */
function closest(ax: number, az: number, bx: number, bz: number, cx: number, cz: number, dx: number, dz: number): {px: number; pz: number; qx: number; qz: number; d: number} {
    const ux = bx - ax;
    const uz = bz - az;
    const vx = dx - cx;
    const vz = dz - cz;
    const wx = ax - cx;
    const wz = az - cz;
    const a = ux * ux + uz * uz;
    const b = ux * vx + uz * vz;
    const c = vx * vx + vz * vz;
    const d = ux * wx + uz * wz;
    const e = vx * wx + vz * wz;
    const den = a * c - b * b;
    let s = 0;
    let t = 0;
    if (a < 1e-9 && c < 1e-9) {
        s = 0;
        t = 0;
    } else if (a < 1e-9) {
        t = Math.min(Math.max(e / c, 0), 1);
    } else if (c < 1e-9) {
        s = Math.min(Math.max(-d / a, 0), 1);
    } else {
        s = den > 1e-9 ? Math.min(Math.max((b * e - c * d) / den, 0), 1) : 0;
        t = (b * s + e) / c;
        if (t < 0) {
            t = 0;
            s = Math.min(Math.max(-d / a, 0), 1);
        } else if (t > 1) {
            t = 1;
            s = Math.min(Math.max((b - d) / a, 0), 1);
        }
    }
    const px = ax + ux * s;
    const pz = az + uz * s;
    const qx = cx + vx * t;
    const qz = cz + vz * t;
    return {px, pz, qx, qz, d: Math.hypot(px - qx, pz - qz)};
}

/** A stable direction for two bodies whose spines meet exactly: from the pair's ids. */
function pairAngle(a: string, b: string): number {
    let h = 2166136261;
    const text = a < b ? `${a}|${b}` : `${b}|${a}`;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
    return ((h >>> 0) / 4294967296) * Math.PI * 2 * (a < b ? 1 : -1);
}

/** How deep two bodies overlap now (m, 0 if they don't), and the way that eases `a` out of `b`. */
export function overlapOf(a: ResolveBody, pa: ResolvePose, b: ResolveBody, pb: ResolvePose): {depth: number; nx: number; nz: number} {
    if (pa.aloft !== pb.aloft) return {depth: 0, nx: 0, nz: 0};
    // (Within each other's height: a bird on a branch over a deer is clear of it.)
    if (pa.y + a.height <= pb.y || pb.y + b.height <= pa.y) return {depth: 0, nx: 0, nz: 0};
    const reach = a.half + a.radius + b.half + b.radius;
    if (Math.abs(pa.x - pb.x) > reach || Math.abs(pa.z - pb.z) > reach) return {depth: 0, nx: 0, nz: 0};
    const fa = {x: Math.sin(pa.yaw) * a.half, z: Math.cos(pa.yaw) * a.half};
    const fb = {x: Math.sin(pb.yaw) * b.half, z: Math.cos(pb.yaw) * b.half};
    const c = closest(pa.x - fa.x, pa.z - fa.z, pa.x + fa.x, pa.z + fa.z, pb.x - fb.x, pb.z - fb.z, pb.x + fb.x, pb.z + fb.z);
    const depth = a.radius + b.radius - c.d;
    if (depth <= 0) return {depth: 0, nx: 0, nz: 0};
    let nx = c.px - c.qx;
    let nz = c.pz - c.qz;
    let l = Math.hypot(nx, nz);
    // (Spines crossing: from middle to middle, else the pair's own seeded way.)
    if (l < 0.25 * Math.min(a.radius, b.radius)) {
        nx = pa.x - pb.x;
        nz = pa.z - pb.z;
        l = Math.hypot(nx, nz);
        if (l < 1e-3) {
            const angle = pairAngle(a.id, b.id);
            nx = Math.sin(angle);
            nz = Math.cos(angle);
            l = 1;
        }
    }
    return {depth, nx: nx / l, nz: nz / l};
}

/** How much of an overlap two bodies may keep (m): touching, a recipe's pair closer, a sleeping huddle as it lies. */
export function allowedOverlap(a: ResolveBody, pa: ResolvePose, b: ResolveBody, pb: ResolvePose): number {
    if (pa.partner === b.id || pb.partner === a.id) return (a.radius + b.radius) * PARTNER_CONTACT;
    if (pa.asleep && pb.asleep && a.huddles && b.huddles && a.group && a.group === b.group) return Infinity;
    return SEPARATION_SLACK * Math.min(a.radius, b.radius);
}

/**
 * The easing of a body away from its neighbours now (m): each overlap beyond what they may keep, its share of it (the
 * smaller body moves more: shares by radius squared), summed in the neighbours' id order (so the sum is the same bits
 * however they were found).
 */
export function separation(a: ResolveBody, pa: ResolvePose, neighbours: ReadonlyArray<{body: ResolveBody; pose: ResolvePose}>): {dx: number; dz: number} {
    let dx = 0;
    let dz = 0;
    const ordered = neighbours.length > 1 ? [...neighbours].sort((p, q) => (p.body.id < q.body.id ? -1 : p.body.id > q.body.id ? 1 : 0)) : neighbours;
    for (const {body: b, pose: pb} of ordered) {
        if (b.id === a.id) continue;
        const o = overlapOf(a, pa, b, pb);
        if (o.depth <= 0) continue;
        const excess = o.depth - allowedOverlap(a, pa, b, pb);
        if (excess <= 0) continue;
        // (Its share of the push: the other's weight over both, a body's weight its width squared, a still one's more.)
        const wa = a.radius * a.radius * (pa.still ? STILL_WEIGHT : 1);
        const wb = b.radius * b.radius * (pb.still ? STILL_WEIGHT : 1);
        const share = pb.fixed ? 1 : wb / (wa + wb);
        dx += o.nx * excess * share;
        dz += o.nz * excess * share;
    }
    return {dx, dz};
}

/**
 * How many easing rounds a cluster of touching animals gets. (8, 2026-11-17: with 4, a herd or a flock packed three or
 * more deep on one patch stopped part way, each round's pushes undoing some of the last; two kinds homed on one patch
 * then stood in each other all day, a third of the bigger island's overlaps.)
 */
export const SEPARATION_ROUNDS = 8;

/**
 * How the push between touching animals follows time (decision 204): worked out at every SEPARATION_EASE seconds of the
 * shared clock (each animal's push there, from everyone's poses then) and eased between the two either side of now, so
 * a push never jumps from one moment to the next (a cluster forming or breaking moved a lion 20 cm in a frame: a step
 * the default view's measure read as a walk, 4.1 turns a minute and 3.9% backwards with the layer, 0.2 without). Pure
 * in the moment: every viewer eases the same pushes the same way. A slow push turns no body: a resting animal is nudged
 * as it faces; a walker's way bends by its push's slow drift, a few degrees off its heading at most.
 */
// (0.5, lane TOWNOVERLAP 2026-11-24: at 4, one that walked into another just after a moment had no push until the next
// and was eased out over the one after: a horse stood inside a grazing donkey for 3.2 s, the town's paddocks' horses in
// each other. Eased over half a second the push still never steps more than a few centimetres a frame:
// `ark-collide-between-moments.test.ts`.)
export const SEPARATION_EASE = 0.5;

/** The moments either side of `epoch` the push is worked out at, and how far between them (0-1, smoothstepped). */
export function separationMoments(epoch: number): {q0: number; q1: number; s: number} {
    const q0 = Math.floor(epoch / SEPARATION_EASE) * SEPARATION_EASE;
    const u = Math.min(Math.max((epoch - q0) / SEPARATION_EASE, 0), 1);
    return {q0, q1: q0 + SEPARATION_EASE, s: u * u * (3 - 2 * u)};
}

/** Two bodies close enough to be in one cluster (touching or nearly: a round's easing could bring them together). */
export function inContact(a: ResolveBody, pa: ResolvePose, b: ResolveBody, pb: ResolvePose): boolean {
    if (pa.aloft !== pb.aloft) return false;
    const reach = a.half + a.radius + b.half + b.radius;
    if (Math.abs(pa.x - pb.x) > reach || Math.abs(pa.z - pb.z) > reach) return false;
    return overlapOf(a, pa, b, pb).depth > allowedOverlap(a, pa, b, pb) * 0.5 - 0.02;
}

/**
 * A cluster of touching animals eased apart together (each already out of anything solid): `SEPARATION_ROUNDS` rounds,
 * each from everyone's place after the round before (so a herd packed on one patch spreads, not just the pairs), each
 * move clipped to (and slid along) anything solid. Members in id order; the same answer for every viewer that has the
 * same cluster. Returns each member's place, in the members' order.
 */
export function separateCluster(set: ColliderSet | null, members: ReadonlyArray<{body: ResolveBody; pose: ResolvePose; keep?: KeepBox | null}>, slopeAt?: (x: number, z: number) => number): Array<{x: number; z: number}> {
    const order = members.map((_, i) => i).sort((i, j) => (members[i].body.id < members[j].body.id ? -1 : members[i].body.id > members[j].body.id ? 1 : 0));
    let at = members.map((m) => ({x: m.pose.x, z: m.pose.z}));
    if (members.length < 2) return at;
    for (let round = 0; round < SEPARATION_ROUNDS; round++) {
        const now = members.map((m, i) => ({body: m.body, pose: {...m.pose, x: at[i].x, z: at[i].z}}));
        const next = at.slice();
        let moved = false;
        for (const i of order) {
            if (now[i].pose.fixed) continue;
            const sep = separation(now[i].body, now[i].pose, now.filter((_, j) => j !== i));
            if (!sep.dx && !sep.dz) continue;
            moved = true;
            // (A penned one's push stays in its keep box: along the inset by the rails, never out past it for the bound to undo.)
            const keep = members[i].keep;
            const want = {x: at[i].x + sep.dx, z: at[i].z + sep.dz};
            const to = set ? clipKept(set, now[i].body, at[i], want, now[i].pose, keep) : keep ? intoKeep(keep, want.x, want.z) : want;
            // Never pushed onto a cliff's face: a push that would put a walker on ground steeper than it can stand on
            // (and steeper than where it is) is not made; the two stay touching instead (2026-11-16: two animals
            // sharing a resting spot on a ridge were eased apart onto ground rising 2.3 in 1; round 351's cliffs).
            const limit = now[i].body.maxSlope;
            if (slopeAt && limit !== undefined && !now[i].pose.aloft) {
                const steep = slopeAt(to.x, to.z);
                if (steep > limit && steep > slopeAt(at[i].x, at[i].z)) continue;
            }
            next[i] = to;
        }
        at = next;
        if (!moved) break;
    }
    return at;
}

/**
 * Where it stands, all told, for a lone body or one whose cluster is given: out of anything solid, then its cluster
 * eased apart (`separateCluster`).
 */
export function resolvePose(set: ColliderSet | null, body: ResolveBody, pose: ResolvePose, neighbours: ReadonlyArray<{body: ResolveBody; pose: ResolvePose}> | null): {x: number; z: number} {
    if (!set) return {x: pose.x, z: pose.z};
    const out = pushOut(set, body, pose);
    if (!neighbours || !neighbours.length) return {x: out.x, z: out.z};
    const placed = {...pose, x: out.x, z: out.z};
    return separateCluster(set, [{body, pose: placed}, ...neighbours])[0];
}

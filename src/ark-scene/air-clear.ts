/**
 * A flight acted out keeps out of the solid things in its way (the owner, 2026-12-03, attack-kestrel-43030-v4: "the
 * kestrel flies THROUGH a roof"). The steering mover and the scene's own flyers keep over the town's roofs, towers and
 * chimneys (`ArkWorldSampler.flightFloor`) and out of every wall, trunk and rock (the colliders, `collide/colliders.ts`);
 * an act's or a replay's flight (the fly-in, the hang, the stoop, the carry-off, a miss's pull-out, a search on the
 * wing) was a curve drawn straight through them.
 *
 * The scene wires one floor (`setAirFloor`): the same sampler and the same colliders the mover reads, no second copy.
 * Every airborne sample of a flight is then lifted over it, and the lift eased in and out at a bird's climb (`CLIMB`
 * m/s), so it rises over the roof ahead of it and comes down past it, never a jump. A sample on the ground (its feet
 * on what is drawn there: the lawn, the pavement, a roof it perches on) is where its path ends or begins and is never
 * moved; the lift eases down onto it at a stooping bird's rate (`DROP`), so a bird may come down steeply beside a
 * wall onto prey there, or onto a roof's edge.
 *
 * Pure in the floor and the samples.
 */

/** The lowest a flyer of this radius may have its feet at (x, z) (m): a roof's top and its clearance, the top of a wall, a trunk or a rock it is over; -Infinity in the open. */
export type AirFloor = ((x: number, z: number, radius: number) => number) & {
    /** The floor eased over its edges (`easedFloorAt`), where its maker can say. */
    eased?: (x: number, z: number, radius: number) => number;
};

/** How fast a lift eases in and out (m/s up), and how fast it may come down onto a sample on the ground (m/s). */
export const CLIMB = 6;
export const DROP = 14;
/** How far a drawn roof's eaves reach out past its footprint (m: `ark-control/roofs.ts` ROOF_OVER). */
const ROOF_OVER = 1;
/** How far over a drawn roof (or chimney pot) a flyer's feet keep (m). */
const ROOF_ROOM = 0.1;
/** A sample this close over the drawn ground (m) is on it. */
const ON_GROUND = 0.15;

let wired: AirFloor | null = null;

/** The scene's floor (null: none, as in a test without a world: every flight as drawn). */
export function setAirFloor(floor: AirFloor | null): void {
    wired = floor;
}

/** The wired floor at a point (-Infinity when none is wired). */
export function airFloorAt(x: number, z: number, radius: number): number {
    return wired ? wired(x, z, radius) : Number.NEGATIVE_INFINITY;
}

/** What the floor is made of: a sampler's `flightFloor` and a collider set's `near` (structurally, so this stays pure). */
type FloorSampler = {flightFloor?(x: number, z: number): number};
type FloorCollider = {y1: number; gap: number};
type FloorColliders<C extends FloorCollider> = {near(x: number, z: number, r: number, out?: C[]): C[]};

/**
 * The floor the mover's flyers keep to, from the same sources: the sampler's `flightFloor` where the point is (the
 * town's roofs, towers and chimneys with their clearance; the wild island's drawn rocks) and the top of every collider
 * whose footprint the body is over (a wall, a trunk, a rock, a fence: `distance` is `collide/colliders.ts`
 * colliderDistance, a narrower body than its gap slipping through as there), 5 cm over it; and, given `roofTop`, the
 * roofs as drawn (the mover's grids: chimney stacks and pots), `ROOF_ROOM` over them.
 */
export function airFloorOf<C extends FloorCollider>(samplerAt: (x: number, z: number) => FloorSampler | null, colliders: () => FloorColliders<C>, distance: (c: C, x: number, z: number) => number, roofTop?: (x: number, z: number) => number | null, peaksNear?: (x: number, z: number, reach: number) => ReadonlyArray<{distance: number; top: number}>): AirFloor {
    const scratch: C[] = [];
    const around: C[] = [];
    const floor: AirFloor = (x, z, radius) => {
        const sampler = samplerAt(x, z);
        let top = sampler?.flightFloor ? sampler.flightFloor(x, z) : Number.NEGATIVE_INFINITY;
        // (The roofs as drawn, the mover's `roofs.ts` grids: a chimney stack and its pots too, under the body's middle and
        // its edge each way.)
        if (roofTop) {
            for (const [dx, dz] of [[0, 0], [radius, 0], [-radius, 0], [0, radius], [0, -radius]]) {
                const h = roofTop(x + dx, z + dz);
                if (h !== null && h + ROOF_ROOM > top) top = h + ROOF_ROOM;
            }
        }
        for (const c of colliders().near(x, z, radius + 0.01, scratch)) {
            if (c.y1 + 0.05 <= top || (c.gap > 0 && radius * 2 < c.gap) || distance(c, x, z) >= radius) continue;
            top = c.y1 + 0.05;
        }
        return top;
    };
    floor.eased = (x, z, radius) => {
        let top = floor(x, z, radius);
        for (const c of colliders().near(x, z, EASE_REACH, around)) {
            if (c.gap > 0 && radius * 2 < c.gap) continue;
            const h = c.y1 + EASE_ROOM - EASE_SLOPE * Math.max(distance(c, x, z) - radius, 0);
            if (h > top) top = h;
        }
        // (And the roofs as drawn, each to its highest point: a chimney stack is climbed toward, not met.)
        if (peaksNear) {
            for (const p of peaksNear(x, z, EASE_REACH)) {
                const h = p.top + Math.max(EASE_ROOM, ROOF_ROOM) - EASE_SLOPE * Math.max(p.distance - radius - ROOF_OVER, 0);
                if (h > top) top = h;
            }
        }
        return top;
    };
    return floor;
}

/** How far round a point an eased floor looks (m), and how much it lets a solid's top fall a metre out from it (m per m). */
const EASE_REACH = 16;
const EASE_SLOPE = 0.8;
/** Over a solid's top, eased (m): at least the floor's own clearance over a roof (the sampler's 0.3 m). */
const EASE_ROOM = 0.35;

/**
 * The floor at a point eased over its edges, for a flight drawn by the point alone (a search on the wing,
 * `hunting.ts`): the floor itself, and every solid within `EASE_REACH`, its top less `EASE_SLOPE` a metre out from its
 * footprint, so a flight rises over a roof's edge as a slope of about 40 degrees instead of stepping up at it
 * (coordinator 70, v6). Never under the floor itself. Without an eased form, the floor as it is.
 */
export function easedFloorAt(x: number, z: number, radius: number, floor: AirFloor | null = wired): number {
    if (!floor) return Number.NEGATIVE_INFINITY;
    return floor.eased ? floor.eased(x, z, radius) : floor(x, z, radius);
}

export type AirSample = {x: number; y: number; z: number};

/**
 * Lifts every airborne sample (`dt` s apart) over the floor, eased (see the header); returns the most it lifted (m).
 * `ground` is the drawn ground the samples on it stand on.
 */
export function clearOfSolids(list: AirSample[], o: {radius: number; dt: number; ground: (x: number, z: number) => number; floor?: AirFloor | null}): number {
    const floor = o.floor === undefined ? wired : o.floor;
    const n = list.length;
    if (!floor || n === 0) return 0;
    const need = new Float64Array(n);
    const air = new Uint8Array(n);
    let any = false;
    for (let i = 0; i < n; i++) {
        const s = list[i];
        air[i] = s.y > o.ground(s.x, s.z) + ON_GROUND ? 1 : 0;
        if (!air[i]) continue;
        const f = floor(s.x, s.z, o.radius);
        if (f > s.y) {
            need[i] = f - s.y;
            any = true;
        }
    }
    if (!any) return 0;
    // (Eased in and out: the most any needed less what a climb at CLIMB covers in the time between.)
    const up = CLIMB * o.dt;
    const lift = Float64Array.from(need);
    for (let i = 1; i < n; i++) lift[i] = Math.max(lift[i], lift[i - 1] - up);
    for (let i = n - 2; i >= 0; i--) lift[i] = Math.max(lift[i], lift[i + 1] - up);
    // (Never moved on the ground, and come down onto it at a stoop's rate: capped by the time to the nearest sample on it.)
    const down = DROP * o.dt;
    const cap = new Float64Array(n).fill(Number.POSITIVE_INFINITY);
    for (let i = 0, last = -1; i < n; i++) {
        if (!air[i]) last = i;
        if (last >= 0) cap[i] = Math.min(cap[i], (i - last) * down);
    }
    for (let i = n - 1, next = -1; i >= 0; i--) {
        if (!air[i]) next = i;
        if (next >= 0) cap[i] = Math.min(cap[i], (next - i) * down);
    }
    let most = 0;
    for (let i = 0; i < n; i++) {
        if (!air[i]) continue;
        const l = Math.max(need[i], Math.min(lift[i], cap[i]));
        if (l <= 0) continue;
        list[i].y += l;
        most = Math.max(most, l);
    }
    return most;
}

/**
 * A carried catch goes up with its carrier: each of `carried` within `reach` (m, across) of the carrier's sample at the
 * same index, and in the air, is lifted by what the carrier was.
 */
export function liftCarried(carrier: AirSample[], before: Float64Array, carried: AirSample[], reach: number, ground: (x: number, z: number) => number): void {
    const n = Math.min(carrier.length, carried.length, before.length);
    for (let i = 0; i < n; i++) {
        const d = carrier[i].y - before[i];
        if (d <= 0) continue;
        const q = carried[i];
        if (Math.hypot(q.x - carrier[i].x, q.z - carrier[i].z) <= reach && q.y > ground(q.x, q.z) + ON_GROUND) q.y += d;
    }
}

/** Lifts a flight's hunter over the floor and its catch with it where it carries it; returns the most it lifted (m). */
export function clearFlight(pred: AirSample[], prey: AirSample[], o: {radius: number; preyLength: number; dt: number; ground: (x: number, z: number) => number; floor?: AirFloor | null}): number {
    const before = Float64Array.from(pred, (s) => s.y);
    const most = clearOfSolids(pred, o);
    if (most > 0) liftCarried(pred, before, prey, Math.max(o.radius, o.preyLength) + 0.3, o.ground);
    // (A catch that flies off on its own, a bird taking wing, keeps out of them too.)
    return Math.max(most, clearOfSolids(prey, {...o, radius: Math.max(o.preyLength * 0.4, 0.05)}));
}

/** A way in or out drawn as a function of its share done: how many points along it are looked at, and its climb (m up per m along). */
const LINE_POINTS = 48;
const LINE_CLIMB = 0.8;
const LINE_DROP = 2;

/**
 * The lift at share `e` of a way drawn as `at` (0 → 1, `length` m long) over the floor, eased as `clearOfSolids` eases
 * (here by the way along, not by time: a pose drawn from its share alone, `live-meals.ts` approachPose). An end on the
 * ground is never moved and the lift comes down onto it steeply. 0 when no floor is wired or nothing is in the way.
 */
export function lineLift(at: (e: number) => AirSample, e: number, length: number, radius: number, ground: (x: number, z: number) => number, floor: AirFloor | null = wired): number {
    if (!floor) return 0;
    const step = Math.max(length, 0.01) / (LINE_POINTS - 1);
    const onGround = (p: AirSample) => p.y <= ground(p.x, p.z) + ON_GROUND;
    const start = onGround(at(0));
    const end = onGround(at(1));
    let lift = 0;
    for (let j = 0; j < LINE_POINTS; j++) {
        const ej = j / (LINE_POINTS - 1);
        const p = at(ej);
        const need = floor(p.x, p.z, radius) - p.y;
        if (need <= 0) continue;
        lift = Math.max(lift, need - LINE_CLIMB * Math.abs(e - ej) * (LINE_POINTS - 1) * step);
    }
    const here = at(e);
    if (onGround(here)) return 0;
    const exact = floor(here.x, here.z, radius) - here.y;
    if (start) lift = Math.min(lift, LINE_DROP * e * length);
    if (end) lift = Math.min(lift, LINE_DROP * (1 - e) * length);
    return Math.max(lift, exact, 0);
}

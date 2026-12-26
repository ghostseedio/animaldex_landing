/**
 * "Watch it arrive" (lane ARRIVAL-SCENE; the owner, 2026-12-22): a person's new animal comes in to its place the way it
 * really moves, in front of a camera already waiting there: a cat walks in, a bird flies down and lands, a fish swims up.
 *
 * Its way in is one of its schedule's own trips (`behaviour-schedule.ts`), made here for the few seconds of the entrance: a
 * path from the walk (or swim) grid at its own pace, or a flight at its own cruise and landing, drawn by everything that
 * draws its ordinary day (its gait, its depth, its landing, the collisions). Nothing here names a species. It ends exactly
 * where its real schedule has it at that moment, and the real schedule then carries on. Only this page draws it; nothing
 * is sent anywhere and nobody else's Ark changes.
 *
 * It plays again its coming aboard, which really happened, and ends in its true state: one asleep now comes in too, then
 * lies down where it really sleeps (the owner, 2026-12-22; in its first two hours aboard it is up: `sleep-hours.ts`). An animal already on its way somewhere is simply watched coming
 * (`own`), and one that is housed, tiny, fixed, up a wall, in a real event, or with no clear way in has no entrance here
 * (`reason`): the scene then uses the plain one (`arrival-wait.ts`).
 *
 * Pure: the world, its schedule and the camera in, the plan out; `ArrivalEntrance` plays it through the scene's own hooks.
 */

import {ARRIVAL_WAIT_SECONDS} from "@/ark-scene/arrival-wait";
import {pathLength, type NavPoint} from "@/ark-scene/behaviour-nav";
import {groundLengthsPerSecond, groundRunFactor, swimSpeedOf, type ArkBehaviourProfile} from "@/ark-scene/behaviour-profile";
import {airLeg, airPaces, basePoseOnTrip, bodyRadiusOf, climbFoot, maxSlopeOf, TURN_RATE, type ArkDoing, type Leg, type ScheduleAnimal, type ScheduleWorld, type Spot, type Trip, type TripPose} from "@/ark-scene/behaviour-schedule";
import {bodyMeets, colliderDistance, spansCollider} from "@/ark-scene/collide/colliders";
import {inKeep} from "@/ark-scene/collide/resolve";

/** The longest it is seen coming in (s): one that would take longer (a tortoise) has the plain entrance. */
export const ENTRANCE_MOST = 6;
/** Drawn this long (s) before it comes into the picture, so its model and gait are in by then. */
export const ENTRANCE_LEAD = 0.5;
/** It stands this long (s) at its place before its own day carries on, at least. */
export const ENTRANCE_STAND = 1.4;
/** The camera waits this much further back for one that flies in, so its way down is in the picture. */
export const FLIGHT_PULL = 2.3;
/** A flight in is watched for at most this long (s). */
const FLIGHT_MOST = 4;
/** Under this true length (m) it is too small to watch walk in. */
export const ENTRANCE_TINY = 0.04;

type Point = {x: number; y: number; z: number};
export type DayPose = TripPose & {doing: ArkDoing};

export type EntranceView = {
    /** The camera, and the point it looks at. */
    eye: Point;
    target: Point;
    /** The tangents of half its height and half its width. */
    tanV: number;
    tanH: number;
};

/** Whether a body (a ball of radius `r` round a point) is wholly out of the picture. */
export function outOfView(view: EntranceView, p: Point, r: number): boolean {
    let fx = view.target.x - view.eye.x;
    let fy = view.target.y - view.eye.y;
    let fz = view.target.z - view.eye.z;
    const l = Math.hypot(fx, fy, fz) || 1;
    fx /= l;
    fy /= l;
    fz /= l;
    const side = Math.hypot(fx, fz) || 1e-6;
    // (Right and up of a level camera: right = f × y, up = right × f.)
    const rx = -fz / side;
    const rz = fx / side;
    const ux = -fy * rz;
    const uy = side;
    const uz = fy * rx;
    const dx = p.x - view.eye.x;
    const dy = p.y - view.eye.y;
    const dz = p.z - view.eye.z;
    const depth = dx * fx + dy * fy + dz * fz;
    if (depth < -r) return true;
    const across = Math.abs(dx * rx + dz * rz);
    const up = Math.abs(dx * ux + dy * uy + dz * uz);
    return across - depth * view.tanH > r * Math.hypot(1, view.tanH) || up - depth * view.tanV > r * Math.hypot(1, view.tanV);
}

export type EntranceFacts = {
    reducedMotion?: boolean;
    /** On its schedule, wired, and nothing else has it (an act, a moment, a player, a replay). */
    scheduled: boolean;
    /** Something real is happening to it now: a hunt, a meal, an order. */
    busy: boolean;
    /** In a den, a burrow, a tank or a cage, on a plant or a wall, up a tree, on a host. */
    housed: boolean;
    trueLength: number;
    insect: boolean;
    /** Its kind stays put, or creeps. */
    fixed: boolean;
};

/** Why it has no entrance of its own (the plain one is used), or null. */
export function entranceRefusal(f: EntranceFacts): string | null {
    if (f.reducedMotion) return "reduced motion";
    if (!f.scheduled) return "off its schedule";
    if (f.busy) return "a real event";
    if (f.housed) return "housed";
    if (f.fixed) return "fixed";
    if (f.insect || f.trueLength < ENTRANCE_TINY) return "tiny";
    return null;
}

export type EntranceInput = {
    world: ScheduleWorld;
    animal: ScheduleAnimal;
    profile: ArkBehaviourProfile;
    height: number;
    /** The soonest it may be seen (s, the shared clock): the camera is there by then. */
    from: number;
    /** Where its real schedule has it at a time, never changing anything. */
    real: (epoch: number) => DayPose;
    /** The camera as it will wait for it, standing at a pose. */
    viewAt: (at: TripPose) => EntranceView;
    /** How far back one that flies in is watched from (times the close look's distance), when less than `FLIGHT_PULL` is clear. */
    pull?: number;
    /** The place it perches at (its real trip's own point), so a landing is drawn on the very wood it is then on. */
    point?: (at: TripPose) => string | null;
    /** Others standing about, to go clear of. */
    others?: ReadonlyArray<{x: number; z: number; r: number}>;
};

type Way = "ground" | "water" | "air" | "climb";

/** Where a pet indoors is (`islands/town/home-rooms.ts` roomPose): it has no schedule, its room's clock moves it. */
export type RoomPose = {x: number; z: number; yaw: number; base: number; moving: boolean};

export type EntrancePlan = {
    way: Way | "own" | "room";
    /** A pet indoors: where it is on its way in (its room has it again at `endAt`). */
    room?: (epoch: number) => RoomPose;
    /** Its way in; null for one watched on its own way. */
    trip: Trip | null;
    /** When it is first drawn, when it is at its place, and when its own day has it again (s, the shared clock). */
    showAt: number;
    stopAt: number;
    endAt: number;
    /** Its place. */
    at: DayPose;
    /** How much further back than its close look the camera waits (times its distance): more sky for one coming down. */
    pull: number;
    /** The camera has further to go to where it waits (s more). */
    glide?: number;
};

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** The approach's turn off the line to the camera (degrees), best first: across the picture and a little toward it; a flight more from the front. */
const ACROSS = [60, 75, 45, 90, 105, 30, 120].flatMap((d) => [d, -d]);
const DOWN = [20, 12, 35, 50, 70].flatMap((d) => [d, -d]);

/** The moment it last comes into the picture before `until`, looking back no further than `most` s: null, seen all that while. */
function comesIn(view: EntranceView, pose: (t: number) => TripPose, until: number, most: number, r: number, height: number): number | null {
    for (let t = until; t >= until - most; t -= 0.05) {
        const p = pose(t);
        if (outOfView(view, {x: p.x, y: p.y + height / 2, z: p.z}, r)) return t;
    }
    return null;
}

/** Its way in, or why it has none. */
export function planEntrance(input: EntranceInput): EntrancePlan | {reason: string} {
    const {world, animal, profile, from, height} = input;
    const body = Math.max(animal.length * 0.55, height * 0.5);
    const watched = own(input, body);
    if (watched) return watched;
    // Where it will be standing: its real place a few seconds on, once it is still.
    let place: DayPose | null = null;
    for (const t of [3, 4.5, 6, 7.5]) {
        const p = input.real(from + t);
        if (p.moving || p.aloft) continue;
        place = p;
        break;
    }
    if (!place) return {reason: "on its way, always in the picture"};
    const ground = world.sampler.heightAt(place.x, place.z);
    const depth = world.nav.depthAt(place.x, place.z);
    const wet = depth > 0.02 && place.y <= ground + depth + 0.05;
    const flyer = (profile.move === "fly" || profile.moves.includes("fly")) && !animal.keep && !animal.room;
    const raised = !wet && place.y - ground > 0.12;
    const ways: Way[] = [];
    if (flyer) ways.push("air");
    if (!raised && place.ny >= 0.7) ways.push(wet ? "water" : "ground");
    // (Up on a rock, a wall or a tree: on foot to its foot, then up it, as its own trips go there.)
    else if (!flyer && !wet) ways.push("climb");
    if (!ways.length) return {reason: "raised"};
    const view = input.viewAt(place);
    for (const way of ways) {
        const plan = wayIn(input, way, place, way === "air" ? pulled(view, input.pull ?? FLIGHT_PULL) : view, body);
        if (plan) return plan;
    }
    return {reason: "no clear way in"};
}

/** A view from `k` times as far, along the same line. */
function pulled(view: EntranceView, k: number): EntranceView {
    const {eye, target} = view;
    return {...view, eye: {x: target.x + (eye.x - target.x) * k, y: target.y + (eye.y - target.y) * k, z: target.z + (eye.z - target.z) * k}};
}

/** One really on its way now, coming from out of the picture into it: watched as it is. */
function own(input: EntranceInput, body: number): EntrancePlan | null {
    const {from, real, height} = input;
    const first = real(from);
    if (!first.moving && !first.aloft) return null;
    for (let t = 1.5; t <= ENTRANCE_MOST; t += 0.5) {
        const at = real(from + t);
        const seen = comesIn(input.viewAt(at), real, from + t, t, body, height);
        if (seen === null) continue;
        // (The view waits for its name, then sets off after it: one that swims on meanwhile, behind its box or out of the picture, is not watched so.)
        if (!staysBy(at, real, from + t, ENTRANCE_NAMED + OWN_STAYS, input.animal.length * 0.5)) continue;
        return {way: "own", trip: null, showAt: Math.max(seen - ENTRANCE_LEAD, from), stopAt: from + t, endAt: from + t, at, pull: 1};
    }
    return null;
}

/** How long after its name one on its real way must still be about there (s): the camera is with it by then. */
const OWN_STAYS = 1.2;

function staysBy(at: Point, real: (epoch: number) => DayPose, from: number, most: number, near: number): boolean {
    for (let t = 0; t <= most; t += 0.1) {
        const p = real(from + t);
        if (Math.hypot(p.x - at.x, p.y - at.y, p.z - at.z) > near) return false;
    }
    return true;
}

function wayIn(input: EntranceInput, way: Way, place: DayPose, view: EntranceView, body: number): EntrancePlan | null {
    const {world, animal, profile, from, height} = input;
    const radius = bodyRadiusOf(animal, profile.slug);
    const slope = maxSlopeOf(animal);
    const to: Spot = {x: place.x, y: place.y, z: place.z, nx: place.nx, ny: place.ny, nz: place.nz, point: way === "air" || way === "climb" ? input.point?.(place) ?? null : null, yaw: place.yaw};
    if (way === "climb") return climbIn(input, place, to, view, body);
    const pace = way === "water" ? swimSpeedOf(profile, animal.length) : profile.creep ?? groundLengthsPerSecond(profile) * Math.max(animal.length, 0.05);
    const runs = way === "ground" ? groundRunFactor(profile) : 1;
    const paces = way === "air" ? airPaces(profile, animal.length) : null;
    const bearing = Math.atan2(view.eye.x - place.x, view.eye.z - place.z);
    // (The nearest to the way it will be facing, of the directions that read well: a small turn at the end, not a spin.)
    const headings = (paces ? DOWN : ACROSS)
        .map((d, i) => {
            const heading = bearing + (d * Math.PI) / 180;
            return {heading, cost: i * 0.12 + Math.abs(wrap(heading - place.yaw)) * (paces ? 0.2 : 0.5)};
        })
        .sort((a, b) => a.cost - b.cost);
    for (const {heading} of headings) {
        const back = {x: -Math.sin(heading), z: -Math.cos(heading)};
        let leg: Leg;
        if (paces) {
            const far = paces.cruise * (FLIGHT_MOST + 1.5) + 4;
            const start: Spot = {x: place.x + back.x * far, y: place.y, z: place.z + back.z * far, nx: 0, ny: 1, nz: 0, point: null};
            const depth = world.nav.depthAt(place.x, place.z);
            const onWater = depth > 0.02 && place.y < world.sampler.heightAt(place.x, place.z) + depth + 0.05;
            leg = airLeg(world, paces, start, to, [start, {x: (start.x + to.x) / 2, z: (start.z + to.z) / 2}, to], Math.min(paces.cruise * 1.2, 9), "fly", {run: 0, ski: onWater ? paces.skiWater : 0}, radius);
        } else {
            // Just out of the picture along that line.
            let need = 0;
            for (let d = 0.1; d < pace * runs * ENTRANCE_MOST; d += Math.max(animal.length * 0.1, 0.02)) {
                if (!outOfView(view, {x: place.x + back.x * d, y: place.y + height / 2, z: place.z + back.z * d}, body)) continue;
                need = d;
                break;
            }
            if (!need) continue;
            // (Walking when that is quick enough, else at its run: a gecko's scurry.)
            const speed = need / pace <= 3.6 || runs < 1.3 ? pace : pace * runs;
            const far = need + speed * (ENTRANCE_LEAD + 0.3);
            const a = {x: place.x + back.x * far, z: place.z + back.z * far};
            if (way === "ground" ? !world.nav.fits(a.x, a.z, radius, slope) : world.nav.depthAt(a.x, a.z) < 0.3) continue;
            const path = way === "ground" ? world.nav.path(a, to, "walk", 0.5, 300, slope, radius) : world.nav.path(a, to, "swim", 0.3, 300, undefined, radius);
            const last = path[path.length - 1];
            const length = pathLength(path);
            if (path.length < 2 || Math.hypot(last.x - to.x, last.z - to.z) > 0.01 || length > far * 1.35 || !clearWay(input, path, radius)) continue;
            const floor = world.sampler.heightAt(a.x, a.z);
            const y = way === "ground" ? floor : Math.max(floor + 0.05, place.y);
            leg = {mode: way, from: {x: a.x, y, z: a.z, nx: 0, ny: 1, nz: 0, point: null}, to, path, length, seconds: length / speed, beat: way === "water" ? "swim" : speed > pace ? "run" : "walk", look: Math.min(Math.max(Math.min(animal.length * 2.5, speed * 1.2), 0.15), 1.5)};
        }
        const trip = tripOf([leg], place.yaw, 0, ENTRANCE_STAND);
        const seen = comesIn(view, (t) => basePoseOnTrip(world, trip, t), trip.arrive, Math.min(trip.arrive, way === "air" ? FLIGHT_MOST : ENTRANCE_MOST), body, height);
        if (seen === null) continue;
        if (way === "air" && !clearFlight(world, trip, seen, radius, height, view)) continue;
        // Set on the clock: first drawn at `from`, a moment before it comes into the picture.
        const start = from - Math.max(seen - ENTRANCE_LEAD, 0);
        const set = handOver(input, [leg], start, place);
        if (!set) continue;
        return {way, trip: set, showAt: from, stopAt: set.arrive, endAt: set.end, at: place, pull: way === "air" ? input.pull ?? FLIGHT_PULL : 1};
    }
    return null;
}

/** Up to a raised place: over the ground to the foot of what it is on, then up it. Null when neither its walk nor its run is quick enough. */
function climbIn(input: EntranceInput, place: DayPose, to: Spot, view: EntranceView, body: number): EntrancePlan | null {
    const {world, animal, profile, from, height} = input;
    const foot = climbFoot(world, profile, animal, to);
    if (!foot) return null;
    const radius = bodyRadiusOf(animal, profile.slug);
    const slope = maxSlopeOf(animal);
    const walk = profile.creep ?? groundLengthsPerSecond(profile) * Math.max(animal.length, 0.05);
    const up = Math.hypot(to.x - foot.x, to.z - foot.z) + Math.abs(to.y - foot.y);
    const straight = Math.atan2(to.x - foot.x, to.z - foot.z);
    const runs = groundRunFactor(profile);
    for (const speed of runs < 1.3 ? [walk] : [walk, walk * runs]) {
        const climb: Leg = {mode: "surface", from: foot, to, path: [foot, to], length: up, seconds: up / (speed * 0.6), beat: "climb", ...(profile.surface ? {headFirst: true} : {})};
        for (const d of [0, 25, -25, 50, -50, 80, -80, 120, -120]) {
            const heading = straight + (d * Math.PI) / 180;
            // (Its walk starts out of the picture; when its climb alone already does, a short way before the foot.)
            for (const far of [Math.max(animal.length, 0.4), speed * 2.5, speed * 5]) {
                const a = {x: foot.x - Math.sin(heading) * far, z: foot.z - Math.cos(heading) * far};
                if (!world.nav.fits(a.x, a.z, radius, slope)) continue;
                const path = world.nav.path(a, foot, "walk", 0.5, 300, slope, radius);
                const last = path[path.length - 1];
                const length = pathLength(path);
                if (path.length < 2 || Math.hypot(last.x - foot.x, last.z - foot.z) > 0.01 || length > far * 1.35 || !clearWay(input, path, radius)) continue;
                const ground: Leg = {mode: "ground", from: {x: a.x, y: world.sampler.heightAt(a.x, a.z), z: a.z, nx: 0, ny: 1, nz: 0, point: null}, to: foot, path, length, seconds: length / speed, beat: speed > walk ? "run" : "walk", look: Math.min(Math.max(Math.min(animal.length * 2.5, speed * 1.2), 0.15), 1.5)};
                const legs = [ground, climb];
                const trip = tripOf(legs, place.yaw, 0, ENTRANCE_STAND);
                const seen = comesIn(view, (t) => basePoseOnTrip(world, trip, t), trip.arrive, Math.min(trip.arrive, ENTRANCE_MOST), body, height);
                if (seen === null) continue;
                const set = handOver(input, legs, from - Math.max(seen - ENTRANCE_LEAD, 0), place);
                if (set) return {way: "climb", trip: set, showAt: from, stopAt: set.arrive, endAt: set.end, at: place, pull: 1};
            }
        }
    }
    return null;
}

/**
 * The trip on the clock, up to the first moment its day can take it back with nothing to see: still at that place, and
 * turned by then to the very way it then faces. (Its day may bring it there a little later than this did: it stands and
 * looks about until then.) Null when its day never has it there in that time.
 */
function handOver(input: EntranceInput, legs: Leg[], start: number, place: DayPose): Trip | null {
    const leg = legs[legs.length - 1];
    const travel = legs.reduce((sum, one) => sum + one.seconds, 0);
    const path = leg.path ?? [leg.from, leg.to];
    const before = path[path.length - 2] ?? leg.from;
    const came = Math.atan2(leg.to.x - before.x, leg.to.z - before.z);
    const near = Math.max(0.05, input.animal.length * 0.25);
    for (let stand = ENTRANCE_STAND; stand < ENTRANCE_STAND + Math.PI / TURN_RATE + 2.5; stand += 0.1) {
        const then = input.real(start + travel + stand);
        if (then.aloft || Math.hypot(then.x - place.x, then.y - place.y, then.z - place.z) > near) continue;
        if (Math.max(Math.abs(wrap(then.yaw - came)) / TURN_RATE, 0.8) <= stand) return tripOf(legs, then.yaw, start, stand);
    }
    return null;
}

/** The trip: its leg, then it turns to face as its real day has it and looks about, until its day takes it back. */
function tripOf(legs: Leg[], yaw: number, start: number, stand: number): Trip {
    const leg = legs[0];
    const to = legs[legs.length - 1].to;
    const arrive = start + legs.reduce((sum, one) => sum + one.seconds, 0);
    return {
        slot: 0,
        doing: "wander",
        mode: leg.mode === "air" || leg.mode === "water" ? leg.mode : "ground",
        start,
        arrive,
        end: arrive + stand,
        from: leg.from,
        to,
        finish: to,
        path: leg.path,
        legs,
        stay: [{at: 0, beat: leg.mode === "water" ? "pause" : "scan", x: to.x, z: to.z, yaw}],
        length: legs.reduce((sum, one) => sum + one.length, 0),
        cruise: leg.cruise ?? 0,
        running: leg.beat === "run",
        shadow: null,
        recipe: null,
        owner: null
    };
}

/** Inside its pen or its room all the way, and past nobody's feet. */
function clearWay(input: EntranceInput, path: NavPoint[], radius: number): boolean {
    const {animal, others} = input;
    const end = path[path.length - 1];
    for (let i = 1; i < path.length; i++) {
        const a = path[i - 1];
        const b = path[i];
        const n = Math.max(Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.15), 1);
        for (let k = 0; k <= n; k++) {
            const x = a.x + ((b.x - a.x) * k) / n;
            const z = a.z + ((b.z - a.z) * k) / n;
            if (animal.keep && !inKeep(animal.keep, x, z)) return false;
            if (animal.room && !animal.room.inside(x, z)) return false;
            // (One already beside its place is its real neighbour there, not in its way.)
            for (const o of others ?? []) if (Math.hypot(o.x - x, o.z - z) < o.r + radius && Math.hypot(o.x - end.x, o.z - end.z) > o.r + radius * 2) return false;
        }
    }
    return true;
}

/** Nothing solid in its line down from where it is first seen, nor the camera itself. */
function clearFlight(world: ScheduleWorld, trip: Trip, seen: number, radius: number, height: number, view: EntranceView): boolean {
    const wing = radius * 1.6;
    for (let t = Math.max(seen - ENTRANCE_LEAD, 0); t < trip.arrive - 0.15; t += 0.08) {
        const p = basePoseOnTrip(world, trip, t);
        if (p.y < world.sampler.heightAt(p.x, p.z) - 0.02) return false;
        if (Math.hypot(p.x - view.eye.x, p.y - view.eye.y, p.z - view.eye.z) < wing + 0.6) return false;
        for (const c of world.sampler.colliders?.near(p.x, p.z, wing + 0.5) ?? []) {
            if (bodyMeets(c, radius) && spansCollider(c, p.y, height) && colliderDistance(c, p.x, p.z) < wing) return false;
        }
    }
    return true;
}

/** The longest an indoor pet stands where it came to before its room's own clock has it there too (s). */
const ROOM_STAND_MOST = 12;

/**
 * A pet indoors walks in over its own room's free floor to where its room has it: straight, inside the floor, clear of the
 * others there. `free`: whether its whole body may be at a point (its own half length in from the floor's edge).
 */
export function planRoomEntrance(input: {
    profile: ArkBehaviourProfile;
    length: number;
    height: number;
    from: number;
    real: (epoch: number) => RoomPose;
    viewAt: (at: Point) => EntranceView;
    free: (x: number, z: number) => boolean;
    others?: ReadonlyArray<{x: number; z: number; r: number}>;
}): EntrancePlan | {reason: string} {
    const {profile, length, height, from, real, free} = input;
    // Where it will be at rest: here, or where its walk now takes it.
    let place = real(from + 3);
    for (let t = 3.5; place.moving && t < 12; t += 0.5) place = real(from + t);
    if (place.moving) return {reason: "on its way, always in the picture"};
    const at = {x: place.x, y: place.base, z: place.z};
    const near = input.viewAt(at);
    const body = Math.max(length * 0.55, height * 0.5);
    const radius = length * 0.25;
    const why = {floor: 0, others: 0, turn: 0};
    const walk = groundLengthsPerSecond(profile) * Math.max(length, 0.05);
    const bearing = Math.atan2(near.eye.x - at.x, near.eye.z - at.z);
    // (A small room, or another pet beside it: from a little nearer less of the floor is in the picture.)
    for (const pull of [1, 0.75]) for (const d of ACROSS.concat([135, -135, 150, -150, 180])) {
        const view = pull === 1 ? near : pulled(near, pull);
        const heading = bearing + (d * Math.PI) / 180;
        const back = {x: -Math.sin(heading), z: -Math.cos(heading)};
        let need = 0;
        for (let far = 0.1; far < walk * ENTRANCE_MOST; far += 0.05) {
            const p = {x: at.x + back.x * far, z: at.z + back.z * far};
            if (!free(p.x, p.z)) {
                why.floor++;
                break;
            }
            // (One already beside its place is its real neighbour there.)
            if ((input.others ?? []).some((o) => Math.hypot(o.x - p.x, o.z - p.z) < o.r + radius && Math.hypot(o.x - at.x, o.z - at.z) > o.r + radius * 2)) {
                why.others++;
                break;
            }
            if (!outOfView(view, {x: p.x, y: at.y + height / 2, z: p.z}, body)) continue;
            need = far;
            break;
        }
        if (!need) continue;
        // (Up to its pace and down from it: half a second each way.)
        const ease = Math.min(0.5, need / walk);
        const travel = need / walk + ease;
        const stopAt = from + travel;
        for (let stand = ENTRANCE_STAND; stand < ROOM_STAND_MOST; stand += 0.2) {
            const then = real(stopAt + stand);
            if (then.moving || Math.hypot(then.x - at.x, then.z - at.z) > 0.03) continue;
            const turn = wrap(then.yaw - heading);
            const turning = Math.max(Math.abs(turn) / (TURN_RATE * 0.6), 0.6);
            if (turning + 0.3 > stand) continue;
            const smooth = (x: number) => x * x * (3 - 2 * x);
            const room = (epoch: number): RoomPose => {
                const t = Math.min(Math.max(epoch - from, 0), travel);
                const gone = t < ease ? (walk * t * t) / (2 * ease) : t > travel - ease ? need - (walk * (travel - t) ** 2) / (2 * ease) : walk * (t - ease / 2);
                const turned = smooth(Math.min(Math.max((epoch - stopAt - 0.3) / turning, 0), 1));
                return {x: at.x + back.x * (need - gone), z: at.z + back.z * (need - gone), yaw: heading + turn * turned, base: at.y, moving: epoch < stopAt};
            };
            const pose: DayPose = {...place, y: at.y, nx: 0, ny: 1, nz: 0, moving: false, aloft: false} as unknown as DayPose;
            return {way: "room", room, trip: null, showAt: from, stopAt, endAt: stopAt + stand, at: pose, pull};
        }
        why.turn++;
    }
    return {reason: `no clear way in (off its floor ${why.floor}, others ${why.others}, its next walk ${why.turn})`};
}

/** How far back the camera eases once it is there, so a neighbour that is really there comes into the picture (times its distance). */
export const EASE_LEAST = 1.35;
export const EASE_MOST = 1.7;
export function easeBack(view: EntranceView, neighbours: ReadonlyArray<Point & {r: number}>): number {
    for (let k = EASE_LEAST; k <= EASE_MOST; k += 0.15) {
        const back = pulled(view, k);
        if (neighbours.some((n) => !outOfView(back, n, -n.r))) return k;
    }
    // (Nobody near: just a little air round it.)
    return EASE_LEAST;
}

/** What the scene does for it (`index.ts`): everything that touches an animal, the camera or the page. */
export type EntranceHost<E> = {
    find: (id: string) => E | null;
    /** Still the one chosen, and not taken by anything else (an act, a player, a replay). */
    free: (entry: E) => boolean;
    /** Its day is known (a town animal's schedule takes hold once the town's world is built). */
    settled: (entry: E) => boolean;
    /** Its body (its near model, its rig when it has one) is in. */
    ready: (entry: E) => boolean;
    /** Its way in as things are now, first drawn at `from` at the soonest (s, the shared clock). */
    plan: (entry: E, from: number) => EntrancePlan | {reason: string};
    /** The camera goes to where it waits, over `seconds`. */
    wait: (entry: E, plan: EntrancePlan, seconds: number) => void;
    /** Drawn from now, on its way in (or its own). */
    show: (entry: E, plan: EntrancePlan) => void;
    /** It is at its place. */
    stopped?: (entry: E) => void;
    /** Its real day has it again. */
    release: (entry: E) => void;
    /** The plain entrance (its grow and ring), or, too late for one, simply there. `camera`: the view is still ours, so it goes to where the animal really is. */
    plain: (entry: E, late: boolean, camera?: boolean) => void;
    /** The page stood still for `by` s while it came in: the same way in that much later, or null (its day has moved on). */
    later?: (entry: E, plan: EntrancePlan, by: number) => EntrancePlan | null;
    /** The camera eases back a little, on it, and stays with it. */
    ease: (entry: E, plan: EntrancePlan) => void;
};

/** What became of it, once: coming in now, the plain entrance, or nothing to see (too late, taken, or another chosen). */
export type EntranceTold = (state: "started" | "plain" | "none") => void;

/** The camera's last small move to where it waits (s). */
export const ENTRANCE_SETTLE = 0.7;
/** After it has stopped, its name up, before the camera eases back (s). */
export const ENTRANCE_NAMED = 0.9;

/**
 * The page has just built its world and its models: frames of a tenth of a second and more, and a bird's whole way down is
 * a second. So it sets off after this many frames in a row under `SMOOTH_FRAME` s, or this long (s) after it could.
 */
export const SMOOTH_FRAMES = 10;
export const SMOOTH_FRAME = 0.08;
export const SMOOTH_WAIT = 4;

/**
 * A frame that took longer than this (s) was a stall (its own shaders built as it is first drawn, a second and more on some
 * phones): the time it took is not walked, or the walk is over before the picture moves again. Longer than the most: not made up for.
 */
export const STALL_SECONDS = 0.25;
const STALL_MOST = 12;
/** A frame's fair share of a stall (s). */
const STALL_STEP = 0.05;

type Run<E> = {tick: number; id: string; entry: E; asked: number; last: number; smooth: number; could: number | null; plan: EntrancePlan | null; shown: boolean; stopped: boolean; eased: boolean; camera: boolean; told: EntranceTold | null};

/** One entrance at a time: the one the person came to watch. Costs one null check a frame while there is none. */
export class ArrivalEntrance<E> {
    private run: Run<E> | null = null;
    /** Why the last one had the plain entrance (null: it had its own), for the checks. */
    reason: string | null = null;

    constructor(private readonly host: EntranceHost<E>) {}

    /** It is to come in now. `now`: s, the page's clock. */
    begin(id: string, now: number, told: EntranceTold | null = null): void {
        this.end();
        const entry = this.host.find(id);
        if (entry) this.run = {id, entry, tick: now, asked: now, last: now, smooth: 0, could: null, plan: null, shown: false, stopped: false, eased: false, camera: true, told};
        else told?.("none");
    }

    /** The view is the entrance's: nothing else follows, clears or refits it. */
    holdsCamera(): boolean {
        return this.run !== null && this.run.camera;
    }

    /** Being watched as it comes in, until the camera eases back: nothing heavy is begun meanwhile. */
    playing(): boolean {
        return this.run !== null && this.run.plan !== null && !this.run.eased;
    }

    /** Its name waits until it has stopped. */
    hidesName(id: string): boolean {
        return this.run !== null && this.run.id === id && !this.run.stopped;
    }

    /** What it is doing, for the checks. */
    state() {
        const r = this.run;
        return r ? {id: r.id, way: r.plan?.way ?? null, shown: r.shown, stopped: r.stopped, eased: r.eased, camera: r.camera, showAt: r.plan?.showAt ?? 0, stopAt: r.plan?.stopAt ?? 0, endAt: r.plan?.endAt ?? 0} : null;
    }

    /** The person took the view: it is theirs at once, and the animal just finishes coming in. */
    touched(): void {
        if (this.run) this.run.camera = false;
    }

    /** Over now, wherever it had got to: its real day has it. */
    end(): void {
        const r = this.run;
        this.run = null;
        if (!r) return;
        if (r.shown) this.host.release(r.entry);
        else {
            this.host.plain(r.entry, true);
            r.told?.("none");
        }
    }

    /** Each frame, before the animals are posed. `now`: s, the page's clock; `epoch`: s, the shared clock. */
    step(now: number, epoch: number): void {
        const r = this.run;
        if (!r) return;
        // (Laid out anew, chosen away from, or something real has it: that has it at once.)
        if (this.host.find(r.id) !== r.entry || !this.host.free(r.entry)) {
            this.reason = "something else has it";
            this.end();
            return;
        }
        const stood = now - r.tick;
        r.tick = now;
        // (Nor does the page's standing still count toward its waits.)
        if (!r.plan && stood > STALL_SECONDS) {
            r.asked += stood - STALL_STEP;
        }
        if (r.plan && !r.stopped && stood > STALL_SECONDS && stood < STALL_MOST) {
            const later = this.host.later?.(r.entry, r.plan, stood - STALL_STEP);
            if (later) r.plan = later;
        }
        if (!r.plan) {
            const body = this.host.ready(r.entry);
            if (!body || !this.host.settled(r.entry)) {
                if (now - r.asked > ARRIVAL_WAIT_SECONDS) {
                    // (A slow phone, a model that failed: no late entrance, as `arrival-wait.ts`. Its body in and only its day
                    // not known yet: the plain one, at its home place.)
                    this.reason = body ? "its day is not known yet" : "its model did not come";
                    this.run = null;
                    this.host.plain(r.entry, !body, r.camera);
                    r.told?.(body ? "plain" : "none");
                }
                return;
            }
            r.could ??= now;
            r.smooth = now - r.last < SMOOTH_FRAME ? r.smooth + 1 : 0;
            r.last = now;
            if (r.smooth < SMOOTH_FRAMES && now - r.could < SMOOTH_WAIT) return;
            const settle = r.camera ? ENTRANCE_SETTLE : 0;
            const plan = this.host.plan(r.entry, epoch + settle);
            if ("reason" in plan) {
                this.reason = plan.reason;
                this.run = null;
                this.host.plain(r.entry, false, r.camera);
                r.told?.("plain");
                return;
            }
            this.reason = null;
            r.plan = plan;
            if (r.camera) this.host.wait(r.entry, plan, settle);
        }
        const plan = r.plan;
        if (!r.shown) {
            if (epoch < plan.showAt) return;
            r.shown = true;
            this.host.show(r.entry, plan);
            r.told?.("started");
        }
        if (epoch >= plan.stopAt && !r.stopped) {
            r.stopped = true;
            this.host.stopped?.(r.entry);
        }
        if (!r.eased && epoch >= plan.stopAt + ENTRANCE_NAMED) {
            r.eased = true;
            if (r.camera) this.host.ease(r.entry, plan);
            r.camera = false;
        }
        if (r.eased && epoch >= plan.endAt) {
            this.run = null;
            this.host.release(r.entry);
        }
    }
}

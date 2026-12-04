/**
 * A flyer's search on the wing (`hunting.ts`): it never stops or crawls in the air (the owner, 2026-12-02: "birds
 * stopping and starting in mid air not even gliding, sometimes moving very slowly"). The server has a hunter at one
 * waypoint a step (`positions.ts` forayAt: a few to 30 m apart, 15 Ark minutes, about 34 real seconds); a bird crossing
 * that at its own speed takes a second or two. So between two waypoints it loiters: it circles (a soarer's thermal, a
 * kite's or a buzzard's search) or sweeps figures of eight (a swallow's or a dragonfly's quartering) about a centre that
 * drifts from the one waypoint to the next, at its loiter speed all the way, banked into each turn, through each
 * waypoint exactly at its step (a whole number of rounds a step), so the server's places are kept and the flight is one
 * continuous line from leg to leg.
 *
 * The numbers: its cruise from L2 (`locomotion/flight.ts` flightPaces: U = 11.5 m^0.13 m/s for birds, Alerstam 2007).
 * It loiters at 0.7 of its cruise (about its minimum-power speed, where soaring and searching birds fly: Pennycuick
 * 2008) and never flies under half its cruise (its floor: about its stall). The round's radius is a coordinated turn's
 * at a 40 degree bank, r = v^2 / (g tan 40), a grey heron's about 11 m, a barn swallow's under 3 m. Only a flyer that
 * can truly hover (`canHover`: hummingbirds and the insects that hang, from L2's styles; kestrels, buzzards, kites and
 * barn owls that hang in the wind, from their hunt act; kingfishers, terns and the osprey over water) has no floor,
 * and none stops here either.
 *
 * Pure in the animal's id, the step and the time: the same for every viewer.
 */
import {G, flightPaces, flightSpec} from "@/ark-scene/locomotion/flight";
import {locoStyle} from "@/ark-scene/locomotion/styles";
import {huntActOf} from "@/ark-scene/hunt-acts";

/** Its loiter speed as a share of its cruise, and its floor (the least it flies at, anywhere in the air). */
export const LOITER_SHARE = 0.7;
export const FLOOR_SHARE = 0.5;
/** The bank of its rounds (radians). */
const BANK = (40 * Math.PI) / 180;
/** A figure of eight's slowest point, as a share of its round's speed (the lemniscate of Gerono's: about 0.66). */
const EIGHT_SLOWEST = 0.66;

export type AirShape = "circle" | "eight";

export type AirSearch = {
    shape: AirShape;
    /** Its cruise and its floor (m/s; the floor 0 for a hoverer). */
    cruise: number;
    floor: number;
    /** Its loiter speed (m/s). */
    loiter: number;
    /** Whole rounds a step (at least one). */
    rounds: number;
    /** +1 anticlockwise, -1 clockwise (seen from above). */
    dir: number;
    /** Where on its round it is at each waypoint (radians), and the eight's lie (radians). */
    phase: number;
    tilt: number;
    soars: boolean;
};

function unit(key: string): number {
    let h = 2166136261;
    for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
    return ((h >>> 0) % 100000) / 100000;
}

/**
 * True when the species can hold still in the air: a hovering flight style or an insect that hangs (L2's styles), a
 * hunter that hangs in the wind before it drops (hunt act `hover`: kestrels, buzzards, the black-shouldered kite, the barn
 * owl), or a plunge-diver that hovers over the water before it drops: a kingfisher, a tern (Arctic terns hover and
 * plunge, Hatch 2002, The Birds of North America 707; roseate terns hover briefly before plunging, Gochfeld, Burger &
 * Nisbet 1998, BNA 370) or the osprey (it hovers before many of its dives, Poole, Bierregaard & Martell 2002, BNA 683).
 * Everything else must keep flying to stay up. Steering's hover is this rule too (`ark-control/species.ts`).
 */
export function canHover(slug: string, plan?: string | null): boolean {
    const row = locoStyle(slug, plan).flight;
    if (row && (row.style === "hover" || (row.kind === "insect" && row.style !== "flutter"))) return true;
    return huntActOf(slug) === "hover" || /kingfisher|kestrel|(^|-)osprey$|(^|-)tern$/.test(slug);
}

/** Its cruise (m/s): L2's, else a bird's of its length. */
export function cruiseOf(slug: string, lengthM: number, plan?: string | null): number {
    return flightSpec(slug, lengthM, plan)?.cruise ?? flightPaces("bird", "continuous", lengthM).cruise;
}

/** The least it may fly at in the air (m/s): half its cruise, or 0 when it can hover. */
export function airFloorOf(slug: string, lengthM: number, plan?: string | null): number {
    return canHover(slug, plan) ? 0 : FLOOR_SHARE * cruiseOf(slug, lengthM, plan);
}

/** Its search on the wing, for a leg of `legSeconds`. */
export function airSearchOf(slug: string, lengthM: number, id: string, shape: AirShape, legSeconds: number, plan?: string | null): AirSearch {
    const cruise = cruiseOf(slug, lengthM, plan);
    const floor = airFloorOf(slug, lengthM, plan);
    const loiter = LOITER_SHARE * cruise;
    const radius = (loiter * loiter) / (G * Math.tan(BANK));
    const perRound = shape === "eight" ? 6.1 * radius : 2 * Math.PI * radius;
    const rounds = Math.max(1, Math.round((loiter * legSeconds) / perRound));
    const row = locoStyle(slug, plan).flight;
    return {shape, cruise, floor, loiter, rounds, dir: unit(`${id}:air-dir`) < 0.5 ? -1 : 1, phase: unit(`${id}:air-phase`) * Math.PI * 2, tilt: unit(`${id}:air-tilt`) * Math.PI, soars: row?.style === "soar"};
}

/** The shape's offset at angle θ for a size of 1, and its rate of change with θ. */
function shapeAt(shape: AirShape, theta: number, tilt: number): {x: number; z: number; dx: number; dz: number} {
    let x: number, z: number, dx: number, dz: number;
    if (shape === "circle") {
        x = Math.cos(theta);
        z = Math.sin(theta);
        dx = -Math.sin(theta);
        dz = Math.cos(theta);
    } else {
        // (The lemniscate of Gerono, laid at its tilt: two lobes, crossing at its middle.)
        const s = Math.sin(theta), c = Math.cos(theta);
        const ex = s, ez = s * c;
        const edx = c, edz = c * c - s * s;
        const ct = Math.cos(tilt), st = Math.sin(tilt);
        x = ex * ct - ez * st;
        z = ex * st + ez * ct;
        dx = edx * ct - edz * st;
        dz = edx * st + edz * ct;
    }
    return {x, z, dx, dz};
}

export type AirPoint = {x: number; z: number; yaw: number; speed: number};

/**
 * Where it is `u` (0-1) of the way through a leg from waypoint `a` to `b` lasting `legSeconds`: at `a` when u is 0 and
 * at `b` when u is 1, at least its floor's speed all the way (the round's speed is raised for a long leg, so the drift
 * towards the next waypoint never slows it under it).
 */
export function airSearchAt(air: AirSearch, a: {x: number; z: number}, b: {x: number; z: number}, u: number, legSeconds: number): AirPoint {
    const T = Math.max(legSeconds, 1e-3);
    const driftX = (b.x - a.x) / T;
    const driftZ = (b.z - a.z) / T;
    const drift = Math.hypot(driftX, driftZ);
    const slowest = air.shape === "eight" ? EIGHT_SLOWEST : 1;
    // Its round's speed: its loiter, or enough over its floor that the drift cannot take it under it.
    const speed = Math.max(air.loiter, (1.1 * air.floor + drift) / slowest);
    const omega = (air.dir * 2 * Math.PI * air.rounds) / T;
    const size = speed / Math.abs(omega);
    const theta = air.phase + omega * u * T;
    const now = shapeAt(air.shape, theta, air.tilt);
    const zero = shapeAt(air.shape, air.phase, air.tilt);
    const vx = driftX + size * omega * now.dx;
    const vz = driftZ + size * omega * now.dz;
    return {
        x: a.x + (b.x - a.x) * u + size * (now.x - zero.x),
        z: a.z + (b.z - a.z) * u + size * (now.z - zero.z),
        yaw: Math.atan2(vx, vz),
        speed: Math.hypot(vx, vz)
    };
}

/**
 * Practice: a steered rider on its host (lane CLIMB, the owner 2026-12-01: "when i try to control a cat flea on a cat, the
 * cat shrinks in size, the camera is all off - should allow me to walk all over the cat and jump off also").
 *
 * A rider's place on its host is a spot on the host's trunk (`riders.ts`: `s` along it, −1 the tail … 1 the head; `phi`
 * round it from the spine, ±π/2 the flanks, π the belly), as the scene places every rider. Steered, the stick moves the
 * spot: the stick's way laid onto the host's surface where the rider is (from the camera's view), turned into a change of
 * `s` and `phi` through the surface's own slopes there, so it walks over any side of the host, under its belly upside
 * down too, and goes with the host as it walks (the spot is the host's, not the world's).
 *
 * A flea jumps: off its host in a real flea's arc (`riders.ts` hopArc / hopFlight: 50–100 body lengths, its apex two
 * thirds of its length over the higher end, under g), to the ground; on the ground a hop forward; within a jump of its
 * host (`BOARD_REACH`), back onto it, the arc ending on the host where it is when it lands.
 *
 * Pure: no DOM, no three. The host's surface comes from the scene (`RideHost`), at the host's pose now.
 */

import {HOP_MAX_BODIES, HOP_MIN_BODIES, hopArc, hopFlight} from "@/ark-scene/riders";

export type RideSpot = {s: number; phi: number};
export type RidePoint = {x: number; y: number; z: number; nx: number; ny: number; nz: number};

export type RideHost = {
    /** The host's id. */
    id: string;
    /** Its trunk's surface at a spot now (the scene's `riders.ts` hostSurface on the host's pose now), or null: gone. */
    at: (spot: RideSpot) => RidePoint | null;
    /** Where a rider at this spot is drawn now (on the host's coat as drawn); absent or null: `at`'s point. */
    drawn?: ((spot: RideSpot) => {x: number; y: number; z: number} | null) | null;
    /** The floor the host stands on now (its feet: the ground, or a room's floor indoors); absent or null: the ground. */
    floor?: (() => number | null) | null;
};

/** How far a flea jumps onto a host (m): a long flea jump (Cadiergues et al. 2000: up to about 48 cm). The scene's `RIDE_REACH`. */
export const BOARD_REACH = 0.45;
/** Its spot keeps this far from the trunk's ends (`hostSurface` clamps at 0.98: the ends' round is a point). */
export const SPOT_END = 0.95;
/** A jump's length in body lengths: the flea's mean (Cadiergues et al. 2000). */
export const JUMP_BODIES = (HOP_MIN_BODIES + HOP_MAX_BODIES) / 2 - 5;
/** It turns on its host at this rate, the stick full right or left (rad/s). */
export const TURN_RATE = 2.5;

export type Ride =
    | {on: "host"; s: number; phi: number; /** Its heading on the surface: the angle from the way along the trunk towards increasing phi. */ ang: number}
    /** Off its host on a floor (a room's, indoors, where the island's cells don't walk): it moves by hops, as a flea does. */
    | {on: "floor"; x: number; y: number; z: number; hx: number; hz: number; /** Landed at (s, its clock): the next hop waits a moment. */ since: number}
    | {
          on: "air";
          from: {x: number; y: number; z: number};
          /** Where it lands: a point on the ground, or (boarding) the spot on its host, wherever the host is then. */
          to: {x: number; y: number; z: number} | null;
          spot: RideSpot | null;
          t: number;
          flight: number;
          /** Its heading in the air (flat, unit). */
          hx: number;
          hz: number;
      };

type V3 = {x: number; y: number; z: number};
const sub = (a: V3, b: V3): V3 => ({x: a.x - b.x, y: a.y - b.y, z: a.z - b.z});
const dot = (a: V3, b: V3) => a.x * b.x + a.y * b.y + a.z * b.z;
const scale = (a: V3, k: number): V3 => ({x: a.x * k, y: a.y * k, z: a.z * k});
const len = (a: V3) => Math.hypot(a.x, a.y, a.z);
const unitOf = (a: V3): V3 => {
    const l = len(a) || 1;
    return {x: a.x / l, y: a.y / l, z: a.z / l};
};
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** The surface at a spot and its slopes: the point, its normal, the way along the trunk (`eS`) and round it (`ePhi`), unit. */
export function rideBasis(host: RideHost, spot: RideSpot): {p: RidePoint; ps: V3; pphi: V3; eS: V3; ePhi: V3} | null {
    const p = host.at(spot);
    if (!p) return null;
    const e = 0.01;
    const s0 = Math.max(spot.s - e, -0.98);
    const s1 = Math.min(spot.s + e, 0.98);
    const a0 = host.at({s: s0, phi: spot.phi});
    const a1 = host.at({s: s1, phi: spot.phi});
    const b0 = host.at({s: spot.s, phi: spot.phi - e});
    const b1 = host.at({s: spot.s, phi: spot.phi + e});
    if (!a0 || !a1 || !b0 || !b1) return null;
    const ps = scale(sub(a1, a0), 1 / (s1 - s0));
    const pphi = scale(sub(b1, b0), 1 / (2 * e));
    const n = {x: p.nx, y: p.ny, z: p.nz};
    // On the surface: each slope with its part along the normal taken off, the second square to the first.
    const eS = unitOf(sub(ps, scale(n, dot(ps, n))));
    let q = sub(pphi, scale(n, dot(pphi, n)));
    q = sub(q, scale(eS, dot(q, eS)));
    const ePhi = unitOf(q);
    return {p, ps, pphi, eS, ePhi};
}

/** Its heading on the surface (unit), from its angle. */
export function rideHeading(b: {eS: V3; ePhi: V3}, ang: number): V3 {
    return unitOf({x: b.eS.x * Math.cos(ang) + b.ePhi.x * Math.sin(ang), y: b.eS.y * Math.cos(ang) + b.ePhi.y * Math.sin(ang), z: b.eS.z * Math.cos(ang) + b.ePhi.z * Math.sin(ang)});
}

/**
 * A step on the host, steered in its own frame (whichever way up it is: on the spine, a flank, under the belly): the
 * stick's up walks it ahead (down, back), its right turns it right (left, left) at `TURN_RATE`. `tilt` is the stick (x
 * right, y up, length 0–1), `speed` its pace (m/s). Its way over the surface becomes a change of spot through the surface's
 * slopes there.
 */
export function rideStep(host: RideHost, ride: Extract<Ride, {on: "host"}>, tilt: {x: number; y: number}, speed: number, dt: number): Extract<Ride, {on: "host"}> | null {
    const b = rideBasis(host, ride);
    if (!b) return null;
    // (Turning right is towards increasing phi seen from outside: the host's right on its back.)
    const ang = wrap(ride.ang + tilt.x * TURN_RATE * dt);
    if (Math.abs(tilt.y) < 0.05) return {...ride, ang};
    const h = rideHeading(b, ang);
    const d = scale(h, Math.min(Math.max(tilt.y, -1), 1) * speed * dt);
    // The change of spot: least squares through the two slopes.
    const a11 = dot(b.ps, b.ps);
    const a12 = dot(b.ps, b.pphi);
    const a22 = dot(b.pphi, b.pphi);
    const r1 = dot(b.ps, d);
    const r2 = dot(b.pphi, d);
    const det = a11 * a22 - a12 * a12;
    if (Math.abs(det) < 1e-12) return {...ride, ang};
    const ds = (r1 * a22 - r2 * a12) / det;
    const dphi = (r2 * a11 - r1 * a12) / det;
    const s = Math.min(Math.max(ride.s + ds, -SPOT_END), SPOT_END);
    const phi = wrap(ride.phi + dphi);
    // (Its heading, carried to the new spot: the same angle from the trunk's way there.)
    return {on: "host", s, phi, ang};
}

/** The stick's tilt in its own frame on the host, from a way in the world (`dirX`, `dirZ`: the ground's input) and its heading and normal. */
export function tiltOnHost(way: {x: number; z: number}, amount: number, h: V3, n: V3): {x: number; y: number} {
    // Its right on the surface: heading × normal (this scene's right of a heading (sin yaw, cos yaw) is (−cos yaw, sin yaw)).
    const r = unitOf({x: h.y * n.z - h.z * n.y, y: h.z * n.x - h.x * n.z, z: h.x * n.y - h.y * n.x});
    const y = way.x * h.x + way.z * h.z;
    const x = way.x * r.x + way.z * r.z;
    const l = Math.hypot(x, y) || 1;
    return {x: (x / l) * amount, y: (y / l) * amount};
}

/** Its body's frame on the host now: its feet, the surface's normal (its up), its heading laid on it. */
export function rideFrame(host: RideHost, ride: Extract<Ride, {on: "host"}>): {x: number; y: number; z: number; nx: number; ny: number; nz: number; tx: number; ty: number; tz: number} | null {
    const b = rideBasis(host, ride);
    if (!b) return null;
    const h = rideHeading(b, ride.ang);
    return {x: b.p.x, y: b.p.y, z: b.p.z, nx: b.p.nx, ny: b.p.ny, nz: b.p.nz, tx: h.x, ty: h.y, tz: h.z};
}

/** The flat unit of a way (null: straight up or down). */
function flatUnit(v: V3): {x: number; z: number} | null {
    const l = Math.hypot(v.x, v.z);
    return l < 1e-4 ? null : {x: v.x / l, z: v.z / l};
}

/**
 * A jump off its host: from where it is drawn, ahead and out from the host's side, a flea's mean jump (`JUMP_BODIES` body
 * lengths) to the ground there.
 */
export function jumpOff(host: RideHost, ride: Extract<Ride, {on: "host"}>, from: V3, bodyLength: number, groundAt: (x: number, z: number) => number): Extract<Ride, {on: "air"}> | null {
    const b = rideBasis(host, ride);
    if (!b) return null;
    const h = rideHeading(b, ride.ang);
    const n = {x: b.p.nx, y: b.p.ny, z: b.p.nz};
    const ahead = flatUnit(h);
    const out = flatUnit(n);
    const way = flatUnit({x: (ahead?.x ?? 0) + (out?.x ?? 0) * 0.6, y: 0, z: (ahead?.z ?? 0) + (out?.z ?? 0) * 0.6}) ?? ahead ?? out ?? {x: 0, z: 1};
    return hop(from, way, bodyLength, groundAt);
}

/** A hop over the ground (or off a host) along a flat way: a flea's mean jump to the ground there. */
export function hop(from: V3, way: {x: number; z: number}, bodyLength: number, groundAt: (x: number, z: number) => number): Extract<Ride, {on: "air"}> {
    const length = Math.max(bodyLength, 0.0005) * JUMP_BODIES;
    const x = from.x + way.x * length;
    const z = from.z + way.z * length;
    const to = {x, y: groundAt(x, z), z};
    return {on: "air", from: {...from}, to, spot: null, t: 0, flight: hopFlight(length, to.y - from.y), hx: way.x, hz: way.z};
}

/**
 * A jump onto its host from the ground at `from`, if the host is within `BOARD_REACH`: to the spot on its upper trunk
 * nearest it (where the host is as it lands). Null: too far.
 */
export function boardJump(host: RideHost, from: V3): Extract<Ride, {on: "air"}> | null {
    let best: {spot: RideSpot; p: V3; d: number} | null = null;
    for (let i = -3; i <= 3; i++) {
        for (let j = -3; j <= 3; j++) {
            const spot = {s: i * 0.25, phi: j * 0.4};
            const p = host.drawn?.(spot) ?? host.at(spot);
            if (!p) continue;
            const d = Math.hypot(p.x - from.x, p.y - from.y, p.z - from.z);
            if (!best || d < best.d) best = {spot, p, d};
        }
    }
    if (!best || Math.hypot(best.p.x - from.x, best.p.z - from.z) > BOARD_REACH) return null;
    const way = flatUnit(sub(best.p, from)) ?? {x: 0, z: 1};
    return {on: "air", from: {...from}, to: null, spot: best.spot, t: 0, flight: hopFlight(Math.hypot(best.p.x - from.x, best.p.z - from.z), best.p.y - from.y), hx: way.x, hz: way.z};
}

/** A step of a jump: where it is in its arc; `landed` once it is down (on the ground, or on its host at its spot). */
export function airStep(host: RideHost | null, air: Extract<Ride, {on: "air"}>, dt: number): {air: Extract<Ride, {on: "air"}>; at: V3; landed: "ground" | "host" | null} {
    const t = air.t + dt;
    const next = {...air, t};
    // Boarding: the arc ends where the host's spot is now (it moves on under the flea as it flies).
    const target = air.to ?? (air.spot && host ? host.drawn?.(air.spot) ?? host.at(air.spot) : null) ?? air.from;
    const u = t / Math.max(air.flight, 1e-3);
    const at = hopArc(air.from, target, u);
    if (u < 1) return {air: next, at, landed: null};
    return {air: next, at: {x: target.x, y: target.y, z: target.z}, landed: air.to ? "ground" : air.spot && host ? "host" : "ground"};
}

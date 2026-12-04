/**
 * PC-FEEL signature movement 10 (owner: "geckos and spiders climb walls"; coordinator 70, 12-04: "live wall cling: walls,
 * over the eave onto roofs, and back down; the validator accepts clinger poses on building faces"). Practice had it
 * (`ark-practice/cling.ts`, lane CLIMB); live, the server's mover held climbers to drawn rock faces only, so a steered
 * gecko at a house's wall was sent round it.
 *
 * Who: a clinger by its behaviour data (its surface "any" or "upside": geckos, spiders, beetles, snails), `Abilities.clings`.
 * A cat climbs trees and rock faces, never a house's wall.
 *
 * How, stateless (the server reads it again from each pose): on its feet, above the ground, within `wallHold` of a
 * building's side (the solid's own box, the one the walk stops at), it is held on the face. Its heading on the face is
 * its yaw: facing the wall it goes up, facing away it goes head first down, along it sideways; pushed into the wall at
 * its foot it starts up. At the eave (the drawn roof just inside the wall, `roofTopOf`) it goes over onto the roof, and
 * walks the roof as any body stands on one; off the roof's edge it goes over onto the face and down it; at the foot it
 * is on the ground again. Its pace up and along the face is its climb's (`Abilities.climb`).
 *
 * Pure: no DOM, no three, no Node.
 */

import type {Abilities} from "@/ark-control/species";
import {solidDistance, type Solid} from "@/ark-control/solids";
import {FACE_OVER, roofTopOf, standingCell, ROOF_STAND_BELOW, type Terrain} from "@/ark-control/terrain";
import {DOOR_HEIGHT, IndoorIndex, type IndoorRoom} from "@/ark-control/indoors";

/** Its feet this far out past the walk's own stop at a wall (m): on the face, never in it. */
export const WALL_GRIP_M = 0.005;
/** The mover's pad round every solid (movement.ts SOLID_PAD_M), copied (no cycle). */
const PAD_M = 0.02;
/** A held pose this much off its hold is still on the face (m): the wire's centimetre, a corner's turn. */
export const WALL_SLACK_M = 0.03;
/** Pushed into the wall this much (of its heading) at its foot, it starts up. */
export const WALL_PUSH = 0.35;
/** Over the eave onto the roof, this far in from the wall (m), past the body's own half width. */
const ONTO_ROOF_M = 0.12;

/** The kinds of solid a clinger goes up. */
const WALL_KINDS: ReadonlySet<Solid["kind"]> = new Set<Solid["kind"]>(["building"]);

/** How far out from a wall's box its feet are held (m): the walk's stop there (its half width and the pad), and its grip. */
export function wallHold(a: Pick<Abilities, "radius">): number {
    return a.radius + PAD_M + WALL_GRIP_M;
}

export type WallFace = {solid: Solid; /** Signed distance to the box now. */ d: number; /** Out of the wall. */ nx: number; nz: number};

/** The nearest building side within `reach` of (x, z) whose height spans `y`, its outward normal there; or null. */
export function wallFaceNear(terrain: Pick<Terrain, "solids">, x: number, z: number, y: number, reach: number): WallFace | null {
    const solids = terrain.solids;
    if (!solids) return null;
    let best: WallFace | null = null;
    for (const s of solids.near(x, z, reach)) {
        if (!WALL_KINDS.has(s.kind) || y < s.y0 - 0.05 || y > s.y1 + 0.05) continue;
        const d = solidDistance(s, x, z);
        if (d > reach || (best && d >= best.d)) continue;
        const e = 0.01;
        const gx = solidDistance(s, x + e, z) - solidDistance(s, x - e, z);
        const gz = solidDistance(s, x, z + e) - solidDistance(s, x, z - e);
        const l = Math.hypot(gx, gz);
        if (l < 1e-9) continue;
        best = {solid: s, d, nx: gx / l, nz: gz / l};
    }
    return best;
}

/** The top of a wall's face at a point held on it: the drawn roof just inside it, else the solid's own top. */
export function wallTop(terrain: Terrain, face: WallFace, x: number, z: number, hold: number): number {
    const ix = x - face.nx * (hold + ONTO_ROOF_M);
    const iz = z - face.nz * (hold + ONTO_ROOF_M);
    const cell = terrain.cell(ix, iz);
    const roof = cell ? roofTopOf(terrain, cell) : null;
    return roof ?? face.solid.y1;
}

/**
 * How high up its face it goes at a point held on it (m): the drawn roof just inside the wall (the eave), or under the
 * eaves' overhang over the point, its body's height under that.
 */
export function faceTop(terrain: Terrain, a: Pick<Abilities, "radius" | "height">, face: WallFace, x: number, z: number): number {
    const hold = wallHold(a);
    const inner = wallTop(terrain, face, x, z, hold);
    const cell = terrain.cell(x, z);
    const over = cell ? roofTopOf(terrain, cell) : null;
    // (Under the overhang, never within the roof's own reach of it: there the server stands a body on the roof.)
    return over !== null && over < inner + 0.5 ? Math.min(inner, over - Math.max(a.height + 0.05, ROOF_STAND_BELOW + 0.01)) : inner;
}

/**
 * Whether a body on its feet at (x, y, z) is held on a building's face: a clinger, off the ground there, within its hold
 * (and the wire's slack) of a building side whose height spans it, no higher than the face's top. The validator's and
 * the page's test.
 */
export function onWallFace(terrain: Terrain, a: Pick<Abilities, "radius" | "height" | "clings">, x: number, z: number, y: number): WallFace | null {
    if (!a.clings || !terrain.solids) return null;
    if (y <= terrain.height(x, z) + FACE_OVER) return null;
    const hold = wallHold(a);
    const face = wallFaceNear(terrain, x, z, y, hold + WALL_SLACK_M);
    if (!face || face.d < hold - WALL_SLACK_M) return null;
    return y <= faceTop(terrain, a, face, x, z) + 0.02 ? face : null;
}

/** A step on or onto a wall (where it went, its height and its speed over the ground), or null: an ordinary step. */
export type WallMove = {
    x: number;
    z: number;
    y: number;
    speed: number;
    clip: "climb" | "idle" | "walk";
    onto: "face" | "roof" | "ground" | "ceiling";
    /** Indoors, onto or off a room's ceiling: the stick held as it is now means the other way (the mover's `flipStick`, not the wire's). */
    flip?: boolean;
};

/**
 * One step for a clinger at a wall (`yaw`: its heading, already turned toward the stick; `amount`: the stick's push).
 * Null where this is no wall step (not a clinger, nowhere near a wall, on the ground not pushing into one, on a roof not
 * stepping off it): the ordinary step goes.
 */
export function wallStep(terrain: Terrain, a: Abilities, s: {x: number; y: number; z: number}, yaw: number, amount: number, dt: number): WallMove | null {
    if (!a.clings || !terrain.solids) return null;
    // (Indoors, its room's own walls and ceiling: `roomWallStep`.)
    const room = terrain.indoors?.roomAt(s.x, s.z, s.y);
    if (room) return roomWallStep(room, a, s, yaw, amount, dt);
    const hold = wallHold(a);
    const hx = Math.sin(yaw);
    const hz = Math.cos(yaw);
    const moving = amount > 0.05;
    const pace = Math.max(a.climb, 0.02) * Math.min(Math.max(amount, 0), 1);
    const street = terrain.height(s.x, s.z);
    const face = wallFaceNear(terrain, s.x, s.z, s.y, hold + WALL_SLACK_M);
    const atHold = face !== null && face.d >= hold - WALL_SLACK_M;
    const held = atHold && s.y > street + FACE_OVER && s.y <= faceTop(terrain, a, face!, s.x, s.z) + 0.02;
    if (!held) {
        const here = standingCell(terrain, s.x, s.z, "ground", s.y);
        if (here.cell?.onRoof && Math.abs(s.y - here.ground) < 0.05) {
            // On a roof, over its wall's line, heading out: over the eave onto the face under it, head first (straight
            // down from where it is: the eave's overhang is over its hold).
            if (!moving || !atHold || hx * face!.nx + hz * face!.nz < 0.2) return null;
            const fx = s.x - face!.nx * (face!.d - hold);
            const fz = s.z - face!.nz * (face!.d - hold);
            return {x: fx, z: fz, y: faceTop(terrain, a, face!, fx, fz) - 0.01, speed: 0, clip: "climb", onto: "face"};
        }
        // At its foot: pushed into the wall, it starts up; else the ordinary walk (along it, away from it).
        if (!face || !moving || face.d > hold + WALL_SLACK_M || face.d < hold - WALL_SLACK_M) return null;
        if (-(hx * face.nx + hz * face.nz) < WALL_PUSH) return null;
    }
    const f = face!;
    // (Held still on the face its label stays the climb's: the one a watcher draws it on the wall by, `onWallClip`.)
    if (!moving) return {x: s.x, z: s.z, y: s.y, speed: 0, clip: "climb", onto: "face"};
    // (Its heading split on the face: into the wall is up it, out of it down, and the rest along it.)
    const into = -(hx * f.nx + hz * f.nz);
    const tx = -f.nz;
    const tz = f.nx;
    const side = hx * tx + hz * tz;
    let x = s.x + tx * side * pace * dt;
    let z = s.z + tz * side * pace * dt;
    let y = s.y + into * pace * dt;
    // Back onto its face at its hold (round a corner onto the next side of the building).
    const again = wallFaceNear(terrain, x, z, y, hold + 0.5) ?? f;
    x -= again.nx * (again.d - hold);
    z -= again.nz * (again.d - hold);
    const top = faceTop(terrain, a, again, x, z);
    if (y >= top - 0.005 && into > 0.2) {
        // Over the eave: onto the roof over its hold (the eaves' overhang), straight up onto it; where the roof stops at
        // the wall, onto it just inside.
        const cell = terrain.cell(x, z);
        const over = cell ? roofTopOf(terrain, cell) : null;
        if (over !== null && over >= top && over < top + 0.5) return {x, z, y: over, speed: 0, clip: "idle", onto: "roof"};
        const rx = x - again.nx * (hold + ONTO_ROOF_M);
        const rz = z - again.nz * (hold + ONTO_ROOF_M);
        const inner = terrain.cell(rx, rz);
        const roof = inner ? roofTopOf(terrain, inner) : null;
        if (roof !== null) return {x: rx, z: rz, y: roof, speed: Math.hypot(rx - s.x, rz - s.z) / dt, clip: "idle", onto: "roof"};
    }
    y = Math.min(y, top);
    const foot = terrain.height(x, z);
    // (Up from its foot: held just off the ground from its first step, never put back down by a millimetre.)
    if (into > 0 && y <= foot + FACE_OVER * 2) y = foot + FACE_OVER * 2;
    if (y <= foot + FACE_OVER) return {x, z, y: foot, speed: Math.hypot(x - s.x, z - s.z) / dt, clip: "walk", onto: "ground"};
    return {x, z, y, speed: Math.hypot(x - s.x, z - s.z) / dt, clip: "climb", onto: "face"};
}

/**
 * Whether a pose says its clinger is held on a wall's face: on its feet, its label the climb's (the mover's on a face,
 * moving or still; nothing else on its feet is labelled so). What a watcher, with no terrain, draws it on the wall by.
 */
export function onWallClip(a: Pick<Abilities, "clings">, mode: string, clip: string): boolean {
    return Boolean(a.clings) && mode === "ground" && clip === "climb";
}

/** A surface frame on a wall's face (the scene's `SurfacePoint`): its feet, the face's normal, its heading on it. */
export type WallFrame = {x: number; y: number; z: number; nx: number; ny: number; nz: number; tx: number; ty: number; tz: number};

/**
 * The frame a clinger at (x, y, z) heading `yaw` is drawn in on a face with outward normal (nx, nz) `d` out from it:
 * its feet on the face, its up the face's normal, its heading into the wall up it, out of it down it, else along it.
 */
export function wallFrame(x: number, y: number, z: number, yaw: number, nx: number, nz: number, d: number): WallFrame {
    const hx = Math.sin(yaw);
    const hz = Math.cos(yaw);
    const into = -(hx * nx + hz * nz);
    const side = hx * -nz + hz * nx;
    let tx = -nz * side;
    let ty = into;
    let tz = nx * side;
    const l = Math.hypot(tx, ty, tz);
    if (l < 1e-6) {
        tx = 0;
        ty = 1;
        tz = 0;
    } else {
        tx /= l;
        ty /= l;
        tz /= l;
    }
    return {x: x - nx * d, y, z: z - nz * d, nx, ny: 0, nz, tx, ty, tz};
}

// MARK: Inside a room (PC-FEEL #10, coordinator 70 2026-12-04: "ceilings/overhangs and climbing inside rooms")

/**
 * A clinger indoors (`indoors.ts`: a home's storey, a glass garden room, an apartment) goes up its room's walls from the
 * inside as it does a house's outside (the stick into the wall up it, out of it down, along it, round a corner onto the
 * next wall); a doorway is no wall. At the top a kind that walks upside down (its behaviour data's surface "upside": the
 * geckos and the spiders, `Abilities.ceilings`) goes over onto the ceiling and across it, its feet up, and over its edge
 * head first down the wall it comes to; any other clinger stops a body's height under the ceiling. A pose on the ceiling
 * is `CEILING_HANG` under it (the storey over it holds a body from 0.3 m under its floor, `ROOM_BELOW`: so the pose is
 * this room's, never the one upstairs).
 */
export const CEILING_HANG = 0.06;
/** Off a ceiling's edge onto its wall, this far down (m): out of the ceiling's hold (`WALL_SLACK_M`). */
const OFF_CEILING_M = 0.05;

/** A room's wall or ceiling a clinger is held on: its normal into the room (down from a ceiling). */
export type RoomFace = {room: IndoorRoom; ceiling: boolean; nx: number; ny: number; nz: number};

/** The room's frame turned into the world (`IndoorIndex.local`'s inverse, for a direction). */
function toWorld(room: IndoorRoom, lx: number, lz: number): {x: number; z: number} {
    const c = Math.cos(room.rot);
    const s = Math.sin(room.rot);
    return {x: lx * c - lz * s, z: lx * s + lz * c};
}

/** The nearest of a room's four walls from inside: how far in from it a point is, its normal into the room (world). */
function nearestSide(room: IndoorRoom, x: number, z: number): {d: number; nx: number; nz: number; lx: number; lz: number; axis: "x" | "z"; sign: 1 | -1} {
    const {lx, lz} = IndoorIndex.local(room, x, z);
    const sides: Array<{d: number; axis: "x" | "z"; sign: 1 | -1}> = [
        {d: room.hw - lx, axis: "x", sign: 1},
        {d: room.hw + lx, axis: "x", sign: -1},
        {d: room.hd - lz, axis: "z", sign: 1},
        {d: room.hd + lz, axis: "z", sign: -1}
    ];
    let best = sides[0];
    for (const side of sides) if (side.d < best.d) best = side;
    const n = best.axis === "x" ? toWorld(room, -best.sign, 0) : toWorld(room, 0, -best.sign);
    return {d: best.d, nx: n.x, nz: n.z, lx, lz, axis: best.axis, sign: best.sign};
}

/** Whether a point on a room's wall at height `y` is in one of its doorways (no wall there). */
function inDoorway(room: IndoorRoom, side: {axis: "x" | "z"; sign: 1 | -1; lx: number}, y: number): boolean {
    if (side.axis !== "z" || y > room.floor + DOOR_HEIGHT) return false;
    return room.doors.some((d) => d.side === side.sign && Math.abs(side.lx - d.u) <= d.w / 2);
}

/**
 * How high up a room's wall a clinger goes (m): where it walks upside down, to just under the ceiling's hold (over it, it
 * is on the ceiling), else its body under the ceiling.
 */
function roomWallTop(room: IndoorRoom, a: Pick<Abilities, "height" | "ceilings">): number {
    return a.ceilings ? room.ceiling - CEILING_HANG - OFF_CEILING_M : room.ceiling - Math.max(a.height, 0.02) - 0.05;
}

/** A point held `hold` in from the room's walls (inside its floor by that much on every side), in the world. */
function heldIn(room: IndoorRoom, x: number, z: number, hold: number): {x: number; z: number} {
    const {lx, lz} = IndoorIndex.local(room, x, z);
    const cx = Math.max(-(room.hw - hold), Math.min(room.hw - hold, lx));
    const cz = Math.max(-(room.hd - hold), Math.min(room.hd - hold, lz));
    const w = toWorld(room, cx, cz);
    return {x: room.x + w.x, z: room.z + w.z};
}

/**
 * Whether a body on its feet at (x, y, z) is held on its room's wall (from inside, at its hold, up off the floor, under
 * the wall's top, not in a doorway) or on its ceiling (a kind that walks upside down, `CEILING_HANG` under it). The
 * validator's and the page's test, as `onWallFace` is outside.
 */
export function onRoomFace(terrain: Terrain, a: Pick<Abilities, "radius" | "height" | "clings" | "ceilings">, x: number, z: number, y: number): RoomFace | null {
    if (!a.clings || !terrain.indoors) return null;
    const room = terrain.indoors.roomAt(x, z, y);
    if (!room || y <= room.floor + FACE_OVER) return null;
    const hold = wallHold(a);
    const side = nearestSide(room, x, z);
    if (a.ceilings && Math.abs(y - (room.ceiling - CEILING_HANG)) <= WALL_SLACK_M && side.d >= hold - WALL_SLACK_M) return {room, ceiling: true, nx: 0, ny: -1, nz: 0};
    if (Math.abs(side.d - hold) > WALL_SLACK_M || y > roomWallTop(room, a) + 0.02 || inDoorway(room, side, y)) return null;
    return {room, ceiling: false, nx: side.nx, ny: 0, nz: side.nz};
}

/** One step for a clinger in a room (as `wallStep`): on its wall, over onto its ceiling and across it, back down. */
export function roomWallStep(room: IndoorRoom, a: Abilities, s: {x: number; y: number; z: number}, yaw: number, amount: number, dt: number): WallMove | null {
    const hold = wallHold(a);
    const hx = Math.sin(yaw);
    const hz = Math.cos(yaw);
    const moving = amount > 0.05;
    const pace = Math.max(a.climb, 0.02) * Math.min(Math.max(amount, 0), 1);
    const ceilY = room.ceiling - CEILING_HANG;
    const top = roomWallTop(room, a);
    const speedOf = (x: number, z: number) => Math.hypot(x - s.x, z - s.z) / dt;
    // On the ceiling: across it its heading's way, at its walk (walking upside down; the server's cap over the ground);
    // at a wall, heading into it, over its edge head first down the wall.
    if (a.ceilings && Math.abs(s.y - ceilY) <= WALL_SLACK_M) {
        if (!moving) return {x: s.x, z: s.z, y: ceilY, speed: 0, clip: "climb", onto: "ceiling"};
        const walk = Math.max(a.walk, 0.01) * Math.min(Math.max(amount, 0), 1);
        const want = {x: s.x + hx * walk * dt, z: s.z + hz * walk * dt};
        const at = heldIn(room, want.x, want.z, hold);
        const side = nearestSide(room, at.x, at.z);
        // (Its stick held on into the wall from there takes it on down, head first: `flip`, the mover's `flipStick`.)
        if (side.d <= hold + 1e-6 && -(hx * side.nx + hz * side.nz) > 0.2) return {x: at.x, z: at.z, y: ceilY - OFF_CEILING_M, speed: speedOf(at.x, at.z), clip: "climb", onto: "face", flip: true};
        return {x: at.x, z: at.z, y: ceilY, speed: speedOf(at.x, at.z), clip: "climb", onto: "ceiling"};
    }
    const side = nearestSide(room, s.x, s.z);
    const atHold = Math.abs(side.d - hold) <= WALL_SLACK_M && !inDoorway(room, side, s.y);
    const held = atHold && s.y > room.floor + FACE_OVER && s.y <= top + 0.02;
    if (!held) {
        // At its foot: pushed into the wall, it starts up; else the ordinary walk (along it, away from it).
        if (!moving || !atHold || -(hx * side.nx + hz * side.nz) < WALL_PUSH) return null;
    }
    // (Held still on the wall its label stays the climb's: the one a watcher draws it on the wall by, `onWallClip`.)
    if (!moving) return {x: s.x, z: s.z, y: s.y, speed: 0, clip: "climb", onto: "face"};
    const into = -(hx * side.nx + hz * side.nz);
    const tx = -side.nz;
    const tz = side.nx;
    const along = hx * tx + hz * tz;
    // Along it (round a corner onto the next wall), at its hold.
    let p = heldIn(room, s.x + tx * along * pace * dt, s.z + tz * along * pace * dt, hold);
    const again = nearestSide(room, p.x, p.z);
    if (again.d > hold + 1e-6) p = {x: p.x - again.nx * (again.d - hold), z: p.z - again.nz * (again.d - hold)};
    let y = s.y + into * pace * dt;
    if (y >= top - 0.005 && into > 0.2) {
        // Over the top onto the ceiling where it holds the wall (a kind that walks upside down; never a hop across, which
        // is faster than it climbs); else it stops there.
        if (a.ceilings) {
            // (Its stick held on up the wall takes it on across the ceiling away from it: `flip`.)
            return {x: p.x, z: p.z, y: ceilY, speed: speedOf(p.x, p.z), clip: "climb", onto: "ceiling", flip: true};
        }
        y = top;
    }
    y = Math.min(y, top);
    // (Up from its foot: held just off the floor from its first step, never put back down by a millimetre.)
    if (into > 0 && y <= room.floor + FACE_OVER * 2) y = room.floor + FACE_OVER * 2;
    if (y <= room.floor + FACE_OVER) return {x: p.x, z: p.z, y: room.floor, speed: speedOf(p.x, p.z), clip: "walk", onto: "ground"};
    return {x: p.x, z: p.z, y, speed: speedOf(p.x, p.z), clip: "climb", onto: "face"};
}

/**
 * The frame a clinger held in a room is drawn in (the page's and a watcher's, from its pose alone): on its ceiling, its
 * feet on it and its back down; on a wall, as `wallFrame` from the room's nearest wall. Null where the pose is in no room
 * or a hand off its walls and ceiling (drawn as before). Room coordinates: the town's (`indoors-town.ts`).
 */
export function roomFrame(rooms: IndoorIndex, x: number, y: number, z: number, yaw: number): WallFrame | null {
    const room = rooms.roomAt(x, z, y);
    if (!room) return null;
    if (Math.abs(y - (room.ceiling - CEILING_HANG)) <= WALL_SLACK_M + 0.01) return {x, y: room.ceiling - DRAWN_SKIN_M, z, nx: 0, ny: -1, nz: 0, tx: Math.sin(yaw), ty: 0, tz: Math.cos(yaw)};
    const side = nearestSide(room, x, z);
    if (side.d > 0.3) return null;
    return wallFrame(x, y, z, yaw, side.nx, side.nz, side.d - DRAWN_SKIN_M);
}
/** Its feet this far off a room's wall or ceiling as drawn (m): on it, never in it. */
const DRAWN_SKIN_M = 0.004;

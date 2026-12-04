/**
 * Indoors on the town island (PC-FEEL, coordinator 70, 2026-12-04: "every free town gecko lives indoors, and the server
 * refuses those starts ... a start at its real spot indoors, with walls, floors and doors as colliders, so it can walk out
 * of the door or climb inside"). Before, a building's inside was blocked cells under its roof and its box one solid: a
 * pet the town draws indoors (by a window, in a home's glass garden room, in a tower's apartment) could not be steered
 * from where it is.
 *
 * A room is a box of floor (its building's footprint less its walls, each storey of a home; a garden room's or an
 * apartment's free floor) between its floor and its ceiling. A body on its feet in it stands on its floor
 * (`terrain.ts` standingCell); its walls are the box's sides, whole but for its doors (a home's front and back doors on
 * its ground floor, `islands/town/doors.ts`); the building's own solid is no wall to it inside (`rules.ts` pathVerdict).
 * Storeys have no stairs here: a pet upstairs keeps to its storey. Flight indoors is not modelled (a bird starts on its
 * feet there).
 *
 * Pure: no DOM, no three, no Node. The rooms are built from the town's plan (`indoors-town.ts`).
 */

import {solidDistance, type Solid} from "@/ark-control/solids";

/** A doorway in a room's wall: on its +z side (`side` 1, a home's front) or its −z side (−1, its back), at local x `u`, `w` wide. */
export type IndoorDoor = {side: 1 | -1; u: number; w: number};

export type IndoorRoom = {
    id: string;
    /** The building (or household) it is in. */
    building: string;
    /** Its box: the middle, the town's turn (`geom.ts` local: x + lx cos − lz sin), and half its floor's width and depth. */
    x: number;
    z: number;
    rot: number;
    hw: number;
    hd: number;
    /** How thick its walls are (m): a doorway is this deep past the floor's edge. */
    wall: number;
    floor: number;
    ceiling: number;
    doors: readonly IndoorDoor[];
};

/** A room holds a body from this far under its floor (a step up its threshold) to its ceiling. */
export const ROOM_BELOW = 0.3;
/**
 * A doorway's height over its room's floor (m): the town's doors are 2.1 m (`render/buildings.ts` door). Over it is the
 * wall's face (a lamp over the front door, a gecko by it): outside, not in the doorway.
 */
export const DOOR_HEIGHT = 2.1;
/** A rise or a drop up to this (m) between a room's floor and the ground at its door is a threshold, stepped over. */
export const THRESHOLD_M = 0.35;

const BUCKET = 16;

export class IndoorIndex {
    readonly rooms: readonly IndoorRoom[];
    private readonly grid = new Map<number, IndoorRoom[]>();
    private readonly ignored = new Map<string, Set<string>>();

    constructor(rooms: readonly IndoorRoom[]) {
        this.rooms = rooms;
        for (const r of rooms) {
            const reach = Math.hypot(r.hw + r.wall, r.hd + r.wall);
            for (let i = Math.floor((r.x - reach) / BUCKET); i <= Math.floor((r.x + reach) / BUCKET); i++) {
                for (let j = Math.floor((r.z - reach) / BUCKET); j <= Math.floor((r.z + reach) / BUCKET); j++) {
                    const k = i * 65536 + j;
                    const list = this.grid.get(k);
                    if (list) list.push(r);
                    else this.grid.set(k, [r]);
                }
            }
        }
    }

    /** A point in a room's own frame. */
    static local(r: IndoorRoom, x: number, z: number): {lx: number; lz: number} {
        const dx = x - r.x;
        const dz = z - r.z;
        const c = Math.cos(r.rot);
        const s = Math.sin(r.rot);
        return {lx: dx * c + dz * s, lz: -dx * s + dz * c};
    }

    /**
     * The top of a room's air at a point (m): its ceiling inside it, its door's head in a doorway (`terrain.ts` roomAir,
     * which reads it here so the atlas's reader imports nothing of this module but its types).
     */
    airTop(r: IndoorRoom, x: number, z: number): number {
        const {lx, lz} = IndoorIndex.local(r, x, z);
        return Math.abs(lx) <= r.hw && Math.abs(lz) <= r.hd ? r.ceiling : r.floor + DOOR_HEIGHT;
    }

    /** The door a local point is in the doorway of (within the wall's thickness, `margin` in from its jambs), or null. */
    static doorway(r: IndoorRoom, lx: number, lz: number, margin = 0): IndoorDoor | null {
        for (const d of r.doors) {
            const out = d.side * lz;
            if (out > r.hd - 1e-6 && out <= r.hd + r.wall + 0.02 && Math.abs(lx - d.u) <= d.w / 2 - margin) return d;
        }
        return null;
    }

    /** The room a body at (x, y, z) is in (on its floor, or in one of its doorways under its door's height), or null. */
    roomAt(x: number, z: number, y: number): IndoorRoom | null {
        const list = this.grid.get(Math.floor(x / BUCKET) * 65536 + Math.floor(z / BUCKET));
        if (!list) return null;
        let best: IndoorRoom | null = null;
        for (const r of list) {
            if (y < r.floor - ROOM_BELOW || y > r.ceiling) continue;
            const {lx, lz} = IndoorIndex.local(r, x, z);
            const inside = Math.abs(lx) <= r.hw && Math.abs(lz) <= r.hd;
            if (!inside && !(y <= r.floor + DOOR_HEIGHT && IndoorIndex.doorway(r, lx, lz))) continue;
            if (!best || r.floor > best.floor) best = r;
        }
        return best;
    }

    /**
     * The room whose door a body of this radius at (x, y, z), outside it, is in front of: its middle within the door's
     * jambs (its radius in), less than its radius out from the wall's outer face, at the room's floor. Its body reaches
     * into the doorway there, not into the wall: the building is no wall to it (`rules.ts` pathVerdict).
     */
    doorAhead(x: number, z: number, y: number, radius: number): IndoorRoom | null {
        const list = this.grid.get(Math.floor(x / BUCKET) * 65536 + Math.floor(z / BUCKET));
        if (!list) return null;
        for (const r of list) {
            if (!r.doors.length || y < r.floor - ROOM_BELOW || y > r.floor + 0.5) continue;
            const {lx, lz} = IndoorIndex.local(r, x, z);
            const rr = Math.min(radius, 0.3);
            for (const d of r.doors) {
                const out = d.side * lz;
                if (out >= r.hd && out <= r.hd + r.wall + radius + 0.05 && Math.abs(lx - d.u) <= d.w / 2 - rr) return r;
            }
        }
        return null;
    }

    /** Whether a body of this radius at (x, z) is clear of its room's walls: inside the floor by its radius, or in a doorway. */
    static clear(r: IndoorRoom, x: number, z: number, radius: number): boolean {
        const {lx, lz} = IndoorIndex.local(r, x, z);
        const rr = Math.min(radius, r.hw * 0.9, r.hd * 0.9);
        if (Math.abs(lx) <= r.hw - rr && Math.abs(lz) <= r.hd - rr) return true;
        // (In a doorway, or on the floor just inside one: clear of its jambs.)
        for (const d of r.doors) {
            const out = d.side * lz;
            if (Math.abs(lx - d.u) <= d.w / 2 - rr && out >= r.hd - rr - 1e-6 && out <= r.hd + r.wall + 0.02 && Math.abs(lx) <= r.hw) return true;
        }
        return false;
    }

    /**
     * The solids a body in this room passes through (its building's, and its garden room's shell): every building solid
     * whose footprint holds the room's middle at its floor's height. Its walls are the room's own (`clear`, `crossing`).
     */
    ignoredOf(r: IndoorRoom, near: (x: number, z: number, reach: number) => readonly Solid[]): ReadonlySet<string> {
        let set = this.ignored.get(r.id);
        if (!set) {
            set = new Set<string>();
            for (const s of near(r.x, r.z, Math.hypot(r.hw, r.hd) + 2)) {
                if (s.kind !== "building" || r.floor + 0.05 < s.y0 - 0.05 || r.floor + 0.05 > s.y1) continue;
                if (solidDistance(s, r.x, r.z) < 0) set.add(s.id);
            }
            this.ignored.set(r.id, set);
        }
        return set;
    }

    /**
     * Whether a step from `a` to `b` (one end in room `r`, the other outside it) goes through one of its doors: the
     * point where it crosses the wall's outer face is within the door, its body's radius in from the jambs.
     */
    static throughDoor(r: IndoorRoom, a: {x: number; z: number}, b: {x: number; z: number}, radius: number): boolean {
        const p = IndoorIndex.local(r, a.x, a.z);
        const q = IndoorIndex.local(r, b.x, b.z);
        const rr = Math.min(radius, 0.3);
        for (const d of r.doors) {
            const face = d.side * (r.hd + r.wall);
            const pa = d.side * p.lz;
            const qa = d.side * q.lz;
            const outer = r.hd + r.wall;
            // (It crosses the outer face, or keeps to the doorway's depth: within the door's width there.)
            let u: number;
            if ((pa - outer) * (qa - outer) <= 0 && Math.abs(qa - pa) > 1e-9) u = p.lx + ((face - p.lz) / (q.lz - p.lz)) * (q.lx - p.lx);
            else if (Math.min(pa, qa) >= r.hd - 0.05 && Math.max(pa, qa) <= outer + 0.3) u = (p.lx + q.lx) / 2;
            else continue;
            if (Math.abs(u - d.u) <= d.w / 2 - rr) return true;
        }
        return false;
    }
}

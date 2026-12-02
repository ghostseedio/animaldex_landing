/**
 * PRACTICE-PEN round 2: where a kept town animal is held, as practice needs it (the owner's sweep, 2026-12-01: 70 tank
 * fish refused at the start "a fish out of the water", and the indoor pets and zoo house residents that could not move).
 * The town draws them in a tank's water, on a cage's tray or a vivarium's substrate, on a room's floor or a zoo house's
 * floor: none of that is in the island's terrain (which has the room's lawn or the house's ground under it, 0.25 m lower,
 * and no water at all in a tank). This is the place as drawn, from the placement's own record: its inside (a box, or a
 * round tank's circle), its floor, its top (the water's surface in a tank or pond, the lid, the room's ceiling), and the
 * water's kind where it holds water.
 *
 * Pure; in the world frame (the town's frame plus `origin`).
 */

import {sub, type Box} from "@/ark-scene/islands/town/geom";
import type {TownPlace} from "@/ark-scene/islands/town/placement";
import {roomCell} from "@/ark-scene/islands/town/home-rooms";
import {zooHouseFrame, ZOO_HOUSE_TYPES, type Tank} from "@/ark-scene/islands/town/tanks";

export type KeptForm = "tank" | "pond" | "cage" | "vivarium" | "room" | "house";

export type KeptPlace = {
    /** Its tank's, display's, room's or zoo house's id (development logs). */
    id: string;
    form: KeptForm;
    /** Its inside, world frame (a box turned `rot` like a town box). */
    box: Box;
    /** A round tank's radius about the box's middle (m), else null. */
    round: number | null;
    /** The floor it stands or swims over (m). */
    floor: number;
    /** The water's surface (a tank, a pond), the lid (a cage, a vivarium) or the ceiling (a room, a zoo house) (m). */
    top: number;
    /** Its water's kind (a tank or a pond), else null: dry. */
    water: "salt" | "fresh" | null;
};

function tankPlace(t: Tank, ox: number, oz: number): KeptPlace {
    // (A hall tank's swimming room: its glass less its rockwork, tank-local.)
    const own: Box = {x: t.x, z: t.z, w: t.w, d: t.d, rot: t.rot};
    const s = t.swim;
    const inner = s ? sub(own, (s.x0 + s.x1) / 2, (s.z0 + s.z1) / 2, s.x1 - s.x0, s.z1 - s.z0) : own;
    return {id: t.id, form: t.form === "pond" ? "pond" : "tank", box: {...inner, x: inner.x + ox, z: inner.z + oz}, round: t.round ?? null, floor: t.floor, top: t.top, water: t.kind};
}

/** Where a kept town animal is held (its placement's record), world frame; null for one that is not held (outdoors). */
export function keptPlaceOf(info: TownPlace | undefined, origin: {x: number; z: number}): KeptPlace | null {
    if (!info) return null;
    const {x: ox, z: oz} = origin;
    const world = (b: Box): Box => ({...b, x: b.x + ox, z: b.z + oz});
    if (info.tank) return tankPlace(info.tank, ox, oz);
    const d = info.display;
    if (d && (d.form === "cage" || d.form === "vivarium")) return {id: d.id, form: d.form, box: world({x: d.x, z: d.z, w: d.w, d: d.d, rot: d.rot}), round: null, floor: d.floor, top: d.top, water: null};
    if (info.room) return {id: `${info.room.room.id}#${info.room.cell}`, form: "room", box: world(roomCell(info.room)), round: null, floor: info.room.room.floor, top: info.room.room.floor + info.room.room.height, water: null};
    const e = info.enclosure;
    if (info.where === "indoor" && e && e.indoor && ZOO_HOUSE_TYPES.has(e.type)) {
        const f = zooHouseFrame(e);
        return {id: e.id, form: "house", box: world(f.inner), round: null, floor: f.floor, top: f.floor + f.height, water: null};
    }
    return null;
}

/** How far inside its place a point is (m: negative outside), its body's `margin` in from the glass or the walls. */
export function keptInside(k: KeptPlace, x: number, z: number): number {
    const dx = x - k.box.x;
    const dz = z - k.box.z;
    if (k.round !== null) return k.round - Math.hypot(dx, dz);
    const c = Math.cos(k.box.rot);
    const s = Math.sin(k.box.rot);
    const lx = dx * c + dz * s;
    const lz = -dx * s + dz * c;
    return Math.min(k.box.w / 2 - Math.abs(lx), k.box.d / 2 - Math.abs(lz));
}

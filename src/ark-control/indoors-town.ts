/**
 * The town's rooms (`indoors.ts`), from its plan: each home's storeys (its houses', terraces' and blocks of flats'
 * footprints less their walls, a storey every `eaves / floors` m from its floor, `tanks.ts` buildingFloor), the ground
 * floor's doors where the town draws them (`doors.ts` homeDoors: a house's and a block's front door, a terrace home's
 * front and back doors), each home's glass garden room and each tower apartment (inside their glass, `home-rooms.ts`).
 * In the town's own frame (the server's atlas and the page's terrain both: `town@0,0`).
 */

import {IndoorIndex, type IndoorDoor, type IndoorRoom} from "@/ark-control/indoors";
import {townPlan, type Building} from "@/ark-scene/islands/town/plan";
import {corners, type Box} from "@/ark-scene/islands/town/geom";
import {townHeight} from "@/ark-scene/islands/town/ground";
import {homeDoors} from "@/ark-scene/islands/town/doors";
import {townHouseholds} from "@/ark-scene/islands/town/areas";
import {homeSites} from "@/ark-scene/islands/town/tanks";
import {gardenRoomOf, towerApartments} from "@/ark-scene/islands/town/home-rooms";

/** A home's walls (m). */
const HOME_WALL = 0.2;
/** A garden room's glass and frame, an apartment's front (m). */
const GLASS = 0.06;
/** A storey's floor slab under the next one (m). */
const SLAB = 0.25;

/** A building's ground floor (`tanks.ts` buildingFloor, `render/buildings.ts`): the highest ground under its corners and middle, + 0.15. */
function buildingFloor(b: Box): number {
    let high = townHeight(b.x, b.z);
    for (const c of corners(b)) high = Math.max(high, townHeight(c.x, c.z));
    return high + 0.15;
}

function homeRooms(b: Building): IndoorRoom[] {
    const floor = buildingFloor(b.at);
    const storey = b.eaves / Math.max(b.floors, 1);
    const doors: IndoorDoor[] = homeDoors(b).map((d) => ({side: d.side === "front" ? 1 : -1, u: d.u, w: d.w}));
    const out: IndoorRoom[] = [];
    for (let k = 0; k < Math.max(b.floors, 1); k++) {
        const f = floor + k * storey;
        out.push({id: `${b.id}~storey${k}`, building: b.id, x: b.at.x, z: b.at.z, rot: b.at.rot, hw: b.at.w / 2 - HOME_WALL, hd: b.at.d / 2 - HOME_WALL, wall: HOME_WALL, floor: f, ceiling: f + storey - SLAB, doors: k === 0 ? doors : []});
    }
    return out;
}

/** A glass room's floor: its shell less its glass (its displays along the back are solids in it, a pet on one leaves it). */
function boxRoom(id: string, building: string, shell: Box, floor: number, height: number): IndoorRoom {
    return {id, building, x: shell.x, z: shell.z, rot: shell.rot, hw: shell.w / 2 - GLASS, hd: shell.d / 2 - GLASS, wall: GLASS, floor, ceiling: floor + height - 0.1, doors: []};
}

let memo: IndoorIndex | null = null;

/** The town's rooms (made once, from the plan). */
export function townIndoors(): IndoorIndex {
    if (memo) return memo;
    const plan = townPlan();
    const rooms: IndoorRoom[] = [];
    for (const b of plan.buildings) if (b.households > 0 && (b.kind === "house" || b.kind === "terrace" || b.kind === "flats")) rooms.push(...homeRooms(b));
    const households = townHouseholds(plan);
    const sites = homeSites(households, plan);
    for (const h of households) {
        const site = sites.get(h.id);
        const room = site ? gardenRoomOf(site, h.kind) : null;
        if (room) rooms.push(boxRoom(room.id, h.id, room.shell, room.floor, room.height));
    }
    for (const a of towerApartments(plan)) rooms.push(boxRoom(a.id, a.building, a.shell, a.floor, a.height));
    memo = new IndoorIndex(rooms);
    return memo;
}

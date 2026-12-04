/**
 * Climbing inside rooms (PC-FEEL #10, coordinator 70, 2026-12-04: "ceilings/overhangs and climbing inside rooms"). On the
 * server's own town terrain, in a home's ground storey: a house gecko pushed into its room's wall goes up it, over the
 * top onto the ceiling, across the ceiling feet up, over its far edge and head first down the far wall to the floor,
 * every pose the server's validator accepts; a clinger that does not walk upside down (an anole) stops under the ceiling;
 * the doorway is no wall.
 */
import "@/lib/ark-control-world-v2";
import assert from "node:assert/strict";
import test, {before} from "node:test";
import {LazyTerrain} from "@/ark-control/terrain";
import {islandSource} from "@/ark-control/islands";
import {abilitiesOf} from "@/ark-control/species";
import {NO_INPUT, startMover, stepMover, type ControlInput, type MoverState} from "@/ark-control/movement";
import {newMotion, validatePose} from "@/ark-control/validate";
import {IndoorIndex, type IndoorRoom} from "@/ark-control/indoors";
import {CEILING_HANG, onRoomFace, roomFrame, wallHold} from "@/ark-control/wall-cling";
import {launchEnclosures} from "@/ark-scene/islands/town/areas";
import {townWorldSampler} from "@/ark-scene/islands/town/sampler";
import {townColliderSet} from "@/ark-scene/islands/town/colliders";

let terrain: LazyTerrain;
let room: IndoorRoom;

before(async () => {
    const open = launchEnclosures();
    terrain = new LazyTerrain(await islandSource("town", townWorldSampler(open, {x: 0, z: 0}, townColliderSet(open, {x: 0, z: 0})), {open, code: "test"}), 1 << 21);
    room = terrain.indoors!.rooms.find((r) => r.id.endsWith("~storey0") && r.doors.length > 0 && r.hw > 2 && r.hd > 2)!;
    assert.ok(room);
});

const GECKO = "common-house-gecko";
const factsOf = (slug: string) => ({id: "a", slug, zone: "farm_garden" as const, area: "house" as const, enclosure: null});
const at = (lx: number, lz: number) => ({x: room.x + lx * Math.cos(room.rot) - lz * Math.sin(room.rot), z: room.z + lx * Math.sin(room.rot) + lz * Math.cos(room.rot)});
/** A world direction from a direction in the room's frame. */
const dir = (lx: number, lz: number) => {
    const p = at(lx, lz);
    const o = at(0, 0);
    return {dirX: p.x - o.x, dirZ: p.z - o.z};
};

/**
 * Steer `slug` from its pose with each leg's input for its seconds, validating at 10 Hz as the server. The stick is held
 * as the page holds it, through its view: over a ceiling's edge the view turns over with the body (`turnOvers`), so the
 * same keys held point the other way in the world.
 */
function run(slug: string, start: {x: number; y: number; z: number; yaw: number}, legs: Array<[number, Partial<ControlInput>]>, onFrame?: (s: MoverState) => void) {
    const ctx = {a: abilitiesOf(slug), facts: factsOf(slug), terrain, sig: null};
    let s = startMover({...start, mode: "ground"}, ctx);
    const t0 = 1_000_000;
    const m = newMotion({x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: 0, roll: 0, mode: s.mode, clip: "idle", speed: 0}, t0);
    const rejected: string[] = [];
    let frame = 0;
    for (const [secs, input] of legs) {
        for (let i = 0; i < 60 * secs; i++) {
            const turned = (s.turnOvers ?? 0) % 2 ? -1 : 1;
            const held = {...NO_INPUT, amount: 1, ...input};
            s = stepMover(s, {...held, dirX: held.dirX * turned, dirZ: held.dirZ * turned}, 1 / 60, ctx);
            frame++;
            onFrame?.(s);
            if (frame % 6) continue;
            const now = t0 + Math.round((frame / 60) * 1000);
            const v = validatePose(m, {seq: (m.last.seq + 1) & 0xffff, t: now, x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: s.pitch, roll: s.roll, mode: s.mode, clip: s.clip, speed: s.speed, flags: 0}, now, ctx);
            if (v.kind === "reject") rejected.push(`${v.reason} at ${s.x.toFixed(2)},${s.y.toFixed(2)},${s.z.toFixed(2)} ${s.mode} ${s.clip}`);
        }
    }
    return {s, rejected};
}

test("a house gecko goes up its room's wall, across the ceiling feet up, and head first down the far wall to the floor", () => {
    const a = abilitiesOf(GECKO);
    assert.ok(a.clings && a.ceilings, "a gecko walks upside down (its behaviour data's surface \"upside\")");
    const hold = wallHold(a);
    // On the floor, a hand in from the +x wall (no door on the x walls), facing it.
    const start = at(room.hw - hold, 0);
    const east = dir(1, 0);
    const seen = {face: 0, ceiling: 0, top: -Infinity, downFar: false};
    const {s, rejected} = run(GECKO, {...start, y: room.floor, yaw: Math.atan2(east.dirX, east.dirZ)}, [
        [12 + (room.hw * 2) / a.walk + 3 + 12, east]
    ], (st) => {
        const f = onRoomFace(terrain, a, st.x, st.z, st.y);
        if (f?.ceiling) seen.ceiling++;
        else if (f) seen.face++;
        seen.top = Math.max(seen.top, st.y);
        // (Down the far wall to the floor, after the ceiling.)
        if (seen.ceiling > 60 && Math.abs(st.y - room.floor) < 0.02 && IndoorIndex.local(room, st.x, st.z).lx < -(room.hw - hold - 0.05)) seen.downFar = true;
    });
    assert.deepEqual(rejected.slice(0, 5), [], `the server refused ${rejected.length} of its poses`);
    assert.ok(seen.face > 60, `on a wall (${seen.face} frames)`);
    assert.ok(seen.ceiling > 60, `on the ceiling (${seen.ceiling} frames)`);
    assert.ok(Math.abs(seen.top - (room.ceiling - CEILING_HANG)) < 1e-6, `its feet on the ceiling (${seen.top.toFixed(3)}, ceiling ${room.ceiling.toFixed(3)})`);
    assert.ok(seen.downFar, "head first down the far wall to the floor");
    // (The keys held on the same way all along, it walks on across the floor away from that wall: the way it was going.)
    assert.equal(s.turnOvers, 2, "turned over twice: onto the ceiling and off it");
    assert.ok(Math.abs(s.y - room.floor) < 0.02, `on the floor (${s.y.toFixed(2)})`);
    assert.equal(terrain.indoors!.roomAt(s.x, s.z, s.y)?.id, room.id, "in its room all the way");
});

test("a clinger that does not walk upside down (an anole) stops under the ceiling; the doorway is no wall", () => {
    const ANOLE = "green-anole";
    const a = abilitiesOf(ANOLE);
    assert.ok(a.clings && !a.ceilings);
    const hold = wallHold(a);
    const start = at(room.hw - hold, 0);
    const east = dir(1, 0);
    let top = -Infinity;
    const {rejected} = run(ANOLE, {...start, y: room.floor, yaw: Math.atan2(east.dirX, east.dirZ)}, [[(room.ceiling - room.floor) / a.climb + 3, east]], (st) => (top = Math.max(top, st.y)));
    assert.deepEqual(rejected.slice(0, 5), []);
    assert.ok(top < room.ceiling - a.height && top > room.ceiling - a.height - 0.2, `under the ceiling (${top.toFixed(2)}, ceiling ${room.ceiling.toFixed(2)})`);
    // In the doorway, at the wall's line: no face to hold.
    const door = room.doors[0];
    const p = at(door.u, door.side * (room.hd - wallHold(abilitiesOf(GECKO))));
    assert.equal(onRoomFace(terrain, abilitiesOf(GECKO), p.x, p.z, room.floor + 1), null, "the doorway");
    const q = at(door.u + door.w / 2 + 0.3, door.side * (room.hd - wallHold(abilitiesOf(GECKO))));
    assert.ok(onRoomFace(terrain, abilitiesOf(GECKO), q.x, q.z, room.floor + 1), "the wall by it");
});

test("drawn (the page and a watcher, from its pose): on the ceiling its back down, its feet on it; on a wall its feet on the wall", () => {
    const a = abilitiesOf(GECKO);
    const mid = at(0, 0);
    const c = roomFrame(terrain.indoors!, mid.x, room.ceiling - CEILING_HANG, mid.z, 0)!;
    assert.deepEqual([c.nx, c.ny, c.nz], [0, -1, 0]);
    assert.ok(Math.abs(c.y - room.ceiling) < 0.01, "its feet on the ceiling");
    const hold = wallHold(a);
    const by = at(room.hw - hold, 0);
    const w = roomFrame(terrain.indoors!, by.x, room.floor + 1, by.z, 0)!;
    const inward = dir(-1, 0);
    assert.ok(Math.abs(w.nx - inward.dirX) < 1e-6 && Math.abs(w.nz - inward.dirZ) < 1e-6 && w.ny === 0, "its back into the room");
    const wall = at(room.hw, 0);
    assert.ok(Math.hypot(w.x - wall.x, w.z - wall.z) < 0.01, "its feet on the wall");
    const far = at(0, 0);
    assert.equal(roomFrame(terrain.indoors!, far.x, room.floor + 1, far.z, 0), null, "in the middle of the room, in the air: none");
});

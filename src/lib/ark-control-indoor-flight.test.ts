/**
 * Flight indoors on the town island (PC-FEEL #10, coordinator 70, 2026-12-04: "a bird starting indoors must not rise
 * through floors"). On the server's own town terrain: a sparrow on the floor of a home's ground storey takes off and
 * flaps up: it stays under the room's ceiling (never into the storey over it), every pose the server's validator accepts;
 * it flies out of the front door; a path from the room up through its ceiling, or out through its wall, is refused.
 */
import "@/lib/ark-control-world-v2";
import assert from "node:assert/strict";
import test, {before} from "node:test";
import {LazyTerrain, ROOM_AIR_UNDER, standingCell} from "@/ark-control/terrain";
import {islandSource} from "@/ark-control/islands";
import {abilitiesOf} from "@/ark-control/species";
import {NO_INPUT, startMover, stepMover, type ControlInput} from "@/ark-control/movement";
import {newMotion, validatePose} from "@/ark-control/validate";
import {pathVerdict} from "@/ark-control/rules";
import {IndoorIndex, type IndoorRoom} from "@/ark-control/indoors";
import {launchEnclosures} from "@/ark-scene/islands/town/areas";
import {townWorldSampler} from "@/ark-scene/islands/town/sampler";
import {townColliderSet} from "@/ark-scene/islands/town/colliders";

let terrain: LazyTerrain;
/** A home's ground storey with a door and a storey over it. */
let room: IndoorRoom;

before(async () => {
    const open = launchEnclosures();
    terrain = new LazyTerrain(await islandSource("town", townWorldSampler(open, {x: 0, z: 0}, townColliderSet(open, {x: 0, z: 0})), {open, code: "test"}), 1 << 21);
    const rooms = terrain.indoors!.rooms;
    room = rooms.find((r) => r.id.endsWith("~storey0") && r.doors.length > 0 && rooms.some((o) => o.building === r.building && o.id.endsWith("~storey1")) && r.hw > 2 && r.hd > 2)!;
    assert.ok(room, "a two-storey home with a door");
});

const SPARROW = "eurasian-tree-sparrow";
const facts = {id: "s", slug: SPARROW, zone: "farm_garden" as const, area: "house" as const, enclosure: null};
const ctxOf = () => ({a: abilitiesOf(SPARROW), facts, terrain, sig: null});
/** A point in the room's frame, in the world. */
const at = (lx: number, lz: number) => ({x: room.x + lx * Math.cos(room.rot) - lz * Math.sin(room.rot), z: room.z + lx * Math.sin(room.rot) + lz * Math.cos(room.rot)});

/** Move the sparrow from its pose with each leg's input for its seconds, validating at 10 Hz as the server. */
function run(start: {x: number; y: number; z: number; mode: "ground" | "air"; yaw?: number}, legs: Array<[number, Partial<ControlInput>]>) {
    const ctx = ctxOf();
    let s = startMover({yaw: 0, ...start}, ctx);
    const t0 = 1_000_000;
    const m = newMotion({x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: 0, roll: 0, mode: s.mode, clip: "idle", speed: 0}, t0);
    const rejected: string[] = [];
    let highest = -Infinity;
    let frame = 0;
    for (const [secs, input] of legs) {
        for (let i = 0; i < 60 * secs; i++) {
            s = stepMover(s, {...NO_INPUT, ...input}, 1 / 60, ctx);
            frame++;
            if (IndoorIndex.clear(room, s.x, s.z, 0)) highest = Math.max(highest, s.y);
            if (frame % 6) continue;
            const now = t0 + Math.round((frame / 60) * 1000);
            const v = validatePose(m, {seq: (m.last.seq + 1) & 0xffff, t: now, x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: s.pitch, roll: s.roll, mode: s.mode, clip: s.clip, speed: s.speed, flags: 0}, now, ctx);
            if (v.kind === "reject") rejected.push(`${v.reason} at ${s.x.toFixed(2)},${s.y.toFixed(2)},${s.z.toFixed(2)} ${s.mode}`);
        }
    }
    return {s, rejected, highest};
}

test("in the air in a room: its floor and its ceiling (before: the building's cell, the roof's)", () => {
    const p = at(0, 0);
    const {cell, ground} = standingCell(terrain, p.x, p.z, "air", room.floor + 1);
    assert.equal(cell?.indoor, room.id);
    assert.equal(ground, room.floor);
    assert.equal(cell?.eaveCeiling, room.ceiling - ROOM_AIR_UNDER);
});

test("a sparrow on its floor takes off and flaps up: under the ceiling, never into the storey over it, every pose accepted", () => {
    const p = at(0, 0);
    const {s, rejected, highest} = run({x: p.x, y: room.floor, z: p.z, mode: "ground"}, [[0.1, {takeoff: true}], [3, {vertical: 1, flap: true}]]);
    assert.deepEqual(rejected.slice(0, 5), [], `the server refused ${rejected.length} of its poses`);
    assert.equal(s.mode, "air", "it took off");
    assert.ok(highest > room.floor + 1, `it rose (${highest.toFixed(2)})`);
    assert.ok(highest <= room.ceiling - ROOM_AIR_UNDER + 1e-6, `under the ceiling (${highest.toFixed(2)}, ceiling ${room.ceiling.toFixed(2)})`);
});

test("it flies out of the front door; up through the ceiling or out through the wall is refused", () => {
    const door = room.doors[0];
    const a = abilitiesOf(SPARROW);
    const y = room.floor + 1.2;
    const inside = at(door.u, door.side * (room.hd - 1));
    const outside = at(door.u, door.side * (room.hd + room.wall + 1.5));
    assert.equal(pathVerdict(a, facts, terrain, {...inside, y, mode: "air"}, {...outside, y, mode: "air"}), null, "out of the door");
    assert.ok(pathVerdict(a, facts, terrain, {...inside, y, mode: "air"}, {...inside, y: room.ceiling + 0.6, mode: "air"}), "up through the ceiling: refused");
    const wall = at(room.hw + room.wall + 1.5, 0);
    const near = at(room.hw - 1, 0);
    assert.ok(pathVerdict(a, facts, terrain, {...near, y, mode: "air"}, {...wall, y, mode: "air"}), "out through the wall: refused");
    // Steered out: toward the door and through it, every pose accepted.
    const out = {x: outside.x - inside.x, z: outside.z - inside.z};
    const len = Math.hypot(out.x, out.z);
    const {s, rejected} = run({...inside, y, mode: "air", yaw: Math.atan2(out.x, out.z)}, [[3, {dirX: out.x / len, dirZ: out.z / len, amount: 1}]]);
    assert.deepEqual(rejected.slice(0, 5), [], `the server refused ${rejected.length} of its poses`);
    const local = IndoorIndex.local(room, s.x, s.z);
    assert.ok(terrain.indoors!.roomAt(s.x, s.z, s.y) === null && door.side * local.lz > room.hd + room.wall, `outside (${local.lx.toFixed(2)}, ${local.lz.toFixed(2)}, ${s.y.toFixed(2)} ${s.mode} ${s.blocked ?? ""}; door at ${door.u.toFixed(2)} ${door.w} wide, hd ${room.hd.toFixed(2)})`);
});

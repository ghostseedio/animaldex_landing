/**
 * A spider's silk drop (PC-FEEL #10, coordinator 70, 2026-12-04: "spider silk drop (drawn, every viewer)"). On the
 * server's own town terrain, in a home's ground storey: a house spider on its room's ceiling, pressed down, lets itself
 * down on its dragline straight under where it held, at the measured drop's pace at most; let go it hangs; pressed up it
 * climbs the line; down to the floor it stands there; every pose the server's validator accepts. A gecko on the same
 * ceiling has no line; a tarantula is no silk dropper; off its line (a pose sideways) the server refuses it.
 */
import "@/lib/ark-control-world-v2";
import assert from "node:assert/strict";
import test, {before} from "node:test";
import {LazyTerrain} from "@/ark-control/terrain";
import {islandSource} from "@/ark-control/islands";
import {abilitiesOf} from "@/ark-control/species";
import {NO_INPUT, startMover, stepMover, type ControlInput, type MoverState} from "@/ark-control/movement";
import {newMotion, validatePose, type Motion} from "@/ark-control/validate";
import {type IndoorRoom} from "@/ark-control/indoors";
import {CEILING_HANG} from "@/ark-control/wall-cling";
import {SILK_DROP_MS, SILK_PITCH} from "@/ark-control/silk-drop";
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

const SPIDER = "common-house-spider";
const factsOf = (slug: string) => ({id: "a", slug, zone: "farm_garden" as const, area: "house" as const, enclosure: null});

type Run = {s: MoverState; m: Motion; frame: number; rejected: string[]; ys: number[]};

/** From the middle of its room's ceiling, steered with each leg's input for its seconds, validated at 10 Hz as the server. */
function start(slug: string): Run & {ctx: {a: ReturnType<typeof abilitiesOf>; facts: ReturnType<typeof factsOf>; terrain: LazyTerrain; sig: null}} {
    const ctx = {a: abilitiesOf(slug), facts: factsOf(slug), terrain, sig: null};
    const s = startMover({x: room.x, z: room.z, y: room.ceiling - CEILING_HANG, yaw: 0, mode: "ground"}, ctx);
    const m = newMotion({x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: 0, roll: 0, mode: s.mode, clip: "climb", speed: 0}, 1_000_000);
    return {s, m, frame: 0, rejected: [], ys: [], ctx};
}

function legs(r: ReturnType<typeof start>, plan: Array<[number, Partial<ControlInput>]>): void {
    for (const [secs, input] of plan) {
        for (let i = 0; i < Math.round(60 * secs); i++) {
            r.s = stepMover(r.s, {...NO_INPUT, ...input}, 1 / 60, r.ctx);
            r.frame++;
            r.ys.push(r.s.y);
            if (r.frame % 6) continue;
            const now = 1_000_000 + Math.round((r.frame / 60) * 1000);
            const s = r.s;
            const v = validatePose(r.m, {seq: (r.m.last.seq + 1) & 0xffff, t: now, x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: s.pitch, roll: s.roll, mode: s.mode, clip: s.clip, speed: s.speed, flags: 0}, now, r.ctx);
            if (v.kind === "reject") r.rejected.push(`${v.reason} at ${s.x.toFixed(2)},${s.y.toFixed(2)},${s.z.toFixed(2)} ${s.mode} ${s.clip}`);
            else assert.ok(Math.abs(r.m.last.y - s.y) < 1e-6, `the server keeps its height on the line (${r.m.last.y.toFixed(3)} for ${s.y.toFixed(3)})`);
        }
    }
}

test("a house spider on its room's ceiling lets itself down on its line, hangs, climbs back, and drops to the floor", () => {
    const r = start(SPIDER);
    assert.ok(r.ctx.a.silk && r.ctx.a.ceilings);
    const top = r.s.y;
    const at = {x: r.s.x, z: r.s.z};
    // Down a second: on its line, straight under where it held, head down, no faster than the measured drop.
    legs(r, [[1, {vertical: -1}]]);
    assert.equal(r.s.clip, "hang");
    assert.ok(r.s.silk, "on its line");
    assert.equal(r.s.pitch, SILK_PITCH);
    assert.deepEqual([r.s.x, r.s.z], [at.x, at.z], "straight under where it let go");
    const dropped = top - r.s.y;
    assert.ok(dropped > SILK_DROP_MS * 0.8 && dropped <= SILK_DROP_MS + 1e-9, `down ${dropped.toFixed(3)} m in 1 s`);
    // Let go: it hangs where it is.
    const hung = r.s.y;
    legs(r, [[1, {}]]);
    assert.equal(r.s.y, hung, "hangs still");
    assert.equal(r.s.clip, "hang");
    // Up: it climbs its line at its climb.
    legs(r, [[2, {vertical: 1}]]);
    const up = r.s.y - hung;
    assert.ok(up > 0 && up <= Math.max(r.ctx.a.climb, r.ctx.a.walk * 0.5) * 2 + 1e-9, `up ${up.toFixed(3)} m in 2 s`);
    // Down to the floor: it stands on it, off its line.
    legs(r, [[(room.ceiling - room.floor) / SILK_DROP_MS + 1, {vertical: -1}], [0.5, {}]]);
    assert.ok(Math.abs(r.s.y - room.floor) < 1e-6, `on the floor (${r.s.y.toFixed(3)})`);
    assert.equal(r.s.silk, undefined);
    assert.notEqual(r.s.clip, "hang");
    assert.equal(r.s.pitch, 0);
    assert.deepEqual(r.rejected.slice(0, 5), [], `the server refused ${r.rejected.length} of its poses`);
    // Never sideways off its line on the way.
    assert.equal(terrain.indoors!.roomAt(r.s.x, r.s.z, r.s.y)?.id, room.id);
});

test("up its line all the way, it is back on its ceiling where it let go", () => {
    const r = start(SPIDER);
    const top = r.s.y;
    legs(r, [[0.3, {vertical: -1}], [(SILK_DROP_MS * 0.3) / Math.max(r.ctx.a.climb, r.ctx.a.walk * 0.5) + 2, {vertical: 1}]]);
    assert.ok(Math.abs(r.s.y - top) < 1e-6, `at the top (${r.s.y.toFixed(3)} for ${top.toFixed(3)})`);
    assert.equal(r.s.silk, undefined);
    assert.equal(r.s.clip, "climb");
    assert.deepEqual(r.rejected.slice(0, 5), []);
});

test("no line for a gecko or a tarantula; off its line, or faster than a drop, the server refuses the pose", () => {
    assert.equal(abilitiesOf("common-house-gecko").silk, false);
    assert.ok(!abilitiesOf("goliath-birdeater").silk, "a tarantula");
    const g = start("common-house-gecko");
    const top = g.s.y;
    legs(g, [[1, {vertical: -1}]]);
    assert.ok(Math.abs(g.s.y - top) < 1e-6 && g.s.clip !== "hang", "the gecko stays on its ceiling");
    // A spider's pose on a line sideways of where it held: refused.
    const r = start(SPIDER);
    legs(r, [[0.5, {vertical: -1}]]);
    const s = r.s;
    const now = 1_000_000 + Math.round(((r.frame + 6) / 60) * 1000);
    const side = validatePose(r.m, {seq: (r.m.last.seq + 1) & 0xffff, t: now, x: s.x + 0.3, y: s.y - 0.05, z: s.z, yaw: s.yaw, pitch: s.pitch, roll: 0, mode: "ground", clip: "hang", speed: 0.5, flags: 0}, now, r.ctx);
    assert.ok(side.kind === "reject" || Math.abs(r.m.last.y - (s.y - 0.05)) > 0.1, "sideways off its line: not held there");
    const r2 = start(SPIDER);
    legs(r2, [[0.5, {vertical: -1}]]);
    const s2 = r2.s;
    const now2 = 1_000_000 + Math.round(((r2.frame + 6) / 60) * 1000);
    const fast = validatePose(r2.m, {seq: (r2.m.last.seq + 1) & 0xffff, t: now2, x: s2.x, y: s2.y - 1, z: s2.z, yaw: s2.yaw, pitch: s2.pitch, roll: 0, mode: "ground", clip: "hang", speed: 10, flags: 0}, now2, r2.ctx);
    assert.ok(fast.kind === "reject" || Math.abs(r2.m.last.y - (s2.y - 1)) > 0.1, "a metre in a tenth of a second: not on its line");
});

test("drawn for every viewer: on its line at its height, head down, its line up to where it let go; the lines drawn and gone", async () => {
    const {remoteAt, remoteDoing} = await import("@/ark-scene/control/scene-watch");
    const {SilkThreads, STALE_S} = await import("@/ark-scene/silk-threads");
    const d = {x: 1, y: 2.1, z: 3, yaw: 0.5, pitch: SILK_PITCH, roll: 0, mode: "ground", clip: "hang", speed: 0.5, flags: 0, seq: 1, extrapolated: false, stale: false} as unknown as Parameters<typeof remoteAt>[0];
    const at = remoteAt(d, {x: 10, z: 20}, true, () => 0, 2.9);
    assert.equal(at.base, 2.1, "at its height on the line, never set on the ground under it");
    assert.equal(at.pitch, SILK_PITCH, "head down");
    assert.equal(at.silk, 2.9, "its line up to where it let go");
    assert.deepEqual([at.x, at.z], [11, 23]);
    assert.equal(remoteDoing(d), "On its silk line");
    // (A watcher who came in while it was on its line: up to its own height at least.)
    assert.equal(remoteAt(d, {x: 0, z: 0}, true, () => 0, null).silk, 2.1);
    // (Not a clinger's "hang" on its feet: no line.)
    assert.equal(remoteAt(d, {x: 0, z: 0}, false, () => 0, 2.9).silk, undefined);
    let now = 100;
    const threads = new SilkThreads(() => now);
    threads.set("a", 1, 2.1, 3, 2.9);
    threads.flush();
    assert.equal(threads.count(), 1);
    const p = threads.mesh.geometry.getAttribute("position");
    assert.deepEqual([p.getY(0), p.getY(1)], [Math.fround(2.1), Math.fround(2.9)]);
    now += STALE_S + 0.01;
    threads.flush();
    assert.equal(threads.count(), 0, "not set again: gone");
    threads.dispose();
});

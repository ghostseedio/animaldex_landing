import "@/lib/ark-world-v3-first";
import assert from "node:assert/strict";
import test, {before} from "node:test";
import {CELL, LazyTerrain, type CellSource} from "@/ark-control/terrain";
import {openIsland} from "@/ark-control/islands";
import {NO_INPUT} from "@/ark-control/movement";
import {worldSampler, type ArkWorldSampler} from "@/ark-scene/world-sampler";
import {arkWorld} from "@/ark-scene/world";
import type {Collider} from "@/ark-scene/collide/colliders";
import {PracticeRoom, type PracticeFrame} from "@/ark-practice/room";
import {practiceWildSource} from "@/ark-practice/terrain";

/**
 * The owner, 2026-12-02, practice on the v3 wild island: a stone centipede on open sand with pebbles, and a mangrove crab
 * on a boulder at the shore, each "It can't go there" whichever way it was pushed. The steering cells were blocked whole
 * by the walk grid's margins (1.25 m round every rock's box) and by any solid over a cell's middle; v3's landforms (a
 * butte's or a mesa's collider is its footprint's circle, wider at the foot than the drawn piece, its scree apron inside
 * it) and its boulders stand where the scene draws small animals. The wild island's solids are judged exactly (the body
 * against the shapes), on the page (practice) and the server (the atlas); no wild cell is blocked whole, and a body in a
 * blocked cell (the town's) may leave it (`rules.ts` leavesBlocked).
 */

let sampler: ArkWorldSampler;
let server: CellSource;
let page: LazyTerrain;

before(async () => {
    server = await openIsland("wild", {code: "test"});
    sampler = worldSampler();
    page = new LazyTerrain(practiceWildSource(sampler.half ?? server.half, sampler));
});

const colliders = () => sampler.colliders!.list as readonly Collider[];

/** Steps a room `seconds` at 60 fps with one push; the last frame and every notice seen. */
function push(room: PracticeRoom, dir: [number, number], seconds: number, t0 = 0): {frame: PracticeFrame; notices: Set<string>; t: number} {
    let t = t0;
    let frame: PracticeFrame | null = null;
    const notices = new Set<string>();
    for (let i = 0; i < Math.round(seconds * 60); i++) {
        t += 1000 / 60;
        frame = room.step({...NO_INPUT, dirX: dir[0], dirZ: dir[1], amount: 1}, 1 / 60, t);
        if (frame.notice) notices.add(frame.notice);
    }
    return {frame: frame!, notices, t};
}

test("v3: the page's wild cells are the server's (its solids, its water); none blocked whole", () => {
    assert.equal(arkWorld(), "v3");
    const serverCells = new LazyTerrain(server, 1 << 16);
    let blocked = 0;
    for (let k = 0; k < 400; k++) {
        const x = Math.sin(k * 12.9898) * server.half * 0.9;
        const z = Math.cos(k * 78.233) * server.half * 0.9;
        const a = page.cell(x, z)!;
        const b = serverCells.cell(x, z)!;
        assert.deepEqual({...a, island: undefined}, {...b, island: undefined}, `cell at ${x.toFixed(1)}, ${z.toFixed(1)}`);
        if (a.flags & CELL.BLOCKED) blocked++;
    }
    assert.equal(blocked, 0, "no wild cell is blocked whole: its solids are judged exactly");
    assert.ok(page.solids && page.solids.list.length === server.solids!.length, "the page has the island's solids");
});

test("a stone centipede in a desert landform's scree apron walks out (the owner's 'It can't go there')", () => {
    const piece = colliders().find((c) => c.id.startsWith("landform:") && c.shape === "circle" && sampler.zoneAt(c.cx, c.cz) === "desert");
    assert.ok(piece && piece.shape === "circle", "a desert landform");
    // Inside its collider's circle (0.85 of the piece's widest), where the scene draws the open sand of its apron.
    const x = piece.cx + piece.r * 0.92;
    const z = piece.cz;
    const cell = page.cell(x, z)!;
    assert.ok(!(cell.flags & CELL.BLOCKED) && cell.flags & CELL.WALK, `its cell is walkable (flags ${cell.flags})`);
    for (const dir of [[1, 0], [0, 1], [0, -1]] as Array<[number, number]>) {
        const room = new PracticeRoom({animal: {id: "00000000-0000-4000-8000-0000000000c1", slug: "stone-centipede", zone: "desert", area: null}, start: {x, z, yaw: 0, y: sampler.heightAt(x, z)}, terrain: page, now: 0, log: () => undefined, colliders: sampler.colliders ?? null});
        const {frame, notices} = push(room, dir, 2);
        const moved = Math.hypot(frame.x - x, frame.z - z);
        assert.ok(moved > 0.04, `pushed ${dir}: moved ${moved.toFixed(3)} m`);
        assert.ok(!notices.has("terrain"), `pushed ${dir}: no "It can't go there" (${Array.from(notices)})`);
        assert.equal(frame.corrections, 0, `pushed ${dir}: nothing refused by the pose check`);
    }
});

test("a mangrove crab drawn on a boulder at the shore is never refused: it climbs down and walks off", () => {
    const rock = colliders().find(
        (c) =>
            c.kind === "rock" &&
            c.id.startsWith("rock:decor") &&
            c.y1 - sampler.heightAt(c.cx, c.cz) > 0.5 &&
            [[2, 0], [-2, 0], [0, 2], [0, -2], [3, 0], [-3, 0], [0, 3], [0, -3]].some(([dx, dz]) => (page.cell(c.cx + dx, c.cz + dz)?.depth ?? 0) > 0)
    );
    assert.ok(rock, "a boulder at the water's edge");
    const x = rock.cx;
    const z = rock.cz;
    const ground = sampler.heightAt(x, z);
    const lines: string[] = [];
    const room = new PracticeRoom({animal: {id: "00000000-0000-4000-8000-0000000000c2", slug: "mangrove-crab", zone: "seashore", area: null}, start: {x, z, yaw: 0, y: ground + (rock.y1 - ground) * 0.6}, terrain: page, now: 0, log: (l) => lines.push(l), colliders: sampler.colliders ?? null});
    // (PC-FEEL, 2026-12-04: down at its measured climb, 4.8 cm a second (`arthropod-paces.json`, crabs), the 4.8 m boulder
    // takes it 61 s: the budget is 90 s.)
    const down = push(room, [0, -1], 90);
    assert.ok(!down.notices.has("terrain"), `no "It can't go there" (${Array.from(down.notices)})`);
    assert.equal(down.frame.corrections, 0, `nothing refused by the pose check: ${lines.join("; ")} (${rock.id} top ${rock.y1.toFixed(2)} ground ${ground.toFixed(2)}, at y ${down.frame.y.toFixed(2)} ${down.frame.mode})`);
    assert.equal(down.frame.mode, "ground", "down on the ground");
    const off = push(room, [0, -1], 10, down.t);
    assert.ok(Math.hypot(off.frame.x - x, off.frame.z - z) > 0.3, "it walks off");
    assert.equal(off.frame.corrections, 0, "nothing refused by the pose check");
});

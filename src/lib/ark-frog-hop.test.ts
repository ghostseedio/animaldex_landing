/**
 * A steered common frog's hops are never put back (the owner, 2026-12-05: it "hops but then flashes back a step").
 * The server's leap check (`validate.ts`) refused any pose still in a leap past its flat ground's arc time: a hop off a
 * bank, down to lower ground or to the water's edge, was still falling then, so it was refused and the frog set back where
 * it left from (a CORRECTION, practice's and live's alike). Past the arc's time a leap now only comes down, as a body
 * falls; one held up in the air is still refused (no higher
 * than a fall from the arc's top, lower each pose).
 */
import assert from "node:assert/strict";
import test from "node:test";
import {CELL, CELL_SIZE, WATER_KIND, type Terrain, type TerrainCell} from "@/ark-control/terrain";
import {SolidIndex} from "@/ark-control/solids";
import {NO_INPUT} from "@/ark-control/movement";
import {ControlMover, ControlWorld} from "@/ark-scene/control/mover";
import {setSeaLevelSource} from "@/ark-control/sea-level";

// (The sea at its mean, as these fixtures were made for: at the wall clock's high water (+0.2 to +0.35 m) the flat fixture ground
// is awash and the frog makes no hop ("0 hops"), on main some hours of the day. PC-FEEL for coordinator 70, 12-06; the tide's own
// cases: ark-sea-tide, ark-tide-shore.)
setSeaLevelSource(() => 0);

const HALF = 50;
/** Flat ground at `high` m west of x = `edge`, east of it `low` m (fresh water `pool` m deep over it when `pool` > 0). */
function bank(high: number, low: number, edge: number, pool = 0): Terrain {
    const middle = (i: number) => -HALF + (i + 0.5) * CELL_SIZE;
    const cellOf = (i: number): TerrainCell => {
        const east = middle(i) >= edge;
        const h = east ? low - pool : high;
        const depth = east ? pool : 0;
        return {height: h, slope: 0, depth, water: depth > 0 ? WATER_KIND.FRESH : WATER_KIND.NONE, flags: depth > 0 ? CELL.WATER : CELL.WALK, climbTop: 0, zone: "wetland", area: null, pen: null, surface: depth > 0 ? low : h, floor: h, canopy: -Infinity} as unknown as TerrainCell;
    };
    const index = (x: number) => Math.floor((x + HALF) / CELL_SIZE);
    return {island: "wild", half: HALF, solids: new SolidIndex([]), trees: null, height: (x: number) => cellOf(index(x)).height, cell: (x: number) => cellOf(index(x))} as unknown as Terrain;
}

/** Hops east from x = -1 (a hop every 1.2 s while held east) for `seconds`; the server's corrections and where it ended. */
function hops(t: Terrain, seconds: number) {
    const world = ControlWorld.of({wild: {terrain: t}});
    let clock = 0;
    const m = new ControlMover(world, {id: "00000000-0000-4000-8000-0000000000f8", slug: "common-frog", zone: "wetland", area: null}, {x: -1, z: 0.3, yaw: Math.PI / 2}, {selfCheck: true, now: () => clock});
    let pose = m.pose();
    let leaps = 0;
    let lastClip = pose.clip;
    for (let i = 0; i < seconds * 60; i++) {
        clock += 1000 / 60;
        const jump = i % 72 === 20;
        pose = m.step({...NO_INPUT, dirX: 1, dirZ: 0, amount: 1, jump}, 1 / 60);
        if (pose.clip === "leap" && lastClip !== "leap") leaps++;
        lastClip = pose.clip;
    }
    for (let i = 0; i < 90; i++) {
        clock += 1000 / 60;
        pose = m.step(NO_INPUT, 1 / 60);
    }
    return {pose, leaps, corrections: (m as unknown as {corrections: number}).corrections};
}

test("frog: hops on flat ground with no correction", () => {
    const r = hops(bank(0, 0, 40), 6);
    assert.ok(r.leaps >= 3, `${r.leaps} hops`);
    assert.equal(r.corrections, 0);
});

test("frog: hops off a bank down to lower ground (0.6 m and 2 m) with no correction, and on", () => {
    for (const drop of [0.6, 2]) {
        const r = hops(bank(drop, 0, 0.6), 6);
        assert.ok(r.leaps >= 3, `${drop} m: ${r.leaps} hops`);
        assert.equal(r.corrections, 0, `${drop} m`);
        assert.ok(r.pose.x > 1.2, `${drop} m: on past the bank (${r.pose.x.toFixed(2)})`);
        assert.ok(Math.abs(r.pose.y) < 0.05, `${drop} m: down on the lower ground (${r.pose.y.toFixed(2)})`);
    }
});

test("frog: hops from a bank into the water at its edge with no correction", () => {
    const r = hops(bank(0.5, 0, 0.6, 0.6), 9);
    assert.ok(r.leaps >= 1, `${r.leaps} hops`);
    assert.equal(r.corrections, 0);
    assert.notEqual(r.pose.mode, "ground", "in the water");
});

test("frog, practice: Space pressed as it goes down off a bank's edge never leaps from the ground under it, never put back", async () => {
    const {PracticeRoom} = await import("@/ark-practice/room");
    const room = new PracticeRoom({animal: {id: "frog-bank", slug: "common-frog", zone: "wetland", area: null}, start: {x: 0.3, z: 0.3, yaw: Math.PI / 2}, terrain: bank(2, 0, 0.6), now: 0} as never);
    let now = 0;
    let f = {x: 0, y: 2, mode: "ground", clip: "idle", corrections: 0} as {x: number; y: number; mode: string; clip: string; corrections: number};
    let lowest = Infinity;
    for (let i = 0; i < 600; i++) {
        now += 1000 / 60;
        const prev = f.y;
        // (Space pressed only once it is going down off the edge, not in a leap of its own.)
        const falling = f.y < 1.95 && f.y > 0.05 && f.clip !== "leap";
        f = room.step({...NO_INPUT, dirX: 1, dirZ: 0, amount: 1, jump: falling}, 1 / 60, now) as unknown as typeof f;
        // (Never down more than a fall's step in a frame: no set-down on the ground under it.)
        lowest = Math.min(lowest, f.y - prev);
    }
    assert.equal(f.corrections, 0);
    assert.ok(f.x > 1, `on past the bank (${f.x.toFixed(2)})`);
    assert.ok(Math.abs(f.y) < 0.05, `down on the lower ground (${f.y.toFixed(2)})`);
    assert.ok(lowest > -0.6, `the most it went down in a frame: ${(-lowest).toFixed(2)} m`);
});

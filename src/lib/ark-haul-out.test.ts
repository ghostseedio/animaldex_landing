/**
 * PC-FEEL #7 (coordinator 70, 2026-12-04: "Haul-out: seals and otters climb out onto a bank or rock automatically when
 * pushed at it from the water", with its wild version). Steered: pushed at a bank from the water, a seal, a sea lion or
 * an otter gets out onto its top on its own (`movement.ts` hopOut, its exit within `jump.ts` exitJumpOf: up to its own
 * height, an estimate, no haul-out height being measured for any of them), every pose through the server's own check;
 * a bank higher than that keeps it in the water. Wild: their schedule's way out of the water is the same act, the seals'
 * haul-out (heaved up nose-down, `behaviour-blocks.ts` haul_out); an otter's is a walk up the bank as drawn, its schedule
 * following the ground (`behaviour-recipes.ts` exit styles).
 */

import assert from "node:assert/strict";
import test from "node:test";
import {CELL, CELL_SIZE, WATER_KIND, type Terrain, type TerrainCell} from "@/ark-control/terrain";
import {SolidIndex} from "@/ark-control/solids";
import {abilitiesOf} from "@/ark-control/species";
import {exitJumpOf} from "@/ark-control/jump";
import {NO_INPUT} from "@/ark-control/movement";
import {ControlMover, ControlWorld} from "@/ark-scene/control/mover";
import {speciesRecipes} from "@/ark-scene/behaviour-recipes";
import {EXIT_BLOCKS} from "@/ark-scene/recipe-templates";
import {BLOCKS} from "@/ark-scene/behaviour-blocks";

const HALF = 50;
/** A wild shore along x = 0: sea 1.5 m deep to the west, its surface at 0; a rock shelf `bank` m over it to the east. */
function shore(bank: number, zone: string): Terrain {
    const middle = (i: number) => -HALF + (i + 0.5) * CELL_SIZE;
    const cellOf = (i: number): TerrainCell => {
        const h = middle(i) < 0 ? -1.5 : bank;
        const depth = Math.max(-h, 0);
        return {height: h, slope: 0, depth, water: depth > 0 ? WATER_KIND.SALT : WATER_KIND.NONE, flags: depth > 0 ? CELL.WATER : CELL.WALK, climbTop: 0, zone, area: null, pen: null, surface: depth > 0 ? 0 : h, floor: h, canopy: -Infinity} as unknown as TerrainCell;
    };
    const index = (x: number) => Math.floor((x + HALF) / CELL_SIZE);
    const height = (x: number) => {
        const f = (x + HALF) / CELL_SIZE - 0.5;
        const i = Math.floor(f);
        const k = f - i;
        return cellOf(i).height * (1 - k) + cellOf(i + 1).height * k;
    };
    return {island: "wild", half: HALF, solids: new SolidIndex([]), trees: null, height: (x: number) => height(x), cell: (x: number) => cellOf(index(x))} as unknown as Terrain;
}

/** Steered at the shore from 4 m out (east, all the way), for up to 10 s, then let go for 1 s. */
function pushedAt(slug: string, t: Terrain, zone: string) {
    const world = ControlWorld.of({wild: {terrain: t}});
    let clock = 0;
    const m = new ControlMover(world, {id: "00000000-0000-4000-8000-0000000000f7", slug, zone: zone as never, area: null}, {x: -4, z: 0.3, yaw: Math.PI / 2}, {selfCheck: true, now: () => clock});
    const start = m.pose().mode;
    let pose = m.pose();
    for (let i = 0; i < 600 && pose.mode !== "ground"; i++) {
        clock += 1000 / 60;
        pose = m.step({...NO_INPUT, dirX: 1, dirZ: 0, amount: 1}, 1 / 60);
    }
    for (let i = 0; i < 60; i++) {
        clock += 1000 / 60;
        pose = m.step(NO_INPUT, 1 / 60);
    }
    return {start, pose, corrections: (m as unknown as {corrections: number}).corrections};
}

const HAULERS: ReadonlyArray<[string, string]> = [
    // (The ones aboard: census 2026-12-05.)
    ["harbor-seal", "coast"],
    ["california-sea-lion", "coast"],
    ["european-otter", "river_lake"],
    ["smooth-coated-otter", "river_lake"],
    ["asian-small-clawed-otter", "river_lake"]
];

for (const [slug, zone] of HAULERS) {
    test(`${slug}: pushed at a rock shelf from the water, it gets out onto its top by itself; one over its reach keeps it in`, () => {
        const a = abilitiesOf(slug);
        const exit = exitJumpOf(a);
        assert.ok(exit, `${slug} has a way out of the water`);
        // (A shelf at half its reach: out, on its top; at twice its reach: still in the water.)
        const low = shore(exit.height * 0.5, zone);
        const out = pushedAt(slug, low, zone);
        assert.notEqual(out.start, "ground", "it starts in the water");
        assert.equal(out.pose.mode, "ground", `${slug} is out (${out.pose.mode} at x ${out.pose.x.toFixed(2)})`);
        assert.ok(out.pose.x > 0.2 && Math.abs(out.pose.y - exit.height * 0.5) < 0.02, `on the shelf's top (${out.pose.x.toFixed(2)}, ${out.pose.y.toFixed(2)})`);
        assert.equal(out.corrections, 0, "the server agrees with every pose");
        const high = pushedAt(slug, shore(exit.height * 2 + 0.1, zone), zone);
        assert.notEqual(high.pose.mode, "ground", `${slug} cannot get out over a shelf ${(exit.height * 2 + 0.1).toFixed(2)} m high`);
        assert.equal(high.corrections, 0);
    });
}

test("wild: a seal's or a sea lion's way out of the water is its haul-out (heaved up nose-down); an otter walks out up the bank as drawn", () => {
    for (const slug of ["harbor-seal", "california-sea-lion"]) assert.equal(EXIT_BLOCKS[speciesRecipes(slug).exit], "haul_out", slug);
    const haul = BLOCKS.haul_out;
    assert.ok((haul.pitch ?? 0) < 0 && (haul.heave ?? 0) > 0 && haul.beat === "exit_water", "nose down, heaving, its exit beat");
    // (No leap for an otter: it scrambles out, never jumps clear; its walk follows the drawn ground up the bank.)
    for (const slug of ["european-otter", "smooth-coated-otter", "asian-small-clawed-otter"]) assert.notEqual(EXIT_BLOCKS[speciesRecipes(slug).exit], "hop_out", slug);
});

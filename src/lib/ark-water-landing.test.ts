/**
 * PC-FEEL, the owner's report (coordinator 70, 2026-12-04): "a water bird that flew and landed on water went fully
 * under, and now W/forward does nothing; only turning works. Landing on water must put a swimmer (ducks, grebes, coots,
 * swans, pelicans) AT the surface, floating, in swim mode, with forward working." A grebe or a loon, which does not walk,
 * paddled at 0 m/s; a pelican and two cormorants, which the scene floats, could not land on water at all. Every pose
 * here goes through the server's own check (`selfCheck`: no corrections).
 */

import assert from "node:assert/strict";
import test from "node:test";
import {CELL, WATER_KIND, type Terrain, type TerrainCell} from "@/ark-control/terrain";
import {SolidIndex} from "@/ark-control/solids";
import {abilitiesOf} from "@/ark-control/species";
import {NO_INPUT, type ControlInput} from "@/ark-control/movement";
import {surfaceY} from "@/ark-control/rules";
import {ControlMover, ControlWorld} from "@/ark-scene/control/mover";
import {landBelow, NO_LANDING_DRY} from "@/ark-control/perch-steer";

/** A lake 2 m deep everywhere, its surface at 0. */
function lake(): Terrain {
    const cell = {height: -2, slope: 0, depth: 2, water: WATER_KIND.FRESH, flags: CELL.WATER, climbTop: 0, zone: "river_lake", area: null, pen: null, surface: 0, floor: -2, canopy: -Infinity} as unknown as TerrainCell;
    return {island: "wild", half: 50, solids: new SolidIndex([]), trees: null, height: () => -2, cell: () => cell} as unknown as Terrain;
}

const SWIMMERS = ["great-crested-grebe", "horned-grebe", "common-loon", "mallard", "mute-swan", "eurasian-coot", "great-white-pelican", "brown-pelican", "neotropic-cormorant"];
const LANDINGS: Record<string, ControlInput> = {
    land: {...NO_INPUT, land: true},
    glide: {...NO_INPUT, dirX: 0, dirZ: 1, amount: 1},
    stoop: {...NO_INPUT, dive: true, dirX: 0, dirZ: 1, amount: 1}
};

for (const slug of SWIMMERS) {
    test(`${slug}: flown down onto a lake it floats at its line, and swims on forward`, () => {
        const a = abilitiesOf(slug);
        assert.ok(a.canSwim && a.paddle > 0, `${slug} swims (${a.canSwim}) and paddles (${a.paddle})`);
        for (const [how, input] of Object.entries(LANDINGS)) {
            const t = lake();
            const world = ControlWorld.of({wild: {terrain: t}});
            let clock = 0;
            const m = new ControlMover(world, {id: "00000000-0000-4000-8000-0000000000f1", slug, zone: "river_lake", area: null}, {x: 0, z: 0, yaw: 0, y: 3, mode: "air"}, {selfCheck: true, now: () => clock});
            let pose = m.pose();
            for (let i = 0; i < 60 * 20 && pose.mode === "air"; i++) {
                clock += 1000 / 60;
                // (Gliding down: nothing held but forward, its height eased down by the land key once it is low.)
                pose = m.step(how === "glide" && i > 30 ? {...input, land: true} : input, 1 / 60);
            }
            for (let i = 0; i < 30; i++) {
                clock += 1000 / 60;
                pose = m.step(NO_INPUT, 1 / 60);
            }
            const level = surfaceY(t.cell(0, 0)!);
            assert.equal(pose.mode, "paddle", `${slug} ${how}: on the water (${pose.mode})`);
            assert.ok(Math.abs(pose.y - (level - a.floatSink)) < 1e-6, `${slug} ${how}: at its float line (${pose.y.toFixed(3)} for ${(level - a.floatSink).toFixed(3)})`);
            const z0 = pose.z;
            for (let i = 0; i < 120; i++) {
                clock += 1000 / 60;
                pose = m.step({...NO_INPUT, dirX: 0, dirZ: 1, amount: 1}, 1 / 60);
            }
            assert.ok(pose.z - z0 > 0.5, `${slug} ${how}: forward swims it on (${(pose.z - z0).toFixed(2)} m in 2 s)`);
            assert.equal(pose.mode, "paddle", `${slug} ${how}: still at the surface`);
            assert.equal((m as unknown as {corrections: number}).corrections, 0, `${slug} ${how}: the server agrees`);
        }
    });
}

test("a swimmer that does not walk paddles at its swimming pace; a fish never paddles", () => {
    for (const slug of ["great-crested-grebe", "common-loon"]) {
        const a = abilitiesOf(slug);
        assert.equal(a.land, false);
        assert.equal(a.paddle, a.swimCruise);
    }
    assert.equal(abilitiesOf("atlantic-salmon").paddle, 0);
});

test("F over dry ground: a grebe, which never stands on land, says so and flies on, forward working (it hung there)", () => {
    const cell = {height: 0, slope: 0, depth: 0, water: WATER_KIND.NONE, flags: CELL.WALK, climbTop: 0, zone: "river_lake", area: null, pen: null, surface: 0, floor: 0, canopy: -Infinity} as unknown as TerrainCell;
    const t = {island: "wild", half: 50, solids: new SolidIndex([]), trees: null, height: () => 0, cell: () => cell} as unknown as Terrain;
    assert.equal(landBelow(true, cell, false), "dry");
    assert.equal(landBelow(true, cell, true), "land", "a duck stands on the bank");
    assert.equal(landBelow(true, {depth: 0.2}, false), "land", "shallow water: it settles there");
    const m = new ControlMover(ControlWorld.of({wild: {terrain: t}}), {id: "00000000-0000-4000-8000-0000000000f3", slug: "great-crested-grebe", zone: "river_lake", area: null}, {x: 0, z: 0, yaw: 0, y: 3, mode: "air"}, {autoPerch: true});
    m.step({...NO_INPUT, climb: true}, 1 / 60);
    let pose = m.pose();
    for (let i = 0; i < 240; i++) pose = m.step({...NO_INPUT, dirX: 0, dirZ: 1, amount: 1}, 1 / 60);
    assert.equal(pose.mode, "air");
    assert.ok(pose.y > 1.5, `flies on level (${pose.y.toFixed(2)} m)`);
    assert.ok(pose.z > 10, `forward flies it on (${pose.z.toFixed(1)} m in 4 s)`);
    assert.equal((m as unknown as {hurdleWord: string | null}).hurdleWord, NO_LANDING_DRY);
});

import assert from "node:assert/strict";
import test, {afterEach} from "node:test";
import {CELL, WATER_KIND, surfaceOf, type Terrain, type TerrainCell} from "@/ark-control/terrain";
import {SolidIndex} from "@/ark-control/solids";
import {TreeIndex} from "@/ark-control/trees";
import {abilitiesOf} from "@/ark-control/species";
import {NO_INPUT} from "@/ark-control/movement";
import {restingY} from "@/ark-control/rules";
import {seaLevelNow, setSeaLevelSource} from "@/ark-control/sea-level";
import {ARK_SEA, seaLevelAt} from "@/lib/ark-clock";
import {ControlMover, ControlWorld} from "@/ark-scene/control/mover";

/**
 * PC-FEEL, the owner via coordinator 70 (2026-12-05): a Wandering Whistling Duck flown over the sea and landed (F) "sits
 * SUBMERGED; it should float half above the water at its paddle height on the sea surface, as on fresh water". The scene
 * draws the sea at the tide's level (±0.35 m at springs); the movers and the server held it at 0, so at high water the
 * duck sat under the sea as drawn. Now a sea cell's surface is the tide's (`sea-level.ts`, `terrain.ts` surfaceOf).
 */

afterEach(() => setSeaLevelSource(null));

const LAKE_LEVEL = 0.5;
const cellAt = (x: number): TerrainCell => {
    const sea = x < 0;
    const height = sea ? -3 : LAKE_LEVEL - 2.5;
    return {height, slope: 0, depth: sea ? 3 : 2.5, water: sea ? WATER_KIND.SALT : WATER_KIND.FRESH, flags: CELL.WATER, climbTop: 0, zone: "wetland", area: null, pen: null, surface: sea ? 0 : LAKE_LEVEL, floor: height, canopy: -Infinity} as unknown as TerrainCell;
};
/** The sea west of x = 0 (3 m deep), a lake east of it (its surface 0.5 m up, 2.5 m deep). */
const terrain = {island: "wild", half: 200, solids: new SolidIndex([]), trees: new TreeIndex([]).canonical(), height: (x: number) => cellAt(x).height, cell: (x: number) => cellAt(x)} as unknown as Terrain;

const BIRDS = ["wandering-whistling-duck", "mallard", "herring-gull", "brown-pelican"];

test("a sea cell's surface is the tide's now; a lake's never moves; a salt tank's never", () => {
    setSeaLevelSource(() => 0.3);
    assert.equal(surfaceOf(cellAt(-10)), 0.3);
    assert.equal(surfaceOf(cellAt(10)), LAKE_LEVEL);
    assert.equal(surfaceOf({...cellAt(-10), tank: "t1", surface: 0} as TerrainCell), 0);
    setSeaLevelSource(() => -0.35);
    assert.equal(surfaceOf(cellAt(-10)), -0.35);
    // (Never under its bed: a shallow sea cell at low water.)
    assert.equal(surfaceOf({...cellAt(-10), height: -0.1, depth: 0.1} as TerrainCell), -0.1);
});

test("unset, the tide is the world clock's: the same as the scene's drawn sea (`ARK_SEA`)", () => {
    const now = Date.now();
    assert.ok(Math.abs(seaLevelNow() - seaLevelAt(now, ARK_SEA)) < 0.002);
    assert.equal(ARK_SEA.springRange, 0.7);
});

for (const tide of [0.35, -0.3, 0]) test(`flown over the water and landed (F), at a tide of ${tide} m: each floats at its paddle height on the sea and on the lake, the server's check content`, () => {
    setSeaLevelSource(() => tide);
    for (const slug of BIRDS) {
        const a = abilitiesOf(slug);
        for (const [x, top] of [[-20, tide], [20, LAKE_LEVEL]] as const) {
            let clock = 0;
            const m = new ControlMover(ControlWorld.of({wild: {terrain}}), {id: "00000000-0000-4000-8000-0000000000f1", slug, zone: "wetland", area: null}, {x, y: top + 3, z: 0, yaw: 0, mode: "air"}, {selfCheck: true, now: () => clock});
            let pose = m.pose();
            for (let i = 0; i < 6 * 60 && pose.mode === "air"; i++) {
                clock += 1000 / 60;
                pose = m.step({...NO_INPUT, land: true}, 1 / 60);
            }
            for (let i = 0; i < 30; i++) {
                clock += 1000 / 60;
                pose = m.step(NO_INPUT, 1 / 60);
            }
            const where = x < 0 ? "sea" : "lake";
            assert.equal(pose.mode, "paddle", `${slug} on the ${where}: ${pose.mode}`);
            assert.ok(Math.abs(pose.y - (top - a.floatSink)) < 0.01, `${slug} on the ${where}: base ${pose.y.toFixed(3)}, surface ${top}, float line ${a.floatSink.toFixed(3)}`);
            // (Half or more of it out of the water as drawn: never under it.)
            assert.ok(top - pose.y < a.height * 0.5, `${slug} on the ${where}: ${(top - pose.y).toFixed(2)} m of its ${a.height.toFixed(2)} m under`);
            assert.equal(m.corrections, 0, `${slug} on the ${where}: the server's check`);
            assert.ok(Math.abs(restingY(a, "paddle", cellAt(x), cellAt(x).height, 0) - pose.y) < 0.01);
        }
    }
});

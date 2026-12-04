/**
 * PC-FEEL #8 (coordinator 70, 2026-12-04: "Hovering: hummingbirds, kestrels and other hoverers hold position in the air
 * with no forward input", each with its wild version): steering's hoverers are the wild's (`hunt-flight.ts` canHover),
 * and a steered one let go in the air holds its place and height, the hover clip playing; any other flyer flies on.
 * Every pose goes through the server's own check (`selfCheck`: no corrections).
 */

import assert from "node:assert/strict";
import test from "node:test";
import {CELL, WATER_KIND, type Terrain, type TerrainCell} from "@/ark-control/terrain";
import {SolidIndex} from "@/ark-control/solids";
import {abilitiesOf} from "@/ark-control/species";
import {NO_INPUT} from "@/ark-control/movement";
import {ControlMover, ControlWorld} from "@/ark-scene/control/mover";
import {airFloorOf, canHover} from "@/ark-scene/hunt-flight";

const HOVERERS = ["common-kestrel", "american-kestrel", "ruby-throated-hummingbird", "bee-hummingbird", "pied-kingfisher", "belted-kingfisher", "arctic-tern", "roseate-tern", "osprey", "black-shouldered-kite", "barn-owl", "hummingbird-hawk-moth"];
const FLYERS_ON = ["grey-heron", "great-white-pelican", "mississippi-kite", "eastern-phoebe", "mallard"];

test("steering's hoverers are the wild's: the hummingbirds, kestrels, kingfishers, terns, the osprey, the hanging kites and owls", () => {
    for (const slug of HOVERERS) {
        assert.ok(canHover(slug), `${slug} hovers in the wild`);
        assert.ok(abilitiesOf(slug).hover, `${slug} hovers steered`);
    }
    for (const slug of FLYERS_ON) {
        assert.ok(!canHover(slug), `${slug} does not hover`);
        assert.ok(!abilitiesOf(slug).hover, `${slug} does not hover steered`);
    }
    // (And the wild one's air floor: none, it may hang still over the water as it searches.)
    assert.equal(airFloorOf("arctic-tern", 0.35), 0, "a wild tern searching the water may hang still");
});

/** Open water 2 m deep, its surface at 0: nowhere to land under it by accident. */
function lake(): Terrain {
    const cell = {height: -2, slope: 0, depth: 2, water: WATER_KIND.FRESH, flags: CELL.WATER, climbTop: 0, zone: "river_lake", area: null, pen: null, surface: 0, floor: -2, canopy: -Infinity} as unknown as TerrainCell;
    return {island: "wild", half: 50, solids: new SolidIndex([]), trees: null, height: () => -2, cell: () => cell} as unknown as Terrain;
}

function flown(slug: string) {
    const world = ControlWorld.of({wild: {terrain: lake()}});
    let clock = 0;
    const m = new ControlMover(world, {id: "00000000-0000-4000-8000-0000000000f8", slug, zone: "river_lake", area: null}, {x: 0, z: 0, yaw: 0, y: 6, mode: "air"}, {selfCheck: true, now: () => clock});
    const step = (input: typeof NO_INPUT, n: number) => {
        let pose = m.pose();
        for (let i = 0; i < n; i++) {
            clock += 1000 / 60;
            pose = m.step(input, 1 / 60);
        }
        return pose;
    };
    return {m, step};
}

for (const slug of ["common-kestrel", "ruby-throated-hummingbird", "pied-kingfisher", "arctic-tern"]) {
    test(`${slug}: let go in the air, it holds its place and height, hovering`, () => {
        const {step} = flown(slug);
        // (Flying on first, then nothing held.)
        step({...NO_INPUT, dirX: 0, dirZ: 1, amount: 1}, 60);
        step(NO_INPUT, 90);
        const held = step(NO_INPUT, 1);
        const after = step(NO_INPUT, 180);
        assert.equal(after.mode, "air");
        assert.ok(Math.hypot(after.x - held.x, after.z - held.z) < 0.05, `${slug} stays put (${Math.hypot(after.x - held.x, after.z - held.z).toFixed(3)} m in 3 s)`);
        assert.ok(Math.abs(after.y - held.y) < 0.05, `${slug} keeps its height (${(after.y - held.y).toFixed(3)} m)`);
        assert.equal(after.clip, "hover");
    });
}

test("a heron let go in the air flies on, losing height in its glide: it cannot hover", () => {
    const {step} = flown("grey-heron");
    step({...NO_INPUT, dirX: 0, dirZ: 1, amount: 1}, 60);
    const held = step(NO_INPUT, 60);
    const after = step(NO_INPUT, 120);
    assert.ok(Math.hypot(after.x - held.x, after.z - held.z) > 1, "it flies on");
    assert.notEqual(after.clip, "hover");
});

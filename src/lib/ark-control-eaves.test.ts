/**
 * Eaves on the town island (PC-FEEL, coordinator 70, 2026-12-04 item 4: "allow a perched bird under an overhang to drop
 * and fly out; it may not fly up through the roof"). On the server's own town terrain: a sparrow the town draws in the
 * air under a house's overhang starts there in the air, drops and flies out, every pose the server's validator accepts;
 * flapping up under the roof it stays under it; a path from under the overhang up through the roof is refused. And a
 * roosting cluster's places along a roof (`areas.ts` spreadPerch) are on its drawn roof, never in the loft under it.
 */
import "@/lib/ark-control-world-v2";
import assert from "node:assert/strict";
import test, {before} from "node:test";
import {LazyTerrain, standingCell, underEave, EAVE_UNDER} from "@/ark-control/terrain";
import {islandSource} from "@/ark-control/islands";
import {abilitiesOf} from "@/ark-control/species";
import {NO_INPUT, startMover, stepMover, type ControlInput} from "@/ark-control/movement";
import {newMotion, validatePose} from "@/ark-control/validate";
import {cellAllows, pathVerdict} from "@/ark-control/rules";
import {launchEnclosures, spreadPerch, townAreas, type TownSpot} from "@/ark-scene/islands/town/areas";
import {townWorldSampler} from "@/ark-scene/islands/town/sampler";
import {townColliderSet} from "@/ark-scene/islands/town/colliders";
import {townPlan} from "@/ark-scene/islands/town/plan";
import {buildingSolid, surfacesAt} from "@/ark-scene/islands/town/roof-perch";

let terrain: LazyTerrain;
/** An eave place in the air under its house's overhang (over its garden room), and the way out from its wall. */
let eave: TownSpot & {wall: NonNullable<TownSpot["wall"]>};

before(async () => {
    const open = launchEnclosures();
    terrain = new LazyTerrain(await islandSource("town", townWorldSampler(open, {x: 0, z: 0}, townColliderSet(open, {x: 0, z: 0})), {open, code: "test"}), 1 << 21);
    const houses = new Set(townPlan().buildings.filter((b) => b.kind === "house").map((b) => b.id));
    eave = townAreas().spots.find((s): s is typeof eave => s.where === "eave" && houses.has(s.place) && s.wall !== undefined && underEave(terrain, terrain.cell(s.x, s.z)!, s.x, s.z, s.y) !== null && s.y > terrain.height(s.x, s.z) + 2)!;
    assert.ok(eave, "a house's eave place under its overhang");
});

const SPARROW = "eurasian-tree-sparrow";
const facts = {id: "s", slug: SPARROW, zone: "farm_garden" as const, area: "house" as const, enclosure: null};

/** Fly `slug` from (x, y, z) in the air with each leg's input for its seconds, validating at 10 Hz as the server. */
function fly(at: {x: number; y: number; z: number}, legs: Array<[number, Partial<ControlInput>]>) {
    const a = abilitiesOf(SPARROW);
    const ctx = {a, facts, terrain, sig: null};
    let s = startMover({x: at.x, y: at.y, z: at.z, yaw: 0, mode: "air"}, ctx);
    const t0 = 1_000_000;
    const m = newMotion({x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: 0, roll: 0, mode: s.mode, clip: "idle", speed: 0}, t0);
    const rejected: string[] = [];
    let highest = -Infinity;
    let frame = 0;
    for (const [secs, input] of legs) {
        for (let i = 0; i < 60 * secs; i++) {
            s = stepMover(s, {...NO_INPUT, ...input}, 1 / 60, ctx);
            frame++;
            if (Math.hypot(s.x - at.x, s.z - at.z) < 0.6) highest = Math.max(highest, s.y);
            if (frame % 6) continue;
            const now = t0 + Math.round((frame / 60) * 1000);
            const v = validatePose(m, {seq: (m.last.seq + 1) & 0xffff, t: now, x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: s.pitch, roll: s.roll, mode: s.mode, clip: s.clip, speed: s.speed, flags: 0}, now, ctx);
            if (v.kind === "reject") rejected.push(`${v.reason} at ${s.x.toFixed(2)},${s.y.toFixed(2)},${s.z.toFixed(2)} ${s.mode}`);
        }
    }
    return {s, rejected, highest};
}

test("a sparrow drawn under a house's overhang starts there in the air (before: refused, its cell the roof's)", () => {
    const cell = terrain.cell(eave.x, eave.z)!;
    const roof = terrain.roofs!.top(eave.x, eave.z)!;
    assert.ok(eave.y < roof - 1, `under the roof (${eave.y.toFixed(2)} under ${roof.toFixed(2)})`);
    assert.equal(cellAllows(abilitiesOf(SPARROW), facts, "air", cell, eave.y, terrain.height(eave.x, eave.z)).ok, false, "the roof's cell: refused");
    const under = standingCell(terrain, eave.x, eave.z, "air", eave.y).cell!;
    assert.equal(under.eaveCeiling, roof - EAVE_UNDER);
    assert.ok(cellAllows(abilitiesOf(SPARROW), facts, "air", under, eave.y, terrain.height(eave.x, eave.z)).ok, "its air under the overhang");
});

test("it drops and flies out from the wall, every pose accepted", () => {
    const out = {x: eave.wall.nx, z: eave.wall.nz};
    const {s, rejected} = fly(eave, [[1, {}], [4, {dirX: out.x, dirZ: out.z, amount: 1}]]);
    assert.deepEqual(rejected.slice(0, 5), [], `the server refused ${rejected.length} of its poses`);
    assert.equal(s.mode, "air");
    assert.ok(Math.hypot(s.x - eave.x, s.z - eave.z) > 3, "out from under the roof");
});

test("flapping up under the roof, it stays under it; no path goes up through the roof", () => {
    const {s, rejected, highest} = fly(eave, [[3, {vertical: 1, flap: true}]]);
    const roof = terrain.roofs!.top(eave.x, eave.z)!;
    assert.deepEqual(rejected.slice(0, 5), [], `the server refused ${rejected.length} of its poses`);
    assert.ok(highest <= roof - EAVE_UNDER + 1e-6, `never into the roof (${highest.toFixed(2)}, roof ${roof.toFixed(2)})`);
    assert.ok(s.y < roof, "still under it");
    const a = abilitiesOf(SPARROW);
    assert.ok(pathVerdict(a, facts, terrain, {x: eave.x, y: eave.y, z: eave.z, mode: "air"}, {x: eave.x, y: roof + 0.6, z: eave.z, mode: "air"}), "up through the roof: refused");
});

test("a roosting cluster's places along a roof are on its drawn roof, never in the loft under it", () => {
    const plan = townPlan();
    let checked = 0;
    for (const spot of townAreas().spots.filter((s) => s.where === "eave" || s.where === "roof")) {
        const b = plan.buildings.find((x) => x.id === spot.place)!;
        if (b.kind !== "house" && b.kind !== "flats") continue;
        const solid = buildingSolid(b);
        for (let rank = 1; rank <= 8; rank++) {
            const p = spreadPerch(spot, rank, 0.15);
            const over = surfacesAt(solid, p.x, p.z).filter((h) => h > p.y + 0.02);
            assert.deepEqual(over.map((h) => +h.toFixed(2)), [], `${b.id} ${spot.where} #${rank} at ${p.y.toFixed(2)}: drawn roof over it`);
            checked++;
        }
    }
    assert.ok(checked > 500, `${checked} places`);
});

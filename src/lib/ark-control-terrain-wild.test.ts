import "@/lib/ark-control-world-v2";
import assert from "node:assert/strict";
import test, {before} from "node:test";
import {CELL, LazyTerrain, WATER_KIND, type CellSource} from "@/ark-control/terrain";
import {ISLANDS, openIsland} from "@/ark-control/islands";
import {parityReport} from "@/lib/ark-control-parity";
import {agreementCases, edgeCases, moverJudge, runAgreement, runEdges, serverJudge} from "@/lib/ark-control-agreement";
import {setSeaLevelSource} from "@/ark-control/sea-level";

// (The sea at its mean, as the edge fixtures were made for. A sea cell's surface is the tide's at the wall clock
// (`sea-level.ts`, ±0.35 m at springs), so with the real clock the shore and paddle edges moved with the time of day and
// "EDGES" failed on CI some hours and passed others (lane C34-WEBPOLISH, 12-09). Pinned like ark-control-fixtures,
// -island and -terrain-town; the tide's own cases set it themselves (ark-sea-tide, ark-tide-shore).)
setSeaLevelSource(() => 0);

/**
 * Lane PC-LIVE-TERRAIN, the wild island: world v2's (no hamlet), in its own frame. The terrain's cells are the scene's
 * own samplers' (`waterDepth`, `waterSurface`, `flightFloor`, `canopyTop`, the lake's and river's fresh water by
 * `freshWaterAt`), not today's island's LAKE and riverDistance heuristics.
 */

let source: CellSource;
let lazy: LazyTerrain;

before(async () => {
    source = await openIsland("wild", {code: "test"});
    lazy = new LazyTerrain(source, 1 << 20);
});

test("wild: world v2's island, no hamlet, its square as ARK_ISLANDS has it", async () => {
    const world = await import("@/ark-scene/world");
    const {ARK_ISLANDS} = await import("@/ark-scene/islands");
    const {noHamlet} = await import("@/ark-scene/no-hamlet");
    assert.equal(world.arkWorld(), "v2");
    assert.equal(noHamlet(), true, "no hamlet on the v2 island (setArkWorld's setNoHamlet)");
    assert.equal(source.half, ARK_ISLANDS.wild.half);
    assert.equal(ISLANDS.wild.half, ARK_ISLANDS.wild.half, "the control table's square is the scene's");
    assert.equal(source.half, world.TERRAIN_HALF);
    assert.ok(source.half * 2 * 100 < 65536, "1 cm units cover the island on the wire's i16");
    assert.equal(source.pens.length, 0, "no pens on the wild island (its kept animals live in the town)");
    assert.match(source.version, /^atlas3\|wild\|test\|/);
});

test("wild PARITY: cellAt is the scene's samplers at 2,500 random points; the stored cells are cellAt at their middles", () => {
    const r = parityReport(source, lazy, 2500, 20261130);
    console.log(`wild parity ${JSON.stringify(r)}`);
    assert.equal(r.exactMismatches, 0, r.firstMismatch ?? "");
    assert.equal(r.storedMismatches, 0, r.firstMismatch ?? "");
    assert.ok(r.counts.water > 500 && r.counts.fresh > 10 && r.counts.canopy > 100 && r.counts.roof > 20, `the island's water, lake, crowns and rocks: ${JSON.stringify(r.counts)}`);
    // The 1 m grid against the point (the cell's middle stands for the whole metre).
    assert.ok(r.heightAbs.p95 < 0.08, `height p95 ${r.heightAbs.p95}`);
    // The flight floor's 1 m grid against the exact floor (a roof's or a rock's edge is the most a cell misses by).
    assert.ok(r.floorAbsP95 < 0.6 && r.floorAbsP99 < 2.5, `floor p95 ${r.floorAbsP95}, p99 ${r.floorAbsP99}`);
    assert.ok(r.waterAgree > 0.97, `water there or not ${r.waterAgree}`);
    assert.ok(r.waterKindAgree > 0.98, `salt or fresh ${r.waterKindAgree}`);
    assert.ok(r.canopyPresenceAgree > 0.9, `crowns there or not ${r.canopyPresenceAgree}`);
    assert.ok(r.isWaterAgree > 0.999, `the sampler's isWater is its depth over 0: ${r.isWaterAgree}`);
});

test("wild: the lake and river are fresh, the sea salt; rocks raise the flight floor; solids, not cells, block", async () => {
    const {ZONE_SITES} = await import("@/ark-scene/world");
    const {freshWaterAt} = await import("@/ark-scene/water-level");
    const lakeSite = ZONE_SITES.river_lake;
    const lake = lazy.cell(lakeSite.x, lakeSite.z)!;
    if (lake.depth > 0) assert.equal(lake.water, freshWaterAt(lakeSite.x + 0, lakeSite.z + 0) >= 0.5 ? WATER_KIND.FRESH : WATER_KIND.SALT);
    const sea = lazy.cell(ZONE_SITES.open_ocean.x, ZONE_SITES.open_ocean.z)!;
    assert.ok(sea.depth > 0 && sea.water === WATER_KIND.SALT, "the open sea is salt");
    let fresh = 0;
    let freshAbove = 0;
    let rock = 0;
    let blocked = 0;
    for (let z = -source.half + 0.5; z < source.half; z += 3) {
        for (let x = -source.half + 0.5; x < source.half; x += 3) {
            const c = lazy.cell(x, z)!;
            if (c.water === WATER_KIND.FRESH) {
                fresh++;
                if ((c.surface ?? 0) > 0.01) freshAbove++;
            }
            if (c.flags & CELL.ROOF) rock++;
            if (c.flags & CELL.BLOCKED) blocked++;
        }
    }
    assert.ok(fresh > 50, `fresh water cells: ${fresh}`);
    assert.ok(freshAbove / fresh > 0.8, `most fresh water stands at its own level, over the sea's: ${freshAbove}/${fresh}`);
    // (The wild island judges its solids exactly, trunks and rocks as drawn: no cell is blocked whole, owner 2026-12-02.)
    assert.ok(rock > 20 && blocked === 0, `rocks ${rock}, blocked ${blocked}`);
});

test("wild AGREEMENT: the server's validator and the core mover both accept or both refuse each fixture", () => {
    const cases = agreementCases("wild", lazy);
    console.log(`wild agreement cases: ${cases.map((c) => `${c.name} → ${c.expect}`).join("; ")}`);
    assert.ok(cases.length >= 4, `${cases.length} cases`);
    assert.deepEqual(runAgreement(cases, lazy, serverJudge), [], "the validator");
    assert.deepEqual(runAgreement(cases, lazy, moverJudge), [], "the core mover");
});

test("wild EDGES: the core mover leaning on each edge (shores, walls, solids, steep banks, the paddle limit, fences) at a page's uneven frames is stopped there, and the validator, sent its poses through the wire, corrects none (lane PC-EDGES)", () => {
    const cases = edgeCases("wild", lazy);
    console.log(`wild edge cases: ${cases.map((c) => c.name).join("; ")}`);
    assert.ok(cases.length >= 16, `${cases.length} edge cases`);
    // (No wall of blocked cells on the wild island: its solids are its walls.)
    for (const edge of ["solid", "steep", "shore", "paddle", "fish", "air"]) assert.ok(cases.some((c) => c.edge === edge), `an edge case for ${edge}`);
    assert.deepEqual(runEdges(cases, lazy), []);
});

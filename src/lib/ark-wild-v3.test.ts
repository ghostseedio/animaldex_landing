import "@/lib/ark-world-v3-first";
import assert from "node:assert/strict";
import test from "node:test";
import {arkWorld} from "@/ark-scene/world";
import {measureWildLayout} from "@/ark-scene/islands/wild/layout-measure";
import {sampleWildGround} from "@/ark-scene/islands/wild/ground";
import {LAKE, RIVER_LOWER, RIVER_UPPER, SPINE} from "@/ark-scene/islands/wild/fields";
import {CRATER, OUTLET, PLUNGE_POOL} from "@/ark-scene/islands/wild/crater";
import {FALLS_LIP, cliffSkin, fallsBlocks, outflowPath} from "@/ark-scene/islands/wild/falls";
import {validateWild} from "@/ark-scene/islands/wild/validate";
import {wildCapacities, wildZoneSites} from "@/ark-scene/islands/wild/sites";
import {WILD_HALF} from "@/ark-scene/islands/wild/frame";

/**
 * WORLD-LAYOUT stage 2 (docs/ark/world-layout/PLAN.md §3.1): the v3 wild island's generator. Bigger (17 × 17 chunks since
 * the growth 31274bef, about 35 ha of land; 12 × 12 and 21 ha when first built), the volcano the spine's highest summit
 * in the middle of the north, its crater lake draining over the falls on its south face to the island's one river, the
 * cold side north of the spine, the lowland jungle in the wet west, the desert in the dry south-east, hot ground never
 * within 120 m of cold, the temperature never falling faster than 0.06 in 10 m, every ecotone between climate zones
 * 40–80 m and more, and the spawn validator at 0 failures.
 */

type Report = {
    landHa: number;
    zonesHa: Record<string, number>;
    bandsHa: Record<string, number>;
    hotCold: Record<string, {ha: number; nearest: number; under120: number}>;
    steepestTemperatureFall10m: {dT: number};
    peak: {h: number; x: number; z: number};
    volcano: {offSpine: number};
    falls: {drop: number};
    ecotones: string[];
};
let report: Report | null = null;
async function measured(): Promise<Report> {
    report ??= (await measureWildLayout("", "", () => {}, async () => {})) as unknown as Report;
    return report;
}

test("v3: 17 × 17 chunks, about 35 ha of land, every biome with its share", async () => {
    assert.equal(arkWorld(), "v3");
    assert.equal(WILD_HALF, 448.8);
    const r = await measured();
    // (31274bef grew v3's land 21.8 → 34.9 ha, and e24cf075/6271528c reshaped the outline to a natural island, 35 ha
    // targeted, 33.85 measured; LAND_HA_V3 is 36 and the switch test pins 33–38.)
    assert.ok(r.landHa > 33 && r.landHa < 38, `land ${r.landHa} ha`);
    const bands = r.bandsHa;
    // (PLAN §3.1's list, at what the layout gives: the jungle, the savanna, the desert, the woodlands, the cold.)
    assert.ok(bands.jungle >= 3, `jungle ${bands.jungle} ha`);
    assert.ok(bands.savanna + (bands.grassland ?? 0) >= 1.8, `savanna ${bands.savanna} ha`);
    assert.ok(bands.desert >= 1.2, `desert ${bands.desert} ha`);
    assert.ok(bands.dry_forest >= 1, `dry forest ${bands.dry_forest} ha`);
    assert.ok(bands.temperate >= 1.5 && bands.montane >= 1, `temperate ${bands.temperate}, montane ${bands.montane}`);
    assert.ok(bands.cloud_forest >= 0.5, `cloud forest ${bands.cloud_forest}`);
    const cold = (bands.snowfield ?? 0) + (bands.glacier ?? 0) + (bands.tundra ?? 0) + (bands.polar_shore ?? 0) + (bands.ice ?? 0);
    assert.ok(cold >= 1.4, `cold ${cold.toFixed(2)} ha`);
    assert.ok(bands.tundra >= 0.4 && bands.glacier > 0.1 && bands.ice > 0.1, `tundra ${bands.tundra}, glacier ${bands.glacier}, ice ${bands.ice}`);
    for (const zone of ["rainforest", "woodland", "grassland", "desert", "mountains", "polar", "river_lake", "wetland", "seashore"]) assert.ok((r.zonesHa[zone] ?? 0) > 0.5, `${zone} ${r.zonesHa[zone]} ha`);
});

test("v3: hot ground never within 120 m of cold; the temperature never falls faster than 0.06 in 10 m", async () => {
    const r = await measured();
    for (const rule of ["polar zone", "cold band (v3 drawn)"]) {
        const c = r.hotCold[rule];
        assert.ok(c.ha > 0.5, `${rule}: ${c.ha} ha`);
        assert.equal(c.under120, 0, `${rule}: ${c.under120} cells under 120 m from hot ground (nearest ${c.nearest} m)`);
        assert.ok(c.nearest >= 120, `${rule}: nearest ${c.nearest} m`);
    }
    assert.ok(r.steepestTemperatureFall10m.dT <= 0.06, `steepest ${r.steepestTemperatureFall10m.dT}`);
    // Ecotones between climate zones widened (v2's 15–47 m): the jungle's and the savanna's edges with the woodland.
    const width = (pair: string) => Number(/(\d+) m/.exec(r.ecotones.find((e) => e.startsWith(pair)) ?? "0 m")![1]);
    assert.ok(width("rainforest/woodland") >= 40, r.ecotones.join("; "));
    assert.ok(width("grassland/woodland") >= 40, r.ecotones.join("; "));
    assert.ok(width("desert/grassland") >= 40, r.ecotones.join("; "));
});

test("v3: the volcano is the spine's highest summit, in the middle of the north; about 100 m", async () => {
    const r = await measured();
    assert.ok(r.volcano.offSpine < 2, `the crater ${r.volcano.offSpine} m off the spine's line`);
    const xs = SPINE.map(([x]) => x);
    const middle = (Math.min(...xs) + Math.max(...xs)) / 2;
    assert.ok(Math.abs(CRATER.x - middle) < 40, `crater at x ${CRATER.x}, the spine's middle ${middle}`);
    assert.ok(CRATER.z < -150, "in the north");
    assert.ok(r.peak.h > 90 && r.peak.h < 106, `peak ${r.peak.h} m`);
    assert.ok(Math.hypot(r.peak.x - CRATER.x, r.peak.z - CRATER.z) < 60, "the peak is the volcano's rim");
    // No other summit stands within 15 m of it.
    for (let x = -WILD_HALF; x < WILD_HALF; x += 6) {
        for (let z = -WILD_HALF; z < 0; z += 6) {
            if (Math.hypot(x - CRATER.x, z - CRATER.z) < 110) continue;
            assert.ok(sampleWildGround(x, z).height < r.peak.h - 15, `a rival summit at ${x}, ${z}`);
        }
    }
});

test("v3: one water course, level or falling all the way: crater lake → breach → falls → pool → river → lake → wetland → sea", async () => {
    const r = await measured();
    assert.ok(r.falls.drop >= 25, `the falls drop ${r.falls.drop} m`);
    assert.ok(Math.abs(OUTLET[0].level - CRATER.level) < 1e-9 && OUTLET.at(-1)!.level <= OUTLET[0].level);
    assert.ok(FALLS_LIP <= OUTLET.at(-1)!.level && FALLS_LIP > PLUNGE_POOL.level);
    assert.ok(RIVER_UPPER[0].level <= PLUNGE_POOL.level);
    for (const reach of [RIVER_UPPER, RIVER_LOWER]) for (let i = 1; i < reach.length; i++) assert.ok(reach[i].level <= reach[i - 1].level, "falling");
    assert.equal(RIVER_UPPER.at(-1)!.level, LAKE.level);
    assert.equal(RIVER_LOWER[0].level, LAKE.level);
    assert.equal(RIVER_LOWER.at(-1)!.level, 0);
    // The falls' pool sits under the volcano's south face, the river leaves it southward to the lake.
    assert.ok(PLUNGE_POOL.z > CRATER.z && Math.abs(PLUNGE_POOL.x - CRATER.x) < 25);
    assert.ok(Math.hypot(RIVER_UPPER[0].x - PLUNGE_POOL.x, RIVER_UPPER[0].z - PLUNGE_POOL.z) < 10);
    const path = outflowPath();
    for (let i = 1; i < path.length; i++) assert.ok(path[i].y <= path[i - 1].y + 1e-9);
    // The cliff is made (its skin and its colliders) on the moved cone's own slope.
    const skin = cliffSkin();
    assert.ok(skin.positions.length > 1000, "the cliff's skin");
    assert.ok(fallsBlocks().length > 10, "the cliff's colliders");
    // The lake and the crater lake hold water.
    assert.equal(sampleWildGround(LAKE.x, LAKE.z).freshLevel, LAKE.level);
    assert.equal(sampleWildGround(CRATER.x, CRATER.z + 8).freshLevel, CRATER.level);
});

test("v3: every zone's site on its own ground, its capacity past its year's count, the spawn validator at 0 failures", () => {
    const sites = wildZoneSites();
    for (const [zone, site] of Object.entries(sites)) assert.ok(Math.abs(site.x) < WILD_HALF && Math.abs(site.z) < WILD_HALF, zone);
    for (const c of wildCapacities()) if (c.headroomYear !== null) assert.ok(c.headroomYear >= 1, `${c.zone}: headroom ${c.headroomYear}`);
    const r = validateWild();
    assert.deepEqual(r.failures.slice(0, 5), [], `${r.failures.length} failures`);
    assert.equal(r.fallbacks.length, 0);
    assert.ok(r.placements > 4000);
});

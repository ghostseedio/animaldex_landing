/**
 * Habitat type corrections (docs/ark/zone-corrections.md): every corrected kind has a home in its right zone beside the one
 * in its stored zone, so nobody aboard loses a home and no newcomer arrives without one, whichever zone the engine sends.
 */
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {join} from "node:path";
import test from "node:test";
import depthRows from "@/ark-scene/depth-bands.json";
import mapRows from "@/ark-scene/map/species.json";
import {mapSlugs, mapSpecies} from "@/ark-scene/map/species";
import * as P from "@/ark-scene/positions/positions";
import {onBehaviourSchedule} from "@/ark-scene/schedule-water";
import {depthTable, heldOffWater, speciesDepth} from "@/ark-scene/sea-depth";
import {ARK_ZONES, type ArkZone} from "@/ark-scene/types";

const root = process.cwd();
const list = readFileSync(join(root, "docs/ark/zone-corrections.tsv"), "utf8").trim().split("\n").slice(1).map((line) => {
    const [number, name, slug, stored, right] = line.split("\t");
    return {number: Number(number), name, slug, stored: stored as ArkZone, right: right as ArkZone};
});
const target = new Map(list.map((row) => [row.slug, row]));

test("the list: 208 kinds, each a real zone and another than the stored one, the same in the SQL", () => {
    assert.equal(list.length, 208);
    assert.equal(target.size, 208);
    const sql = readFileSync(join(root, "docs/ark/zone-corrections.sql"), "utf8");
    for (const {slug, stored, right} of list) {
        assert.ok(ARK_ZONES.includes(stored) && ARK_ZONES.includes(right) && stored !== right, slug);
        assert.ok(sql.includes(`'${slug}', '${stored}', '${right}')`), `${slug} in the SQL`);
    }
});

test("atlas v3: a home in the stored zone and in the right one, for every corrected kind", () => {
    const atlas = P.decodeAtlas(JSON.parse(readFileSync(join(root, "src/ark-scene/positions/atlas-v3.json"), "utf8")));
    for (const {slug, stored, right} of list) {
        for (const zone of [stored, right]) {
            for (const slot of [0, 1, 5, 23]) {
                const home = P.homeOf(atlas, {island: "wild", zone, slug, speciesId: `sp-${slug}`, slot, rank: slot % 3});
                assert.ok(home && Number.isFinite(home.x) && home.r > 0, `${slug} in ${zone}, slot ${slot}`);
            }
        }
        // Any other zone still has none: the row says what is known, and nothing else.
        const other = ARK_ZONES.find((zone) => zone !== stored && zone !== right)!;
        assert.equal(P.homeCentre(atlas, {zone: other, slug, speciesId: `sp-${slug}`, slot: 0}), null, `${slug} in ${other}`);
    }
});

test("a corrected zone's own table row is read only for an animal of that zone", () => {
    const depth = Object.keys((depthRows as {species: Record<string, unknown>}).species).filter((key) => key.includes("#"));
    const map = Object.keys((mapRows as unknown as {species: Record<string, unknown>}).species).filter((key) => key.includes("#"));
    assert.equal(depth.length, 10);
    assert.equal(map.length, 7);
    for (const key of [...depth, ...map]) {
        const [slug, zone] = key.split("#");
        assert.equal(target.get(slug)?.right, zone, key);
    }
    assert.ok(!Object.keys(depthTable()).some((key) => key.includes("#")) && !mapSlugs().some((key) => key.includes("#")), "no slug has a zone in it");
    // The storm petrel floats on the open ocean; on its shore it is as before.
    assert.equal(speciesDepth("european-storm-petrel", "open_ocean")?.band, "surface");
    assert.equal(speciesDepth("european-storm-petrel", "seashore"), null);
    assert.equal(speciesDepth("dusky-sleeper", "river_lake")?.water, "fresh");
    assert.equal(speciesDepth("dusky-sleeper", "coral_reef")?.water, "salt");
    assert.equal(mapSpecies("stone-centipede", "woodland")?.spawn, "logs_deadwood");
    assert.equal(mapSpecies("stone-centipede", "desert")?.spawn, "desert_sand");
});

test("the misfiled butterfly is held off the water only while its zone is the sea", () => {
    assert.ok(heldOffWater("striped-albatross"));
    assert.ok(heldOffWater("striped-albatross", "open_ocean"));
    assert.equal(heldOffWater("striped-albatross", "grassland"), null);
    assert.equal(onBehaviourSchedule("striped-albatross", "open_ocean"), false);
    assert.equal(onBehaviourSchedule("striped-albatross", "grassland"), true);
    assert.equal(onBehaviourSchedule("magnificent-frigatebird", "open_ocean"), false);
});

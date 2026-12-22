/**
 * Fire parity in the scene (lane SIM-EVENTS, 2026-12-19; AnimalDex `_shared/ark-ecology/fire-life.ts`, engine switch
 * fire_warning): the read's `warn` is kept, the fire shows from its smoke (only smoke, thickening toward the flames, rising
 * where the flames come first), the two new rows (`fire_warning`, `lived_through_fire`) are said in every language and taken
 * by the decoder only while the environment's lines are on. A read without `warn` is exactly as before.
 */

import assert from "node:assert/strict";
import {readFileSync, readdirSync} from "node:fs";
import test from "node:test";
import {fireCellCentre, zoneFuelCells, type FireSpec} from "@/ark-scene/positions/wildfire";
import {FIRE_LIFE_KINDS, FireRecord, WARN_SMOKE, decodeFireLevels, fireLookAt, smokePoints, wildFireGrid} from "@/ark-scene/wildfire-scene";
import {ARK_FIRE_ENGLISH, fireItems} from "@/ark-scene/live/fire-lines";
import {arkLiveTextOf} from "@/ark-scene/live/controller";
import {decodeArkEvents} from "@/lib/ark-life";
import {setEnvKinds} from "@/ark-scene/env/lines";
import {ENV_KINDS} from "@/ark-scene/env/detect";

function spec(): FireSpec {
    const grid = wildFireGrid();
    const c = zoneFuelCells(grid, "grassland")[500];
    const at = fireCellCentre(grid, c);
    return {id: "grassland:3", zone: "grassland", start: 1300.1, until: 1302, x: at.x, z: at.z, ros: 0.4 * 3314, lb: 3.5, wx: 0.8, wz: 0.6, share: 0.35};
}

test("the read's warn is kept (before start only); without it the fire is decoded as before", () => {
    const s = spec();
    const read = (fire: Record<string, unknown>) => decodeFireLevels({zones: {"wild|grassland": {fire: {...s, out: 1301, ...fire}}}});
    assert.equal(read({warn: 1300})[0].warn, 1300);
    assert.equal("warn" in read({})[0], false);
    assert.equal("warn" in read({warn: 1300.5})[0], false, "a warn after the start is not a warning");
    assert.equal("warn" in read({warn: "x"})[0], false);
});

test("from the smoke: the fire shows, only smoke (thickening from WARN_SMOKE), rising at the cells the flames reach first", () => {
    const s = spec();
    const rec = new FireRecord();
    rec.setLevels([{spec: s, out: null, burnt: null, flushUntil: null, warn: 1300}]);
    assert.equal(rec.showing(1299.99).length, 0);
    const shown = rec.showing(1300.02);
    assert.equal(shown.length, 1);
    const {front, flushUntil} = shown[0];
    const early = fireLookAt(front, flushUntil, 1300, 1300);
    const late = fireLookAt(front, flushUntil, 1300.09, 1300);
    assert.deepEqual([early.burning, early.scar, early.flush, early.warning], [false, 0, 0, true]);
    assert.ok(Math.abs(early.smoke - WARN_SMOKE) < 1e-9);
    assert.ok(late.smoke > early.smoke && late.smoke <= 1);
    // At the start the flames: the look is the fire's own (no warning).
    assert.deepEqual(fireLookAt(front, flushUntil, 1300.2, 1300), fireLookAt(front, flushUntil, 1300.2));
    // Without a warn the look before the start is nothing (as before).
    assert.equal(fireLookAt(front, flushUntil, 1300.05).smoke, 0);
    // The smoke's spots: among the first cells the front reaches, the same every time.
    const pts = smokePoints(wildFireGrid(), front, 4);
    assert.equal(pts.length, 4);
    assert.deepEqual(pts, smokePoints(wildFireGrid(), front, 4));
    const firstArrivals = front.times.slice(0, 24);
    for (const p of pts) assert.ok(p.at <= firstArrivals[firstArrivals.length - 1] + 1e-9);
});

test("the two rows: said in English and every language; good news for an animal that got away; the decoder takes them only with the lines on", () => {
    const at = "2026-12-19T01:00:00.000Z";
    const rows = [
        {id: 1, kind: "fire_warning", at, ark_day: 1300, species: "Plains Zebra", fire: {zone: "grassland", id: "grassland:3", warn: 1300}},
        {id: 2, kind: "lived_through_fire", at, species: "Plains Zebra", animal: {id: "z1", name: "Plains Zebra", species_profile_id: "z", zone: "grassland"}},
        {id: 3, kind: "lived_through_fire", at, species: "Plains Zebra"},
        {id: 4, kind: "meal", at}
    ];
    const items = fireItems(rows, null, -Infinity, () => false, arkLiveTextOf({}), null);
    assert.deepEqual(items.map((i) => i.line), ["Grassland: smoke on the wind, a wildfire is coming", "A Plains Zebra got away from the wildfire"]);
    assert.deepEqual(items.map((i) => i.kind), ["gone", "revived"]);
    const en = JSON.parse(readFileSync("src/data/locales/en.json", "utf8")).ark.live;
    assert.equal(en.fireWarning, ARK_FIRE_ENGLISH.fireWarning);
    assert.equal(en.fireLived, ARK_FIRE_ENGLISH.fireLived);
    const files = ["src/data/locales/en.json", "src/data/locales/id.json", ...readdirSync("src/data/locales/ark").map((f) => `src/data/locales/ark/${f}`)];
    assert.equal(files.length, 45);
    for (const file of files) {
        const live = JSON.parse(readFileSync(file, "utf8")).ark.live;
        assert.ok(typeof live.fireWarning === "string" && live.fireWarning.includes("{zone}"), `${file} fireWarning`);
        assert.ok(typeof live.fireLived === "string" && live.fireLived.includes("{aAnimal}"), `${file} fireLived`);
    }
    // The front door's list is unchanged (the page's static budget); the lines chunk adds the two kinds.
    for (const k of FIRE_LIFE_KINDS) assert.equal(ENV_KINDS.includes(k), false);
    setEnvKinds(false);
    assert.deepEqual(decodeArkEvents(rows, null).map((e) => e.kind), ["meal"]);
    setEnvKinds(true);
    try {
        assert.deepEqual(decodeArkEvents(rows, null).map((e) => e.kind), ["fire_warning", "lived_through_fire", "lived_through_fire", "meal"]);
    } finally {
        setEnvKinds(false);
    }
});

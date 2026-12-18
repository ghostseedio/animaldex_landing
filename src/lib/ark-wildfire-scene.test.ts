/**
 * The environment layer's wildfire in the scene (lane ark-env-scene; ~/AnimalDex-work/ark-env/DESIGN.md §12, amendment
 * B1): the shared front module pinned byte for byte, the fire grid the atlas's, the read's specs and the rows decoded, the
 * replay deterministic, the look's timing, the burn map's bytes, the log's lines in every language, flag-off identity.
 */

import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync, readdirSync} from "node:fs";
import test from "node:test";
import {decodeAtlas} from "@/ark-scene/positions/positions";
import {FLAME_DAYS, WILDFIRE_VERSION, fireCellCentre, fireFront, fireGridOf, flamingCells, zoneFuelCells, type FireSpec} from "@/ark-scene/positions/wildfire";
import {FIRE_FLUSH_DAYS, FireRecord, burnMapBytes, decodeFireLevels, decodeFireSpec, fireLookAt, fireRows, fireWeather, fireWind, flamePoints, hasFireLevels, hasFireRows, wildFireGrid} from "@/ark-scene/wildfire-scene";
import {ARK_FIRE_ENGLISH, fireItems, fireText} from "@/ark-scene/live/fire-lines";
import {arkLiveTextOf} from "@/ark-scene/live/controller";
import {decodeArkEvents} from "@/lib/ark-life";
import {setEnvKinds} from "@/ark-scene/env/lines";
import {withGrazing} from "@/ark-scene/grass-grazed";
import {GROUND_ANCHOR, droughtGroundShader, hookEnvironment} from "@/ark-scene/drought-look";

const sha = (file: string) => createHash("sha256").update(readFileSync(file)).digest("hex");
const PIN = JSON.parse(readFileSync("src/ark-scene/positions/PIN.json", "utf8")) as {wildfire: {sha256: Record<string, string>}};

/** A dry-season grassland fire lit at the grassland cell nearest the zone's heart (the stills' fixture). */
function fixture(): FireSpec {
    const grid = wildFireGrid();
    let best = -1;
    let bestD = Infinity;
    for (const c of zoneFuelCells(grid, "grassland")) {
        const at = fireCellCentre(grid, c);
        const d = Math.hypot(at.x - 92, at.z - 144);
        if (d < bestD) {
            bestD = d;
            best = c;
        }
    }
    const at = fireCellCentre(grid, best);
    return {id: "grassland:3", zone: "grassland", start: 1300, until: 1302, x: at.x, z: at.z, ros: 0.4 * 3314, lb: 3.5, wx: 0.8, wz: 0.6, share: 0.35, winds: [[0.8, 0.6, 3.5, 1325.6], [0.6, 0.8, 3, 1100]]};
}

test("pin: wildfire.ts is the engine's (AnimalDex _shared/ark-positions), byte for byte; the fire grid is pinned", () => {
    assert.equal(sha("src/ark-scene/positions/wildfire.ts"), PIN.wildfire.sha256["wildfire.ts"]);
    assert.equal(sha("src/ark-scene/positions/fire-grid-v3.json"), PIN.wildfire.sha256["fire-grid-v3.json"]);
    assert.equal(WILDFIRE_VERSION, 1);
    assert.equal(JSON.parse(readFileSync("src/ark-scene/positions/fire-grid-v3.json", "utf8")).wildfireVersion, WILDFIRE_VERSION);
});

test("the fire grid is exactly the v3 atlas's (fireGridOf over atlas-v3.json's wild island)", () => {
    const atlas = decodeAtlas(JSON.parse(readFileSync("src/ark-scene/positions/atlas-v3.json", "utf8")));
    const fromAtlas = fireGridOf(atlas.islands.wild as never)!;
    const ours = wildFireGrid();
    assert.deepEqual({...ours, fuel: undefined}, {...fromAtlas, fuel: undefined});
    assert.equal(ours.fuel.length, fromAtlas.fuel.length);
    assert.ok(ours.fuel.every((f, i) => f === fromAtlas.fuel[i]));
    assert.ok(zoneFuelCells(ours, "grassland").length > 500);
});

test("the read's fires: specs checked, wild zones only; a read without one has none", () => {
    const spec = fixture();
    const read = {day: 1300, zones: {"wild|grassland": {level: 0.7, fire: {...spec, out: 1301.36, v: 1}, burnt: 0.2}, "wild|desert": {level: 1}, "town|farm_garden": {level: 1, fire: spec}}};
    assert.equal(hasFireLevels(read), true);
    assert.equal(hasFireLevels({day: 1, zones: {"wild|grassland": {level: 1}}}), false);
    const fires = decodeFireLevels(read);
    assert.equal(fires.length, 1);
    assert.deepEqual(fires[0].spec, spec);
    assert.equal(fires[0].out, 1301.36);
    assert.equal(fires[0].flushUntil, null);
    assert.equal(decodeFireSpec({...spec, ros: "fast"}), null);
    assert.equal(decodeFireSpec({...spec, zone: "moon"}), null);
    assert.equal(decodeFireSpec({...spec, winds: [[1, 2, 3]]})!.winds, undefined, "a malformed winds table is dropped whole");
    assert.equal(decodeFireLevels({zones: {"wild|desert": {fire: spec}}}).length, 0, "a spec under another zone's key");
});

test("the replay: the same spec gives the same front, bit for bit; the line is the cells within FLAME_DAYS", () => {
    const grid = wildFireGrid();
    const a = fireFront(grid, fixture());
    const b = fireFront(wildFireGrid(), JSON.parse(JSON.stringify(fixture())));
    assert.deepEqual(a.times, b.times);
    assert.deepEqual(a.cells, b.cells);
    assert.ok(a.burnt > 50 && a.out > 1300 && a.out <= 1302, `burnt ${a.burnt}, out ${a.out}`);
    const mid = 1300 + (a.out - 1300) / 2;
    const line = flamingCells(a, mid);
    assert.ok(line.length > 0);
    for (const c of line) assert.ok(a.at[c] > mid - FLAME_DAYS && a.at[c] <= mid);
    assert.deepEqual(flamePoints(grid, a, mid, 5), flamePoints(grid, b, mid, 5));
    assert.ok(flamePoints(grid, a, mid, 5).length <= 5);
    assert.deepEqual(fireWind(fixture(), 1300.5), {x: 0.8, z: 0.6});
    assert.deepEqual(fireWind(fixture(), 1301.2), {x: 0.6, z: 0.8});
    assert.deepEqual(fireWind(fixture(), 1309), {x: 0.6, z: 0.8});
});

test("the look: burning, then the black scar fading into the green flush, all over by the flush's end", () => {
    const front = fireFront(wildFireGrid(), fixture());
    const flushUntil = front.out + FIRE_FLUSH_DAYS;
    assert.deepEqual(fireLookAt(front, flushUntil, 1299), {burning: false, scar: 0, flush: 0, smoke: 0});
    const burning = fireLookAt(front, flushUntil, 1300.1);
    assert.ok(burning.burning && burning.scar === 1 && burning.smoke === 1 && burning.flush === 0);
    const after = fireLookAt(front, flushUntil, front.out + 2);
    assert.ok(!after.burning && after.scar > 0.9 && after.smoke === 0, JSON.stringify(after));
    const green = fireLookAt(front, flushUntil, front.out + 20);
    assert.ok(green.flush > 0.9 && green.scar < 0.5, JSON.stringify(green));
    assert.equal(fireLookAt(front, flushUntil, flushUntil).flush, 0);
    // The record keeps a fire after the read stops carrying it, until its flush is over.
    const record = new FireRecord();
    record.setLevels(decodeFireLevels({zones: {"wild|grassland": {fire: fixture()}}}));
    record.setLevels([]);
    assert.equal(record.showing(1300.2).length, 1);
    assert.equal(record.showing(1299).length, 0, "not yet lit");
    assert.equal(record.showing(flushUntil + 1).length, 0, "its flush over");
    assert.equal(record.front(record.showing(1300.2)[0].fire), record.front(record.showing(1300.3)[0].fire), "built once");
});

test("the burn map: arrivals in 16 bits after the base, burnt cells marked, the same bytes everywhere", () => {
    const grid = wildFireGrid();
    const front = fireFront(grid, fixture());
    const a = burnMapBytes(grid, [front], 1300, 2);
    assert.deepEqual(a, burnMapBytes(grid, [fireFront(grid, fixture())], 1300, 2));
    let burnt = 0;
    for (let c = 0; c < grid.fuel.length; c++) if (a[c * 4 + 2] === 255) burnt++;
    assert.equal(burnt, front.burnt);
    const c = front.cells[front.burnt - 1];
    const back = ((a[c * 4] << 8) | a[c * 4 + 1]) / 65535 * 2 + 1300;
    assert.ok(Math.abs(back - front.times[front.burnt - 1]) < 2 / 65535 + 1e-9);
});

test("fire rows: the zone from the read's fire, a burned animal's own zone; a burned row without its animal says nothing", () => {
    const at = "2026-12-18T09:00:00.000Z";
    const rows = [
        {id: 1, kind: "fire_started", at, ark_day: 1300, species: "Plains Zebra", species_profile_id: "z", fire: {zone: "grassland", id: "grassland:3"}},
        {id: 2, kind: "burned", at, species: "Leopard Tortoise", animal: {id: "t1", name: "Leopard Tortoise", species_profile_id: "lt", zone: "grassland"}},
        {id: 3, kind: "burned", at, species: "Leopard Tortoise"},
        {id: 4, kind: "fire_out", at, payload: {zone: "grassland", fire: "grassland:3"}},
        {id: 5, kind: "meal", at}
    ];
    assert.equal(hasFireRows(rows), true);
    assert.equal(hasFireRows([{kind: "meal"}]), false);
    const read = fireRows({events: rows}, null);
    assert.deepEqual(read.map((r) => [r.kind, r.zone, r.fire]), [["fire_started", "grassland", "grassland:3"], ["burned", "grassland", null], ["fire_out", "grassland", "grassland:3"]]);
    const words = arkLiveTextOf({});
    const items = fireItems(rows, null, -Infinity, () => false, words, null);
    assert.deepEqual(items.map((i) => i.line), ["Grassland: lightning has started a wildfire", "A Leopard Tortoise was caught by the wildfire", "Grassland: the wildfire is out"]);
    assert.deepEqual(items.map((i) => i.kind), ["gone", "gone", "revived"]);
    const fr = JSON.parse(readFileSync("src/data/locales/ark/fr.json", "utf8")).ark;
    assert.equal(fireText({kind: "fire_spread", zone: "grassland", animal: null}, {live: fr.live, replay: fr.replay} as never, fr.zones), "Prairie : l'incendie s'étend");
    // The shared decoder: off, exactly as before; on, the four kinds.
    setEnvKinds(false);
    assert.deepEqual(decodeArkEvents(rows, null).map((e) => e.kind), ["meal"]);
    setEnvKinds(true);
    try {
        assert.deepEqual(decodeArkEvents(rows, null).map((e) => e.kind), ["fire_started", "burned", "burned", "fire_out", "meal"]);
    } finally {
        setEnvKinds(false);
    }
});

test("every language has the four fire lines with their placeholders; English matches en.json", () => {
    const en = JSON.parse(readFileSync("src/data/locales/en.json", "utf8")).ark.live;
    for (const [key, line] of Object.entries(ARK_FIRE_ENGLISH)) assert.equal(en[key], line, key);
    const files = ["src/data/locales/en.json", "src/data/locales/id.json", ...readdirSync("src/data/locales/ark").map((f) => `src/data/locales/ark/${f}`)];
    assert.equal(files.length, 45);
    for (const file of files) {
        const live = JSON.parse(readFileSync(file, "utf8")).ark.live;
        for (const key of ["fireStarted", "fireSpread", "fireOut"]) assert.ok(typeof live[key] === "string" && live[key].includes("{zone}"), `${file} ${key}`);
        assert.ok(typeof live.fireBurned === "string" && live.fireBurned.includes("{aAnimal}"), `${file} fireBurned`);
    }
});

test("flag-off identity and the shaders: no fire code without the define; the weather unchanged without smoke", () => {
    const env = {fog: 0.2, rain: 0.1};
    assert.equal(fireWeather(env, 0), env);
    assert.equal(fireWeather(env, 0.5).smoke, 0.5);
    const compile = (env: boolean) => {
        const material = {defines: {ARK_GRAZED: 1}, needsUpdate: false, onBeforeCompile: () => undefined, customProgramCacheKey: () => "grass"} as never as {onBeforeCompile: (s: unknown, r: unknown) => void};
        withGrazing(material as never);
        if (env) hookEnvironment({ground: null, water: null, grass: () => material as never});
        const shader = {uniforms: {} as Record<string, unknown>, vertexShader: "#include <common>\nvoid main() {\n#include <project_vertex>\n}"};
        material.onBeforeCompile(shader, null);
        return shader;
    };
    assert.ok(!compile(false).vertexShader.includes("arkFire"));
    const on = compile(true);
    assert.ok(on.vertexShader.includes("vec4 arkFireAt(vec2 xz)") && on.vertexShader.includes("arkFireAt(droughtRoot)"));
    assert.ok(["arkFireMap", "arkFireRect", "arkFireCells", "arkFireClock", "arkFireLife"].every((u) => u in on.uniforms));
    const ground = droughtGroundShader("uniform float envWetness;\nuniform float envPuddles;\nvoid main() {\n" + GROUND_ANCHOR + "\n}");
    assert.ok(ground.includes("vec4 arkFireAt(vec2 xz)") && ground.includes("totalEmissiveRadiance +="));
});

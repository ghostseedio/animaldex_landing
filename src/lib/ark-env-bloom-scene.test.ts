/**
 * The environment layer's mast years, blooms, emergences and the wildfire's polish in the scene (lane ark-env-scene2;
 * ~/AnimalDex-work/ark-env/DESIGN.md §12, §13): the vegetation read's and the rows' decoding, the looks' math, the bloom
 * map's bytes, the swarms' sites, the log's lines in every language, the shaders' anchors, and the fire's flame front (its
 * Byram lengths from the shared replay, its level of detail and budget, the same flame for every viewer).
 */

import assert from "node:assert/strict";
import {readFileSync, readdirSync} from "node:fs";
import test from "node:test";
import {BloomRecord, EMERGENCE_PULSES, LITTER_DAYS, bloomLookAt, bloomRows, bloomShows, cropShow, decodeBloomLevels, emergenceStrength, hasBloomLevels} from "@/ark-scene/bloom";
import {ARK_BLOOM_ENGLISH, bloomItems, bloomKey, bloomText} from "@/ark-scene/live/bloom-lines";
import {arkLiveTextOf} from "@/ark-scene/live/controller";
import {bloomMapBytes} from "@/ark-scene/bloom-look";
import {GRASS_ANCHOR, TREE_FRAGMENT_ANCHOR, TREE_VERTEX_ANCHOR, envGrassShader, envTreeShader} from "@/ark-scene/drought-look";
import {swarmSites} from "@/ark-scene/emergence-look";
import {ARK_DAY_SECONDS, cellHash, flameLayout, flameLength, flamesPerCell, localSpread, wildFireGrid} from "@/ark-scene/wildfire-scene";
import {fireCellCentre, fireFront, flamingCells, zoneFuelCells, type FireSpec} from "@/ark-scene/positions/wildfire";
import type {ArkZone} from "@/ark-scene/types";

const AT = "2026-12-18T08:00:00.000Z";
const CHIPMUNK = "00000000-0000-4000-8000-0000000000c1";
const snapshot = {animals: [
    {id: "a1", species_profile_id: CHIPMUNK, zone: "woodland", island: "wild"},
    {id: "a2", species_profile_id: CHIPMUNK, zone: "woodland", island: "wild"},
    {id: "a3", species_profile_id: CHIPMUNK, zone: "grassland", island: "wild"}
]} as never;

test("the read's crops and emergences: wild zones only, each zone's own type; a plain read has none", () => {
    const plain = {day: 1200, zones: {"wild|woodland": {level: 0.9}, "town|farm_garden": {level: 1, mast: 2}}};
    assert.equal(hasBloomLevels(plain), false);
    assert.equal(decodeBloomLevels(plain).masts.size, 0);
    const read = {day: 1200, zones: {
        "wild|woodland": {level: 0.9, seeds: 2.6, mast: 2.6, mastType: "mast", mastPhase: "crop", mastUntil: 1290},
        "wild|rainforest": {level: 0.9, mast: 3.1, mastType: "general_flowering", mastPhase: "flowers", mastUntil: 1400},
        "wild|desert": {level: 0.5, mast: 2.2, mastType: "mast", mastUntil: 1300},
        "wild|grassland": {level: 0.8, emergence: "alates", emergenceUntil: 1203},
        "wild|wetland": {level: 0.8, emergence: "alates", emergenceUntil: 1203},
        "wild|river_lake": {level: 0.8, emergence: "mayflies", emergenceUntil: 1201},
        "town|farm_garden": {level: 1, mast: 2, mastType: "mast"}
    }};
    assert.equal(hasBloomLevels(read), true);
    const bloom = decodeBloomLevels(read);
    assert.equal(bloom.day, 1200);
    assert.deepEqual(Array.from(bloom.masts.keys()).sort(), ["rainforest", "woodland"], "the desert's type is a superbloom, not a mast: ignored");
    assert.deepEqual(bloom.masts.get("woodland"), {type: "mast", phase: "crop", mast: 2.6, until: 1290});
    assert.equal(bloom.masts.get("rainforest")!.phase, "flowers");
    assert.deepEqual(Array.from(bloom.emergences.keys()).sort(), ["grassland", "river_lake"], "a wetland's emergence is mayflies");
});

test("the looks: a mast's nuts and litter, a flowering's blossom then fruit, a superbloom's carpet then seed heads; litter after", () => {
    assert.equal(cropShow(1), 0);
    assert.ok(cropShow(1.5) < cropShow(2) && cropShow(2) < cropShow(3) && cropShow(3) === 1);
    const mast = bloomLookAt({type: "mast", phase: "crop", mast: 2.6, until: 1290}, 1250);
    assert.ok(mast.nuts > 0.9 && mast.litter === mast.nuts && mast.blossom === 0 && mast.carpet === 0);
    const flowers = bloomLookAt({type: "general_flowering", phase: "flowers", mast: 3, until: 1400}, 1250);
    assert.ok(flowers.blossom > 0.9 && flowers.fruit === 0);
    const fruit = bloomLookAt({type: "general_flowering", phase: "crop", mast: 3, until: 1400}, 1350);
    assert.ok(fruit.fruit > 0.9 && fruit.blossom === 0 && fruit.litter > 0);
    const carpet = bloomLookAt({type: "superbloom", phase: "flowers", mast: 2.4, until: 1300}, 1250);
    assert.ok(carpet.carpet > 0.8 && carpet.seeds === 0);
    assert.ok(bloomLookAt({type: "superbloom", phase: "crop", mast: 2.4, until: 1300}, 1280).seeds > 0.8);
    // An ordinary year's multiplier shows nothing; past its end only the litter, fading over LITTER_DAYS.
    assert.equal(bloomShows(bloomLookAt({type: "mast", phase: "crop", mast: 1, until: 1290}, 1250)), false);
    const after = bloomLookAt({type: "mast", phase: "crop", mast: 2.6, until: 1290}, 1300);
    assert.ok(after.litter > 0 && after.nuts === 0);
    assert.equal(bloomShows(bloomLookAt(null, 1290 + LITTER_DAYS + 1, 1290)), false);
});

test("the swarms: each night its pulse (alates the first night biggest, mayflies the middle one), nothing outside", () => {
    const alates = {type: "alates" as const, until: 1203};
    assert.equal(emergenceStrength(alates, 1199.9), 0);
    assert.equal(emergenceStrength(alates, 1203), 0);
    const nights = [1200.5, 1201.5, 1202.5].map((d) => emergenceStrength(alates, d));
    assert.ok(nights[0] === 1 && nights[1] < nights[0] && nights[2] < nights[1]);
    assert.ok(Math.abs(nights[1] - EMERGENCE_PULSES.alates[1] / EMERGENCE_PULSES.alates[0]) < 1e-9);
    const mayflies = [1200.5, 1201.5, 1202.5].map((d) => emergenceStrength({type: "mayflies", until: 1203}, d));
    assert.ok(mayflies[1] === 1 && mayflies[0] < 1 && mayflies[2] < 1);
    assert.equal(emergenceStrength({type: "mayflies", until: null}, 1201), 0);
});

test("the record: a crop the read lets go leaves its litter; a swarm's rows bring its nights before the read does", () => {
    const record = new BloomRecord();
    record.setLevels(decodeBloomLevels({day: 1280, zones: {"wild|woodland": {mast: 2.6, mastType: "mast", mastPhase: "crop", mastUntil: 1290}}}));
    assert.ok(record.looks(1285).get("woodland")!.nuts > 0.9);
    record.setLevels(decodeBloomLevels({day: 1291, zones: {"wild|woodland": {level: 0.9}}}));
    const left = record.looks(1295).get("woodland")!;
    assert.ok(left.litter > 0 && left.nuts === 0);
    assert.equal(record.looks(1290 + LITTER_DAYS + 2).size, 0);
    record.addRows(bloomRows([{id: 7, kind: "emergence", at: AT, ark_day: 1300, species: "Termite", species_profile_id: "t", emergence: {zone: "grassland", type: "alates", from: 1300, until: 1303}}], null));
    assert.deepEqual(Array.from(record.swarms(1300.4)), [["grassland", {type: "alates", strength: 1}]]);
    assert.equal(record.swarms(1304).size, 0);
});

test("the rows: the zone from the read's object, the payload, else where the kind lives; lines in the reader's words", () => {
    const rows = [
        {id: 1, kind: "mast_began", at: AT, ark_day: 943, species: "Eastern Chipmunk", species_profile_id: CHIPMUNK, mast: {zone: "woodland", type: "mast", from: 943, until: 1065}},
        {id: 2, kind: "mast_began", at: AT, ark_day: 756, species: "Orangutan", species_profile_id: "o", payload: {zone: "rainforest", type: "general_flowering"}},
        {id: 3, kind: "mast_ended", at: AT, ark_day: 1065, species: "Eastern Chipmunk", species_profile_id: CHIPMUNK},
        {id: 4, kind: "emergence", at: AT, ark_day: 896, species: "Giant Burrowing Mayfly", species_profile_id: "m", emergence: {zone: "river_lake", type: "mayflies", cue: "season", from: 896, until: 899}},
        {id: 5, kind: "emergence", at: AT, species: "Termite", species_profile_id: "nobody"},
        {id: 6, kind: "meal", at: AT}
    ];
    const read = bloomRows(rows, snapshot);
    assert.deepEqual(read.map((r) => [r.id, r.kind, r.zone, r.type]), [["1", "mast_began", "woodland", "mast"], ["2", "mast_began", "rainforest", "general_flowering"], ["3", "mast_ended", "woodland", "mast"], ["4", "emergence", "river_lake", "mayflies"]]);
    const items = bloomItems(rows, snapshot, -Infinity, () => false, arkLiveTextOf({}), null);
    assert.deepEqual(items.map((i) => i.line), ["Woodland: a mast year, the trees are heavy with nuts", "Rainforest: the whole forest is in flower at once", "Woodland: the mast year is over", "River and lake: mayflies are rising over the water in clouds"]);
    assert.ok(items.every((i) => i.kind === "revived" && i.focus.animalId === null));
    assert.equal(bloomItems(rows, snapshot, -Infinity, (key) => key === "bloom:1", arkLiveTextOf({}), null).length, 3, "said once");
    const fr = JSON.parse(readFileSync("src/data/locales/ark/fr.json", "utf8")).ark;
    assert.equal(bloomText({kind: "mast_began", type: "superbloom", zone: "desert"}, {live: fr.live, replay: fr.replay} as never, fr.zones), "Désert : une superfloraison, le désert est un tapis de fleurs");
    assert.equal(bloomKey({kind: "emergence", type: "alates"}), "alatesFlew");
    assert.equal(bloomKey({kind: "mast_ended", type: "general_flowering"}), "bloomEnded");
});

test("every language has the eight crop and swarm lines with their placeholder; English matches en.json", () => {
    const en = JSON.parse(readFileSync("src/data/locales/en.json", "utf8")).ark.live;
    for (const [key, line] of Object.entries(ARK_BLOOM_ENGLISH)) assert.equal(en[key], line, key);
    const files = ["src/data/locales/en.json", "src/data/locales/id.json", ...readdirSync("src/data/locales/ark").map((f) => `src/data/locales/ark/${f}`)];
    assert.equal(files.length, 45);
    for (const file of files) {
        const live = JSON.parse(readFileSync(file, "utf8")).ark.live;
        for (const key of Object.keys(ARK_BLOOM_ENGLISH)) {
            assert.equal(typeof live[key], "string", `${file} ${key}`);
            assert.deepEqual(live[key].match(/\{[a-zA-Z]+\}/g), ["{zone}"], `${file} ${key}: ${live[key]}`);
        }
    }
});

test("the bloom map's bytes: a function of the looks, each kind in its channel, each zone by its weight", () => {
    const size = 4;
    const zone = (f: (i: number) => number) => Float32Array.from({length: size * size}, (_, i) => f(i));
    const weights = {size, minX: -20, minZ: -20, span: 40, zones: new Map<ArkZone, Float32Array>([["woodland", zone((i) => (i < 8 ? 1 : 0))], ["desert", zone((i) => (i >= 8 ? 0.5 : 0))], ["rainforest", zone(() => 0)]]), fresh: new Float32Array(size * size), freshLevel: new Float32Array(size * size)};
    const looks = new Map<ArkZone, ReturnType<typeof bloomLookAt>>([["woodland", bloomLookAt({type: "mast", phase: "crop", mast: 3, until: 2000}, 1000)], ["desert", bloomLookAt({type: "superbloom", phase: "flowers", mast: 3, until: 2000}, 1000)]]);
    const a = bloomMapBytes(weights, looks);
    assert.deepEqual(a, bloomMapBytes(weights, new Map(looks)));
    const texel = (i: number) => Array.from(a.slice(i * 4, i * 4 + 4));
    assert.deepEqual(texel(0), [0, 255, 0, 0], "the woods: nuts");
    assert.deepEqual(texel(12), [0, 0, 128, 0], "the desert at half weight: half a carpet");
    const fruit = bloomMapBytes(weights, new Map([["woodland" as ArkZone, bloomLookAt({type: "general_flowering", phase: "crop", mast: 3, until: 2000}, 1000)]]));
    assert.deepEqual(Array.from(fruit.slice(0, 4)), [0, 0, 0, 255], "fruit and windfalls in A");
    assert.ok(bloomMapBytes(weights, new Map()).every((b) => b === 0));
});

test("the hooks find their anchors in the live trees and grass, and change nothing without them", () => {
    const trees = readFileSync("src/ark-scene/asset-trees.ts", "utf8");
    assert.ok(trees.includes(TREE_VERTEX_ANCHOR) && trees.includes("float arkLeafyF") && trees.includes("varying vec3 vArkLocal;"));
    const grass = readFileSync("src/ark-scene/grass-grazed.ts", "utf8");
    assert.ok(grass.includes(GRASS_ANCHOR.replace(/\n/g, "\n")), "the grazing block's first lines");
    const shader = {vertexShader: "varying vec3 vArkLocal;\nvoid main() {\n{\n    vec3 root = vec3(0.0);\n" + TREE_VERTEX_ANCHOR + "\n}\n}", fragmentShader: "varying vec3 vArkLocal;\nfloat arkLeafyF = 0.0;\nvoid main() {\n" + TREE_FRAGMENT_ANCHOR + "\n}"};
    envTreeShader(shader);
    assert.ok(shader.vertexShader.includes("vArkBloomRoot = (modelMatrix * vec4(root, 1.0)).xyz;"));
    assert.ok(shader.fragmentShader.indexOf("arkBloomAt(vArkBloomRoot.xz)") < shader.fragmentShader.indexOf(TREE_FRAGMENT_ANCHOR));
    const plain = {vertexShader: "void main() {}", fragmentShader: "void main() {}"};
    envTreeShader(plain);
    assert.deepEqual(plain, {vertexShader: "void main() {}", fragmentShader: "void main() {}"});
    assert.equal(envGrassShader("void main() {}"), "void main() {}");
});

test("the swarms' sites: the mounds of the alates' zones, hashed spots of their ground and of the mayflies' water; the same every time", () => {
    const size = 16;
    const zone = (f: (i: number) => number) => Float32Array.from({length: size * size}, (_, i) => f(i));
    const fresh = zone((i) => (i % size >= 12 ? 1 : 0));
    const weights = {size, minX: -80, minZ: -80, span: 160, zones: new Map<ArkZone, Float32Array>([["grassland", zone((i) => (i % size < 12 ? 1 : 0))], ["river_lake", zone((i) => (i % size >= 12 ? 1 : 0))]]), fresh, freshLevel: zone(() => 0.4)};
    const mounds = [{x: -50, y: 1, z: -50, top: 3.2}, {x: 70, y: 1, z: 0, top: 3}];
    const a = swarmSites(weights, () => 1, mounds);
    assert.deepEqual(a, swarmSites(weights, () => 1, mounds));
    const alates = a.filter((s) => s.type === "alates");
    const mayflies = a.filter((s) => s.type === "mayflies");
    assert.ok(alates.some((s) => s.x === -50 && s.top === 3.2), "a grassland mound, its top");
    assert.ok(!alates.some((s) => s.x === 70), "a mound over the river's texels is no alates' site");
    assert.ok(mayflies.length > 0 && mayflies.every((s) => s.zone === "river_lake" && s.y === Math.fround(0.4) && s.x >= 40));
});

/** A dry-season grassland fire (as `ark-wildfire-scene.test.ts`'s fixture). */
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
    return {id: "grassland:3", zone: "grassland", start: 1300, until: 1302, x: at.x, z: at.z, ros: 0.4 * 3314, lb: 3.5, wx: 0.8, wz: 0.6, share: 0.35};
}

test("the flame front: Byram's lengths from the shared replay (the head tall, the back low), within the field range", () => {
    const grid = wildFireGrid();
    const front = fireFront(grid, fixture());
    const mid = 1300 + (front.out - 1300) / 2;
    const cells = flamingCells(front, mid);
    assert.ok(cells.length >= 6, `${cells.length} flaming`);
    const lengths = cells.map((c) => flameLength(grid, front, c));
    const speeds = cells.map((c) => localSpread(grid, front, c));
    assert.ok(Math.max(...lengths) > 2.2 && Math.max(...lengths) <= 4, `head ${Math.max(...lengths)}`);
    assert.ok(Math.min(...lengths) < 1.6, `back ${Math.min(...lengths)}`);
    assert.ok(lengths.every((l) => l >= 0.3 && l <= 5));
    assert.ok(speeds.every((v) => v > 0 && v <= front.spec.ros + 1e-9));
    // The head is downwind: the fastest cells lie further along the wind than the slowest.
    const along = (c: number) => fireCellCentre(grid, c).x * 0.8 + fireCellCentre(grid, c).z * 0.6;
    const fast = cells[speeds.indexOf(Math.max(...speeds))];
    const slow = cells[speeds.indexOf(Math.min(...speeds))];
    assert.ok(along(fast) > along(slow));
    assert.ok(Math.abs(ARK_DAY_SECONDS - 3313.97) < 0.01);
});

test("the flame front's drawing: dense near, sparse far, within its budget; every flame the same for every viewer", () => {
    const grid = wildFireGrid();
    const front = fireFront(grid, fixture());
    const mid = 1300 + (front.out - 1300) / 2;
    assert.ok(flamesPerCell(20) > flamesPerCell(100) && flamesPerCell(100) > flamesPerCell(400) && flamesPerCell(2000) === 0);
    const head = fireCellCentre(grid, flamingCells(front, mid)[0]);
    const near = flameLayout(grid, front, mid, head, 2600);
    const far = flameLayout(grid, front, mid, {x: head.x + 500, z: head.z + 500}, 2600);
    assert.deepEqual(near, flameLayout(grid, fireFront(grid, JSON.parse(JSON.stringify(fixture()))), mid, head, 2600), "deterministic");
    assert.ok(near.length > far.length, `${near.length} near vs ${far.length} far`);
    assert.ok(flameLayout(grid, front, mid, head, 50).length <= 50, "budget");
    // A flame drawn for two viewers is the same flame (only how many of a cell's are drawn depends on the eye).
    const key = (f: (typeof near)[number]) => `${f.cell}|${f.kind}|${f.x}|${f.z}`;
    const seenFar = new Map(far.map((f) => [key(f), f]));
    let shared = 0;
    for (const f of near) {
        const other = seenFar.get(key(f));
        if (!other) continue;
        shared++;
        assert.deepEqual(other, f);
    }
    assert.ok(shared > 0);
    // Each cell's glow card, then its tongues; the tongues jittered inside the cell.
    for (const f of near) {
        const centre = fireCellCentre(grid, f.cell);
        assert.ok(Math.abs(f.x - centre.x) <= grid.cell / 2 && Math.abs(f.z - centre.z) <= grid.cell / 2);
        assert.ok(f.at >= front.at[f.cell]);
    }
    // The flaming front first, then the low burning behind it.
    const firstBehind = near.findIndex((f) => f.kind === 2);
    assert.ok(firstBehind > 0 && near.slice(firstBehind).every((f) => f.kind === 2), "front, then behind");
    assert.ok(cellHash(10, 1) >= 0 && cellHash(10, 1) < 1 && cellHash(10, 1) === cellHash(10, 1));
});

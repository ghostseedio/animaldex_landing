/**
 * The environment layer's drought in the scene (lane ark-env-scene; ~/AnimalDex-work/ark-env/DESIGN.md §2.4, §2.6, §3.4):
 * the vegetation read's and the rows' decoding, the look's math, the weather over the view (D-ENV-1 (c)), the log's lines
 * in every language, the `ark_environment` gate, flag-off identity (decoder, grass shader, weather) and determinism.
 */

import assert from "node:assert/strict";
import {readFileSync, readdirSync} from "node:fs";
import test from "node:test";
import {BREAK_DAYS, DroughtRecord, decodeDroughtLevels, droughtHash, droughtLookAt, droughtLooks, droughtRowZone, droughtRows, droughtShows, droughtWeather, hasDroughtLevels, hasDroughtRows, RAIN_WINDOW_MS} from "@/ark-scene/drought";
import {envGate} from "@/ark-scene/env-flag";
import {flagOnce} from "@/ark-scene/intent-giveup";
import {ARK_DROUGHT_ENGLISH, ARK_DROUGHT_ZONE_ENGLISH, droughtItems, droughtText} from "@/ark-scene/live/drought-lines";
import {arkLiveTextOf} from "@/ark-scene/live/controller";
import {recordItems} from "@/ark-scene/live/crisis-lines";
import {decodeArkEvents} from "@/lib/ark-life";
import {setEnvKinds} from "@/ark-scene/env/lines";
import {ARK_LIVE_ENGLISH} from "@/lib/ark-live-words";
import {withGrazing} from "@/ark-scene/grass-grazed";
import {GROUND_ANCHOR, WATER_ANCHOR, droughtGroundShader, droughtWaterShader, dryMapBytes, hookEnvironment} from "@/ark-scene/drought-look";
import type {ArkLiveText} from "@/lib/ark-live-log";
import type {ArkZone} from "@/ark-scene/types";

const ZEBRA = "00000000-0000-4000-8000-0000000000d1";
const AT = "2026-12-18T08:00:00.000Z";
const vegetation = (zones: Record<string, Record<string, number>>) => ({day: 1100, zones});
const began = (over: Record<string, unknown> = {}) => ({id: 901, kind: "drought_began", at: AT, ark_day: 1100, species: "Plains Zebra", species_profile_id: ZEBRA, animal: null, ...over});
const snapshot = {animals: [
    {id: "a1", species_profile_id: ZEBRA, zone: "grassland", island: "wild"},
    {id: "a2", species_profile_id: ZEBRA, zone: "grassland", island: "wild"},
    {id: "a3", species_profile_id: ZEBRA, zone: "desert", island: "wild"},
    {id: "a4", species_profile_id: ZEBRA, zone: "wetland", island: "town"},
    {id: "a5", species_profile_id: ZEBRA, zone: "wetland", island: "town"},
    {id: "a6", species_profile_id: ZEBRA, zone: "wetland", island: "town"}
]} as never;

test("the vegetation read's drought: wild drought zones only, checked; a plain read has none", () => {
    const plain = vegetation({"wild|grassland": {level: 0.9}, "town|farm_garden": {level: 1}});
    assert.equal(hasDroughtLevels(plain), false);
    assert.equal(decodeDroughtLevels(plain).zones.size, 0);
    assert.equal(hasDroughtLevels(null), false);
    const dry = vegetation({"wild|grassland": {level: 0.4, drought: 0.52, droughtUntil: 1180}, "wild|desert": {level: 0.6, drought: 1.7}, "town|farm_garden": {level: 1, drought: 0.5}, "wild|polar": {level: 1, drought: 0.5}, "wild|woodland": {level: 0.9}});
    assert.equal(hasDroughtLevels(dry), true);
    const read = decodeDroughtLevels(dry);
    assert.equal(read.day, 1100);
    assert.deepEqual(Array.from(read.zones), [["desert", {severity: 1, until: null}], ["grassland", {severity: 0.52, until: 1180}]]);
    // (The amendment's droughtEnded: the day the rains came back, for the flush after.)
    assert.deepEqual(decodeDroughtLevels(vegetation({"wild|grassland": {level: 0.3, droughtEnded: 1180}})).zones.get("grassland"), {severity: 0, until: 1180});
});

test("drought rows: the zone from the read, the payload, else the kind's wild zone in the snapshot; none: dropped", () => {
    assert.equal(hasDroughtRows([began()]), true);
    assert.equal(hasDroughtRows({events: [{kind: "meal"}]}), false);
    assert.equal(droughtRowZone(began({drought: {zone: "wetland"}}), null), "wetland");
    assert.equal(droughtRowZone(began({payload: {zone: "desert"}}), null), "desert");
    // (The town's wetland zebras do not count: the drought is the wild island's.)
    assert.equal(droughtRowZone(began(), snapshot), "grassland");
    assert.equal(droughtRowZone(began({drought: {zone: "polar"}}), null), null, "no drought there");
    assert.equal(droughtRows([began({species_profile_id: "nobody"})], snapshot).length, 0);
    const rows = droughtRows({events: [began({id: 903, kind: "drought_ended", ark_day: 1180, at: "2026-12-20T08:00:00.000Z"}), began()]}, snapshot);
    assert.deepEqual(rows.map((row) => [row.id, row.kind, row.zone, row.until]), [["901", "drought_began", "grassland", null], ["903", "drought_ended", "grassland", 1180]]);
});

test("the shared decoder: drought kinds only while ark_environment is on; no generic line from them", () => {
    const rows = [began({drought: {zone: "grassland", class: "severe", from: 1090, until: 1270}}), {id: 2, kind: "meal", at: AT}];
    setEnvKinds(false);
    assert.deepEqual(decodeArkEvents(rows, null), decodeArkEvents(rows.slice(1), null), "off: exactly as before");
    setEnvKinds(true);
    try {
        const decoded = decodeArkEvents(rows, null);
        assert.deepEqual(decoded.map((event) => event.kind), ["meal", "drought_began"]);
        assert.deepEqual(decoded[1].species, {id: ZEBRA, name: "Plains Zebra"});
        assert.deepEqual(recordItems(decoded), recordItems(decoded.slice(0, 1)), "said by drought-lines.ts, never by the record's generic lines");
    } finally {
        setEnvKinds(false);
    }
});

test("the look: dryness by severity, the returning rains' spell and front, the flush after; nothing after the flush", () => {
    const at = (severity: number, until: number | null, day: number) => droughtLookAt({severity, until}, day);
    const moderate = at(0.38, 1300, 1200).dry;
    const severe = at(0.52, 1300, 1200).dry;
    const extreme = at(0.78, 1300, 1200).dry;
    assert.ok(moderate > 0.25 && moderate < 0.5, `moderate ${moderate}`);
    assert.ok(severe > 0.55 && severe < 0.8, `severe ${severe}`);
    assert.ok(extreme > 0.95, `extreme ${extreme}`);
    assert.equal(at(0.52, 1300, 1200).rain, 0, "no rains yet");
    assert.equal(at(0.52, 1300, 1200).flush, 0);
    const breakStart = 1300 - BREAK_DAYS;
    const spell = at(0.4, 1300, breakStart + 1);
    assert.ok(spell.rain > 0.95 && spell.front === 1 && spell.wet > 0.9, JSON.stringify(spell));
    assert.ok(at(0.4, 1300, breakStart + 0.3).front < 1, "the front still crossing");
    assert.equal(at(0.4, 1300, breakStart + 5).rain, 0, "the spell is over");
    const after = at(0, 1300, 1302);
    assert.equal(after.dry, 0);
    assert.ok(after.flush > 0.9, `flush ${after.flush}`);
    assert.equal(at(0, 1300, 1300 + 61).flush, 0, "the flush gone two months on");
    assert.equal(droughtShows(droughtLooks({day: 1400, zones: new Map([["grassland", {severity: 0, until: 1300}]])}, 1400)), false);
    // The record keeps a zone's day after the read lets it go (the engine drops it on the day the rains are back).
    const record = new DroughtRecord();
    record.setLevels(decodeDroughtLevels(vegetation({"wild|grassland": {level: 0.3, drought: 0.1, droughtUntil: 1300}})));
    record.setLevels(decodeDroughtLevels(vegetation({"wild|grassland": {level: 0.35}})));
    assert.deepEqual(record.state().zones.get("grassland"), {severity: 0, until: 1300});
    const fresh = new DroughtRecord();
    fresh.addRows(droughtRows([began({kind: "drought_ended", ark_day: 1300})], snapshot));
    assert.deepEqual(fresh.state().zones.get("grassland"), {severity: 0, until: 1300});
    assert.equal(new DroughtRecord().state().zones.size, 0);
});

test("the weather over a drought (D-ENV-1 c): rain days × (1 − severity), the same for every viewer; the rains' spell; dust", () => {
    const calendar = {rain: 0.8, wetness: 0.6, puddles: 0.4, storm: 0.1, cloud: 0.7, wind: 0.5, fog: 0.2, windDirection: 1};
    assert.equal(droughtWeather(calendar, {severity: 0, dry: 0, rain: 0, wet: 0}, 0), calendar, "no drought: the same object");
    let kept = 0;
    const windows = 4000;
    for (let w = 0; w < windows; w++) {
        const env = droughtWeather(calendar, {severity: 0.5, dry: 0.6, rain: 0, wet: 0}, w * RAIN_WINDOW_MS + 1000);
        if (env.rain > 0.4) kept++;
        assert.deepEqual(env, droughtWeather({...calendar}, {severity: 0.5, dry: 0.6, rain: 0, wet: 0}, w * RAIN_WINDOW_MS + 7000), "a window is one draw");
    }
    assert.ok(Math.abs(kept / windows - 0.5) < 0.03, `kept ${kept / windows}`);
    const dry = droughtWeather({...calendar, rain: 0, wetness: 0}, {severity: 0.7, dry: 0.95, rain: 0, wet: 0}, 0);
    assert.ok((dry.dust ?? 0) > 0.6, `dust ${dry.dust}`);
    assert.ok(dry.cloud < calendar.cloud);
    const spell = droughtWeather({...calendar, rain: 0, storm: 0, wetness: 0}, {severity: 0.1, dry: 0.1, rain: 1, wet: 0.9}, 0);
    assert.ok(spell.rain === 1 && spell.storm > 0.5 && spell.cloud > 0.9 && spell.wetness === 0.9, JSON.stringify(spell));
    assert.equal(spell.dust, 0, "no dust in the rain");
    assert.equal(droughtHash("drought-rain|1|wild"), droughtHash("drought-rain|1|wild"));
});

test("the log: a line per row, said once, in the reader's words with the zone's name", () => {
    const words = arkLiveTextOf({});
    const said = new Set<string>();
    const items = droughtItems([began(), began({id: 902, kind: "drought_ended", ark_day: 1300})], snapshot as never, -Infinity, (k) => said.has(k), words, null);
    assert.deepEqual(items.map((item) => item.line), ["Grassland: the rains have failed, a drought has begun", "Grassland: the rains are back, the drought is over"]);
    assert.deepEqual(items.map((item) => item.kind), ["gone", "revived"]);
    assert.deepEqual(items[0].focus, {animalId: null, speciesId: null, zone: "grassland"});
    for (const item of items) said.add(item.id);
    assert.equal(droughtItems([began()], snapshot as never, -Infinity, (k) => said.has(k), words, null).length, 0);
    assert.equal(droughtItems([began()], snapshot as never, Date.parse(AT) + 1, () => false, words, null).length, 0, "older than from");
    const fr = JSON.parse(readFileSync("src/data/locales/ark/fr.json", "utf8")).ark;
    const frWords = {live: {...ARK_LIVE_ENGLISH, ...fr.live}, replay: fr.replay} as unknown as ArkLiveText;
    assert.equal(droughtText("drought_began", "grassland", frWords, fr.zones), "Prairie : les pluies ne sont pas venues, une sécheresse a commencé");
});

test("every language has both lines with the zone, and the English zones match en.json", () => {
    const en = JSON.parse(readFileSync("src/data/locales/en.json", "utf8")).ark;
    assert.equal(en.live.droughtBegan, ARK_DROUGHT_ENGLISH.droughtBegan);
    assert.equal(en.live.droughtEnded, ARK_DROUGHT_ENGLISH.droughtEnded);
    for (const [zone, name] of Object.entries(ARK_DROUGHT_ZONE_ENGLISH)) assert.equal(en.zones[zone], name, zone);
    const files = ["src/data/locales/en.json", "src/data/locales/id.json", ...readdirSync("src/data/locales/ark").map((f) => `src/data/locales/ark/${f}`)];
    assert.equal(files.length, 45);
    for (const file of files) {
        const ark = JSON.parse(readFileSync(file, "utf8")).ark;
        for (const key of ["droughtBegan", "droughtEnded"]) assert.ok(typeof ark.live[key] === "string" && ark.live[key].includes("{zone}") && ark.live[key] !== "{zone}", `${file} ${key}`);
        assert.notEqual(ark.live.droughtBegan, ark.live.droughtEnded, file);
    }
});

test("the ark_environment gate: read only once a drought shows, once; off (or a failed read) plays nothing; on, every read after", async () => {
    let reads = 0;
    let on = false;
    const gate = envGate(flagOnce(async () => {
        reads++;
        return on;
    }));
    let played = 0;
    gate(false, () => played++);
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(reads, 0, "no drought: no request");
    gate(true, () => played++);
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(reads, 1);
    assert.equal(played, 0, "off: nothing");
    on = true;
    gate(true, () => played++);
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(reads, 1, "read once, kept");
    assert.equal(played, 0);
    const yes = envGate(flagOnce(async () => true));
    yes(true, () => played++);
    yes(false, () => played++);
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(played, 2, "on: the read that lets the drought go plays too");
    const failing = envGate(flagOnce(async () => {
        throw new Error("down");
    }));
    failing(true, () => played++);
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(played, 2, "a failed read is off");
});

test("flag off: the grass shader is exactly as before; on: the drought's block and uniforms", () => {
    // (The environment's grass is hooked by the lazy chunk, `drought-look.ts` hookEnvironment; `grass-grazed.ts` is main's.)
    const compile = (env: boolean) => {
        const material = {defines: {ARK_GRAZED: 1} as Record<string, unknown>, needsUpdate: false, onBeforeCompile: () => undefined, customProgramCacheKey: () => "grass"} as never as {defines: Record<string, unknown>; onBeforeCompile: (s: unknown, r: unknown) => void; customProgramCacheKey: () => string};
        withGrazing(material as never);
        if (env) hookEnvironment({ground: null, water: null, grass: () => material as never});
        const shader = {uniforms: {} as Record<string, unknown>, vertexShader: "#include <common>\nvoid main() {\n#include <project_vertex>\n}"};
        material.onBeforeCompile(shader, null);
        return {shader, key: material.customProgramCacheKey(), defines: material.defines};
    };
    const off = compile(false);
    assert.equal(off.key, "grass-grazed");
    assert.ok(!off.shader.vertexShader.includes("arkDrought"));
    assert.deepEqual(Object.keys(off.shader.uniforms), ["arkGrazed"]);
    const on = compile(true);
    assert.equal(on.key, "grass-grazed-env");
    assert.equal(on.defines.ARK_DROUGHT, 1, "the WebGPU port's switch too");
    assert.ok(on.shader.vertexShader.includes("uniform float arkDroughtDry[16];"));
    assert.ok(on.shader.vertexShader.indexOf("droughtDry") < on.shader.vertexShader.indexOf("grazedLevel"), "before the grazing's own thinning");
    assert.deepEqual(Object.keys(on.shader.uniforms).sort(), ["arkBloomMap", "arkBloomRect", "arkDroughtDry", "arkDroughtFlush", "arkFireCells", "arkFireClock", "arkFireLife", "arkFireMap", "arkFireRect", "arkGrazed"]);
});

test("the ground's and the water's hooks find their anchors in terrain.ts, and change nothing without them", () => {
    const terrain = readFileSync("src/ark-scene/terrain.ts", "utf8");
    assert.ok(terrain.includes(GROUND_ANCHOR), "the ground's anchor");
    assert.ok(terrain.includes(WATER_ANCHOR), "the water's anchor");
    assert.ok(terrain.includes("uniform float envWetness;") && terrain.includes("uniform float freshMode;"));
    const fragment = "uniform float envWetness;\nuniform float envPuddles;\nvoid main() {\n    float a = envWetness;\n" + GROUND_ANCHOR + "\n    ground *= envWetness + envPuddles;\n}";
    const hooked = droughtGroundShader(fragment);
    assert.ok(hooked.includes("uniform sampler2D arkDryMap;"));
    assert.ok(hooked.includes("float a = envWetness;"), "before the anchor: the calendar's");
    assert.ok(hooked.includes("ground *= arkDroughtWetness + arkDroughtPuddles;"), "after it: the drought's");
    assert.ok(hooked.includes("float arkDroughtWetness = max(envWetness"));
    assert.equal(droughtGroundShader("void main() {}"), "void main() {}");
    const water = droughtWaterShader("uniform float freshMode;\nvoid main() {\n    " + WATER_ANCHOR + "\n}");
    assert.ok(water.includes("if (fresh < 0.5 + 0.32 * arkDryHere) discard;"));
    assert.equal(droughtWaterShader("void main() {}"), "void main() {}");
});

test("determinism: the dry map's bytes are a function of the looks (the same on every page)", () => {
    const size = 8;
    const zone = (f: (i: number) => number) => Float32Array.from({length: size * size}, (_, i) => f(i));
    const weights = {size, minX: -40, minZ: -40, span: 80, zones: new Map<ArkZone, Float32Array>([["grassland", zone((i) => (i % size < 4 ? 1 : 0))], ["desert", zone((i) => (i % size >= 4 ? 0.5 : 0))]]), fresh: new Float32Array(size * size), freshLevel: new Float32Array(size * size)};
    const drought = {day: 1291, zones: new Map<ArkZone, {severity: number; until: number | null}>([["grassland", {severity: 0.3, until: 1300}], ["desert", {severity: 0.7, until: 1400}]])};
    const looks = droughtLooks(drought, 1290.2);
    const fronts = new Map([["grassland" as ArkZone, {cos: 1, sin: 0, from: -40, to: 0}]]);
    const a = dryMapBytes(weights, looks, fronts);
    const b = dryMapBytes(weights, droughtLooks(drought, 1290.2), new Map(fronts));
    assert.deepEqual(a, b);
    // Grassland texels: in its rains' first day (the front crossing west to east): wet behind the front, not ahead.
    const texel = (col: number, row: number) => Array.from(a.slice((row * size + col) * 4, (row * size + col) * 4 + 4));
    assert.ok(texel(0, 0)[2] > texel(3, 0)[2], `${texel(0, 0)} vs ${texel(3, 0)}`);
    // Desert texels: half a zone's weight of an extreme drought's dryness; no flush, no wet.
    const desert = texel(6, 3);
    assert.ok(desert[0] > 120 && desert[0] < 135 && desert[1] === 0 && desert[2] === 0, `${desert}`);
});

#!/usr/bin/env -S npx tsx
/**
 * WORLD-LAYOUT stage 5, before the switch: every live wild animal's v3 home, checked against the v3 scene. Read-only: a
 * local voyage snapshot in (species, zone, slot, slot_rank, island only are read), counts and species slugs out (no ids,
 * no names, no users).
 *
 *   ARK_WORLD=v3 npx tsx scripts/ark-v3-live-dryrun.mts --snapshot <snapshot.json> [--out <report.json>]
 *
 * Per animal on the wild island (the town's come from its plan, not this atlas): a home from atlas-v3.json; in a band
 * its sheet lives in; not in water unless it swims (aquatic, amphibious or a water band); not on a cliff face nor inside
 * a solid (rock, trunk, landform) unless it climbs, clings, perches or flies; and a flyer's, percher's or climber's home
 * has attach points (its perches) within its home range.
 */
import {readFileSync, writeFileSync} from "node:fs";

const args = new Map<string, string>();
for (let i = 2; i < process.argv.length; i += 2) args.set(process.argv[i].replace(/^--/, ""), process.argv[i + 1]);
// (--world v2: the same checks on today's island and atlas.json, the baseline.)
const WORLD = args.get("world") ?? "v3";
(globalThis as {__ARK_WORLD__?: string}).__ARK_WORLD__ = WORLD;
const {arkWorld} = await import("../src/ark-scene/world.ts");
if (arkWorld() !== WORLD) throw new Error(`world ${arkWorld()}, not ${WORLD}`);
const P = await import("../src/ark-scene/positions/positions.ts");
const {sampleWildGround} = await import("../src/ark-scene/islands/wild/ground.ts");
const {worldSampler} = await import("../src/ark-scene/world-sampler.ts");
const {ATTACH_TAGS} = await import("../src/ark-scene/world-sampler.ts");
const {colliderDistance} = await import("../src/ark-scene/collide/colliders.ts");

const atlas = P.decodeAtlas(JSON.parse(readFileSync(new URL(WORLD === "v3" ? "../src/ark-scene/positions/atlas-v3.json" : "../src/ark-scene/positions/atlas.json", import.meta.url), "utf8")));
type Row = {species_profile_id: string; model_slug: string | null; zone: string; slot: number; slot_rank: number | null; island: string};
const snapshot = JSON.parse(readFileSync(args.get("snapshot")!, "utf8")) as {as_of: string; animals: Row[]};
const animals = snapshot.animals.filter((a) => a.island === "wild");
const sampler = worldSampler();
const colliders = sampler.colliders!;

const WATER_MOVES = new Set(["swim"]);
const UP_MOVES = new Set(["climb", "cling", "perch", "fly"]);
const fails = new Map<string, Map<string, number>>();
const fail = (kind: string, slug: string) => {
    const m = fails.get(kind) ?? new Map<string, number>();
    m.set(slug, (m.get(slug) ?? 0) + 1);
    fails.set(kind, m);
};
const counts = {wild: animals.length, noModel: 0, homed: 0, inBand: 0, onLand: 0, inWater: 0, perchers: 0, perched: 0};
for (const a of animals) {
    if (!a.model_slug) {
        counts.noModel++;
        continue;
    }
    const slug = a.model_slug;
    const home = P.homeOf(atlas, {island: "wild", zone: a.zone, slug, speciesId: a.species_profile_id, slot: a.slot, rank: a.slot_rank ?? 0});
    if (!home) {
        fail("no home", slug);
        continue;
    }
    counts.homed++;
    const {x, z, sheet} = home;
    const band = P.habitatAt(atlas, "wild", x, z);
    if (P.livesIn(sheet, band)) counts.inBand++;
    else fail(`out of its bands (${band})`, slug);
    const medium = P.mediumAt(atlas, "wild", x, z);
    const swims = sheet.aquatic || sheet.amphibious || WATER_MOVES.has(sheet.move) || Boolean(sheet.water);
    if (medium === 0) counts.onLand++;
    else {
        counts.inWater++;
        if (!swims && !sheet.flies) fail("in water, a land kind", slug);
    }
    const up = UP_MOVES.has(sheet.move) || sheet.flies;
    if (medium === 0 && !up) {
        const s = sampleWildGround(x, z);
        if (s.cliff > 0.45) fail("on a cliff face", slug);
        if (colliders.near(x, z, 0.5).some((c) => colliderDistance(c, x, z) < 0)) fail("inside a solid", slug);
    }
    if (up && !swims) {
        counts.perchers++;
        const r = Math.max(sheet.hr, 4);
        if (ATTACH_TAGS.some((tag) => sampler.attachPoints(tag, {x, z, r}).length > 0)) counts.perched++;
        else fail("no perch within its range", slug);
    }
}
const report = {
    world: WORLD,
    snapshotAsOf: snapshot.as_of,
    counts,
    failures: Object.fromEntries(Array.from(fails.entries()).map(([kind, m]) => [kind, {animals: Array.from(m.values()).reduce((s, n) => s + n, 0), species: Object.fromEntries(Array.from(m.entries()).sort((p, q) => q[1] - p[1]))}]))
};
console.log(JSON.stringify(report, null, 2));
if (args.get("out")) writeFileSync(args.get("out")!, `${JSON.stringify(report, null, 2)}\n`);

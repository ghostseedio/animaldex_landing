#!/usr/bin/env -S npx tsx
/**
 * ADDITIVE atlas bake (AnimalDex DECISIONS 635; coordinator 70, 2026-12-05): species whose models were published after the
 * last full bake have no sheet, so they have no home, no mate in reach and no place on the hunts' grid. This adds them to
 * an existing atlas WITHOUT changing a byte of what is there:
 *
 *   ARK_WORLD=v3 npx tsx scripts/ark-positions-atlas.mts --catalogue <new-only.json> --slots <zone-slots.json> --out <part.json> [--shard k/n]
 *   npx tsx scripts/ark-positions-atlas-add.mts --base src/ark-scene/positions/atlas-v3.json --parts <part.json,...> --out <atlas.json> [--digests <d.json>]
 *
 * Each new species' lists, recipe, sheet and overrides are APPENDED after the base's (a row already there with the same
 * content is reused); no base index moves, so every base species resolves to the same sheet, recipe, lists and overrides.
 * The mask, the habitat grid and the header are the base's. A slug already in the base is refused (a full re-bake is the
 * way to change one), unless the run is a zone correction:
 *
 *   npx tsx scripts/ark-positions-atlas-add.mts --second-zone yes --base <atlas.json> --parts <part.json,...> --out <atlas.json>
 *
 * --second-zone: the parts are species the base already has, baked for the zone they SHOULD live in (docs/ark/zone-corrections.md).
 * The new zone goes beside the old one in the species' row, so an animal already aboard keeps the home it has and a newcomer
 * finds one in the new zone; the sheet is the new zone's, with the old zone's habitat bands
 * and its home range where that was wider. A species' own part of the row
 * it had is checked unchanged, and every other species byte for byte.
 *
 * --digests writes, for every species, the sha-256 of its resolved entry (sheet row, zone, recipe with
 * its lists' contents, overrides with theirs), before and after: the proof that the base's species are unchanged.
 */
import {createHash} from "node:crypto";
import {readFileSync, writeFileSync} from "node:fs";

type Part = {sheet: unknown[]; zone: number; recipe: unknown[]; lists: string[]; overrides: [number[], number] | null};
type Island = {mask: unknown; lists: string[]; recipes: unknown[][]; species: Record<string, number[]>; sheets: unknown[][]; overrides: Array<[number[], number]>; habitat?: unknown};

const args = new Map<string, string>();
for (let i = 2; i < process.argv.length; i += 2) args.set(process.argv[i].replace(/^--/, ""), process.argv[i + 1]);
const baseText = readFileSync(args.get("base")!, "utf8");
const base = JSON.parse(baseText) as {islands: {wild: Island}} & Record<string, unknown>;
const wild = base.islands.wild;

/** A species' entry with every index resolved to content (the digest's input). */
function resolved(w: Island, slug: string): unknown {
    const [sheet, zone, recipe, ovr] = w.species[slug];
    const r = JSON.parse(JSON.stringify(w.recipes[recipe])) as unknown[];
    if (r[0] === "P") r[2] = (r[2] as number[][]).map((e) => e.map((v, k) => (k >= 4 ? w.lists[v] : v)));
    else if (r[0] !== "F") r[1] = w.lists[r[1] as number];
    const o = ovr >= 0 ? [w.overrides[ovr][0], w.lists[w.overrides[ovr][1]]] : null;
    return [w.sheets[sheet], zone, r, o];
}
const digest = (v: unknown) => createHash("sha256").update(JSON.stringify(v)).digest("hex");
const before: Record<string, string> = {};
const homesBefore: Record<string, string> = {};
for (const slug of Object.keys(wild.species)) {
    const r = resolved(wild, slug) as unknown[];
    before[slug] = digest(r);
    homesBefore[slug] = digest(r.slice(1));
}

const listIndex = new Map<string, number>(wild.lists.map((b, i) => [b, i]));
const recipeIndex = new Map<string, number>(wild.recipes.map((r, i) => [JSON.stringify(r), i]));
const sheetIndex = new Map<string, number>(wild.sheets.map((s, i) => [JSON.stringify(s), i]));
const counts = {lists: wild.lists.length, recipes: wild.recipes.length, sheets: wild.sheets.length, overrides: wild.overrides.length};
const add = <T>(arr: T[], index: Map<string, number>, key: string, value: T) => {
    let id = index.get(key);
    if (id === undefined) {
        id = arr.length;
        arr.push(value);
        index.set(key, id);
    }
    return id;
};

/**
 * A two-zone species' one sheet: the new zone's, with the bands the old zone's homes stand in (world v3's tenth entry), so
 * neither is out of its habitat, and the wider of the two home ranges: a hunter living in the old zone never hunts less far.
 */
function withBandsOf(sheet: unknown[], old: unknown[]): unknown[] {
    const bands = [sheet[9], old[9]].filter(Array.isArray) as string[][];
    const both = bands.length === 2 ? [...new Set([...bands[1], ...bands[0]])] : null;
    const wide = [...sheet.slice(0, 2), Math.max(sheet[2] as number, old[2] as number), ...sheet.slice(3)];
    return both ? [...wide.slice(0, 9), both] : wide;
}

const secondZone = args.get("second-zone") === "yes";
const parts: Record<string, Part> = {};
for (const path of args.get("parts")!.split(",")) Object.assign(parts, JSON.parse(readFileSync(path, "utf8")));
const added: string[] = [];
for (const slug of Object.keys(parts).sort()) {
    const row = wild.species[slug];
    const part = parts[slug];
    if (row && !secondZone) throw new Error(`${slug} is already in the base atlas: a full re-bake changes a species, not this`);
    if (!row && secondZone) throw new Error(`${slug} is not in the base atlas: add it without --second-zone`);
    if (row?.some((v, i) => i % 3 === 1 && v === part.zone)) throw new Error(`${slug} already has zone ${part.zone}`);
    const remap = (i: number) => add(wild.lists, listIndex, part.lists[i], part.lists[i]);
    const r = part.recipe.slice();
    if (r[0] === "P") r[2] = (r[2] as number[][]).map((e) => e.map((v, k) => (k >= 4 ? remap(v) : v)));
    else if (r[0] !== "F") r[1] = remap(r[1] as number);
    let ovr = -1;
    if (part.overrides) {
        ovr = wild.overrides.length;
        wild.overrides.push([part.overrides[0], remap(part.overrides[1])]);
    }
    const sheet = row ? withBandsOf(part.sheet, wild.sheets[row[0]]) : part.sheet;
    wild.species[slug] = [add(wild.sheets, sheetIndex, JSON.stringify(sheet), sheet), ...(row?.slice(1) ?? []), part.zone, add(wild.recipes, recipeIndex, JSON.stringify(r), r), ovr];
    added.push(slug);
}
// The species map in A-Z order, as the full bake writes it.
wild.species = Object.fromEntries(Object.keys(wild.species).sort().map((k) => [k, wild.species[k]]));

const after: Record<string, string> = {};
for (const slug of Object.keys(wild.species)) after[slug] = digest(resolved(wild, slug));
// (A corrected species' sheet is its new zone's; its old zone, recipe and overrides must be what they were.)
const changed = Object.keys(before).filter((s) => (secondZone && parts[s] ? homesBefore[s] !== digest((resolved(wild, s) as unknown[]).slice(1)) : before[s] !== after[s]));
if (changed.length) throw new Error(`base species changed: ${changed.slice(0, 10).join(", ")}`);
for (const [k, n] of Object.entries(counts)) {
    const arr = (wild as unknown as Record<string, unknown[]>)[k];
    for (let i = 0; i < n; i++) if (arr[i] === undefined) throw new Error(`${k}[${i}] lost`);
}
const text = JSON.stringify(base) + "\n";
writeFileSync(args.get("out")!, text);
if (args.get("digests")) writeFileSync(args.get("digests")!, JSON.stringify({before, after, added}, null, 0));
console.log(JSON.stringify({added: added.length, baseSpecies: Object.keys(before).length, baseUnchanged: Object.keys(before).length - changed.length, lists: [counts.lists, wild.lists.length], recipes: [counts.recipes, wild.recipes.length], sheets: [counts.sheets, wild.sheets.length], overrides: [counts.overrides, wild.overrides.length], bytes: text.length}));

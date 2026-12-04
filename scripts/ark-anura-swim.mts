#!/usr/bin/env -S npx tsx
/**
 * Frogs and toads swim (lane SURFACES, coordinator 70, 2026-12-04: "give their behaviour profiles swim from that family
 * prior, except kinds whose own text says they avoid water"): the rule `scripts/ark-behaviour-profiles.mts` now has
 * (order Anura, `anuranNoWater` in `ark-profile-text.mts`), applied to the profiles it last wrote, for when a fresh
 * live export is not to hand. It changes only what the generator's own rule would: for each frog or toad that does not
 * swim and whose text does not say it has no tadpole stage, `swim` among its moves (first: the generator adds it before
 * climb, burrow and hop), its swim weight (0.3, after rest, wander, forage, graze, fly and perch), `water_surface`
 * among its places (outside the sea, before reef, shade and shore) and its water kind `amphibian`, with the rule that
 * decided it. Deterministic, no AI calls; idempotent (a frog that swims is left alone).
 *
 * Input (read-only, local): a catalogue export with rows of species carrying `name`, `order_name` and the field
 * guide's text (the reproduction lane's `export.json`: `{rows: [{r: {species: [...]}}]}`), or a plain list of them.
 *
 *   npx tsx scripts/ark-anura-swim.mts <export.json>
 *
 * Output: `data/ark/behaviour-profiles.json` and `src/ark-scene/behaviours.json`, those frogs' lines only.
 */

import fs from "node:fs";
import path from "node:path";
import {anuranNoWater, type TextRow} from "./ark-profile-text.mts";
import {ARK_BEHAVIOURS, ARK_INTERACTIONS} from "../src/ark-scene/behaviour-profile";

type Row = Partial<TextRow> & {name?: string; order_name?: string | null; female_offspring_notes?: string | null};
type Profile = {
    slug: string;
    zone: string | null;
    excluded: string | null;
    move: string;
    moves: string[];
    activity: string;
    rhythm: string[];
    roost: string;
    social: string;
    diet: string;
    behaviours: Record<string, number>;
    interactions: string[];
    altitude: string | null;
    surface: string | null;
    breathes: boolean;
    seabed: boolean;
    water: string | null;
    flight: number | null;
    size: number | null;
    speed: number | null;
    dominance: number | null;
    gait: number | null;
    walkPace: number | null;
    runPace: number | null;
    src: Record<string, unknown>;
    defaults: string[];
};

const exportPath = process.argv[2];
if (!exportPath) {
    console.error("usage: ark-anura-swim.mts <export.json>");
    process.exit(1);
}
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const raw = JSON.parse(fs.readFileSync(exportPath, "utf8")) as unknown;
const rows: Row[] = Array.isArray(raw) ? (raw as Row[]) : ((raw as {rows: Array<{r: {species: Row[]}}>}).rows ?? []).flatMap((row) => row.r?.species ?? []);
const slugOf = (name: string) => name.toLowerCase().replace(/['’]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
const bySlug = new Map(rows.filter((r) => r.name).map((r) => [slugOf(r.name!), r]));

const SEA_ZONES = new Set(["coral_reef", "open_ocean"]);
const BEFORE_SWIM = ["rest", "wander", "forage", "graze", "fly", "perch"];
const AFTER_WATER_SURFACE = new Set(["reef", "shade", "shore"]);

function withSwim(p: Profile, row: Row): Profile | null {
    if (p.move === "swim" || p.move === "sessile" || p.moves.includes("swim") || row.order_name !== "Anura") return null;
    const dry = anuranNoWater(row as TextRow);
    if (dry) {
        console.log(`  ${p.slug}: stays on land (${dry.field}: "${dry.phrase}")`);
        return null;
    }
    const entries = Object.entries(p.behaviours);
    let at = 0;
    entries.forEach(([k], i) => {
        if (BEFORE_SWIM.includes(k)) at = i + 1;
    });
    entries.splice(at, 0, ["swim", 0.3]);
    const places = [...p.interactions];
    if (!SEA_ZONES.has(p.zone ?? "")) {
        const first = places.findIndex((i) => AFTER_WATER_SURFACE.has(i));
        places.splice(first < 0 ? places.length : first, 0, "water_surface");
    }
    const src: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(p.src)) {
        src[k] = v;
        if (k === "move") src.swim = {rule: "order Anura: frogs and toads swim (Nauwelaerts, Stevens & Aerts 2007, J. Exp. Biol. 210:3009)"};
    }
    if (!src.swim) src.swim = {rule: "order Anura: frogs and toads swim (Nauwelaerts, Stevens & Aerts 2007, J. Exp. Biol. 210:3009)"};
    src.water = {rule: "Amphibia"};
    return {...p, moves: ["swim", ...p.moves], behaviours: Object.fromEntries(entries), interactions: places, water: "amphibian", src};
}

/**
 * The same change on its compact row (`behaviours.json`, the generator's encoding: move|moves|...|behaviours|places|...
 * [|water kind|fine weights]), field by field: other lanes have since set some of its other fields (its walk pace), and
 * they are kept as they are.
 */
function compactWithSwim(was: string, zone: string | null): string {
    const f = was.split("|");
    f[1] = ["swim", ...(f[1] ? f[1].split(",") : [])].join(",");
    const pairs = f[7].match(/../g) ?? [];
    let at = 0;
    pairs.forEach((pair, i) => {
        if (BEFORE_SWIM.includes(ARK_BEHAVIOURS[parseInt(pair[0], 36)])) at = i + 1;
    });
    pairs.splice(at, 0, `${ARK_BEHAVIOURS.indexOf("swim").toString(36)}${Math.round(0.3 * 9)}`);
    f[7] = pairs.join("");
    if (!SEA_ZONES.has(zone ?? "")) {
        const places = f[8].split("");
        const first = places.findIndex((c) => AFTER_WATER_SURFACE.has(ARK_INTERACTIONS[parseInt(c, 36)]));
        places.splice(first < 0 ? places.length : first, 0, ARK_INTERACTIONS.indexOf("water_surface").toString(36));
        f[8] = places.join("");
    }
    if (f.length > 16) f[16] = "amphibian";
    else f.push("amphibian", "");
    return f.join("|");
}

const fullPath = path.join(root, "data/ark/behaviour-profiles.json");
const compactPath = path.join(root, "src/ark-scene/behaviours.json");
let full = fs.readFileSync(fullPath, "utf8");
let compact = fs.readFileSync(compactPath, "utf8");
const profiles = (JSON.parse(full) as {profiles: Profile[]}).profiles;
const changed: string[] = [];
for (const p of profiles) {
    const row = bySlug.get(p.slug);
    if (!row) continue;
    const next = withSwim(p, row);
    if (!next) continue;
    const line = JSON.stringify(p);
    if (!full.includes(line)) throw new Error(`${p.slug}: its line is not where the generator writes it`);
    full = full.replace(line, JSON.stringify(next));
    if (!p.excluded) {
        const key = `${JSON.stringify(p.slug)}:`;
        const at = compact.indexOf(`\n${key}`);
        if (at < 0) throw new Error(`${p.slug}: no compact row`);
        const from = at + 1 + key.length;
        const was = JSON.parse(compact.slice(from, compact.indexOf('"', from + 1) + 1)) as string;
        if (was.split("|")[1].split(",").includes("swim")) throw new Error(`${p.slug}: its compact row swims already`);
        compact = compact.slice(0, from) + JSON.stringify(compactWithSwim(was, p.zone)) + compact.slice(from + JSON.stringify(was).length);
    }
    changed.push(p.slug);
}
fs.writeFileSync(fullPath, full);
fs.writeFileSync(compactPath, compact);
console.log(`${changed.length} frogs and toads now swim:`, changed.join(", "));

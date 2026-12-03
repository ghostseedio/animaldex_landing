#!/usr/bin/env -S npx tsx
/**
 * PC-FEEL (coordinator 70, 2026-12-04, "hop and fly data from the behaviour text, with quotes"): the moves the stored
 * text adds, applied to the generated tables on their own.
 *
 * `ark-behaviour-profiles.mts` reads them as it builds every profile (`ark-profile-text.mts` hopOf, insectFlyOf). This
 * adds just those two moves to the committed tables, so nothing else in them moves: each kind's `moves` in
 * `src/ark-scene/behaviours.json`, and its `moves` and `src` (`move.hop`, `move.fly`: the stored field and the verbatim
 * phrase) in `data/ark/behaviour-profiles.json`. A full regeneration needs the map lane's B1 inventory as well; it would
 * make the same two moves.
 *
 * The rules:
 * - hop: a legged land plan (`HOP_PLANS`) whose text says it hops, jumps, leaps or bounds;
 * - fly: the walking insects' plan (`insect`: beetles, bugs, crickets, cockroaches, ants), class Insecta, whose text says
 *   it flies and never that it cannot.
 * Where its own text says nothing of it, its family's prior (`ark-profile-text.mts` HOP_PRIORS, FLY_PRIORS: one cited
 * source each, its exact words; src `{rule: "family prior, ..."}`, never quoted as the species' own). A larva's model
 * gets neither.
 *
 *   npx tsx scripts/ark-move-text.mts <export.json> [--write]
 *
 * export.json: the generator's read-only catalogue export (its header has the query: `supabase db query --linked -o json`).
 * Without --write it prints what it would add.
 */
import fs from "node:fs";
import path from "node:path";
import {HOP_PLANS, hopOf, insectFlyOf, LARVA_SLUG, type TextRow} from "./ark-profile-text.mts";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const [exportPath] = process.argv.slice(2);
if (!exportPath) throw new Error("usage: ark-move-text.mts <export.json> [--write]");
const write = process.argv.includes("--write");
const exported = JSON.parse(fs.readFileSync(exportPath, "utf8"));
const rows: Array<TextRow & {slug: string | null}> = Array.isArray(exported) ? exported : exported.rows ?? exported[0]?.rows;
const bySlug = new Map(rows.filter((r) => r.slug).map((r) => [r.slug!, r]));

type Profile = {slug: string; plan: string; move: string; moves: string[]; src: Record<string, unknown>};
const profilesPath = path.join(root, "data/ark/behaviour-profiles.json");
const behavioursPath = path.join(root, "src/ark-scene/behaviours.json");
// (Both files hold one profile or row a line: each line is edited in place, so the rest stays byte for byte.)
const profileLines = fs.readFileSync(profilesPath, "utf8").split("\n");
const behaviourLines = fs.readFileSync(behavioursPath, "utf8").split("\n");

const added: Record<string, {hop?: string; fly?: string}> = {};
const counts = {hop: 0, fly: 0, kinds: 0, noRow: 0};
for (let i = 0; i < profileLines.length; i++) {
    const line = profileLines[i];
    if (!line.startsWith("{\"slug\":")) continue;
    const comma = line.endsWith(",");
    const p = JSON.parse(comma ? line.slice(0, -1) : line) as Profile;
    const row = bySlug.get(p.slug);
    if (!row) {
        counts.noRow++;
        continue;
    }
    if (LARVA_SLUG.test(p.slug)) continue;
    // (A profile the scene's table leaves out, an excluded kind, is left as it is.)
    const at = behaviourLines.findIndex((l) => l.startsWith(`${JSON.stringify(p.slug)}:`));
    if (at < 0) continue;
    const add: {hop?: string; fly?: string} = {};
    if (HOP_PLANS.has(p.plan) && !["fly", "swim", "sessile", "slither", "crawl"].includes(p.move) && !p.moves.includes("hop")) {
        const hop = hopOf(row);
        if (hop) {
            p.moves = [...p.moves, "hop"];
            p.src["move.hop"] = "rule" in hop ? {rule: hop.rule} : {field: hop.field, phrase: hop.phrase};
            add.hop = "rule" in hop ? hop.rule : `${hop.field}: "${hop.phrase}"`;
        }
    }
    if (p.plan === "insect" && /Insecta/.test(row.class_name ?? "") && p.move !== "fly" && !p.moves.includes("fly")) {
        const fly = insectFlyOf(row);
        if (fly) {
            p.moves = [...p.moves, "fly"];
            p.src["move.fly"] = "rule" in fly ? {rule: fly.rule} : {field: fly.field, phrase: fly.phrase};
            add.fly = "rule" in fly ? fly.rule : `${fly.field}: "${fly.phrase}"`;
        }
    }
    if (!add.hop && !add.fly) continue;
    added[p.slug] = add;
    counts.kinds++;
    if (add.hop) counts.hop++;
    if (add.fly) counts.fly++;
    profileLines[i] = JSON.stringify(p) + (comma ? "," : "");
    const tail = behaviourLines[at].endsWith(",") ? "," : "";
    const [key, value] = [JSON.stringify(p.slug), JSON.parse(behaviourLines[at].slice(p.slug.length + 3, behaviourLines[at].length - tail.length)) as string];
    const fields = value.split("|");
    const moves = fields[1] ? fields[1].split(",") : [];
    for (const m of ["hop", "fly"] as const) if (add[m] && !moves.includes(m)) moves.push(m);
    fields[1] = moves.join(",");
    behaviourLines[at] = `${key}:${JSON.stringify(fields.join("|"))}${tail}`;
}
console.log(JSON.stringify({counts, added}, null, 1));
if (write) {
    fs.writeFileSync(profilesPath, profileLines.join("\n"));
    fs.writeFileSync(behavioursPath, behaviourLines.join("\n"));
    console.error(`wrote ${counts.kinds} kinds (${counts.hop} hop, ${counts.fly} fly)`);
}

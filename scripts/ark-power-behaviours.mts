/**
 * POWERS IN THE ARK (coordinator 70, 12-05): each kind's AnimalDex Power matched to a behaviour the Ark already plays,
 * honestly, or none.
 *
 *   prep  --out <dir> [--batches 4] [--answered <dir>]: one batch file per reader (kinds already answered in `--answered`
 *         left out). Each kind: its Power (the card's name and lesson, `ark-species-cards.json`, by the Ark's own slug; its
 *         expression from `published-species-powers.json` or the Power table's quote) and its options, every one the Ark's own: its recipes (with
 *         the stored phrase each was built from, `data/ark/behaviour-recipes.json`), its hunt act (`data/ark/hunt-acts.json`),
 *         its courtship display (`court.json`), its defence move (`data/ark/defence-moves.json`) and its escape.
 *   build --in <dir>: the readers' answers (`answers-*.json`, [{slug, on: [option keys], how, why}] with on [] for no honest
 *         match) checked against the options offered, written as the full table with a human-readable source per kind
 *         (`data/ark/power-behaviours.json`) and the scene's compact one (`src/ark-scene/power-behaviours.json`).
 *
 * The readers were Sonnet subagents on session tokens (no API spend). Nothing here calls a network.
 */

import {mkdirSync, readdirSync, readFileSync, writeFileSync} from "node:fs";
import path from "node:path";
import {TEMPLATES} from "@/ark-scene/recipe-templates";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const read = (file: string) => JSON.parse(readFileSync(path.join(ROOT, file), "utf8"));
const arg = (name: string, fallback?: string) => {
    const i = process.argv.indexOf(`--${name}`);
    return i > 0 ? process.argv[i + 1] : fallback;
};

type Option = {key: string; what: string; from: string};
type Kind = {slug: string; name: string; power: {name: string; expression: string | null; lesson: string | null}; options: Option[]};

const CONTEST = new Set(["antler_clash", "horn_clash", "jaw_spar", "box_spar", "wrestle", "lizard_contest", "strut_display"]);

function kinds(): Kind[] {
    // (The Power by the Ark's own slug: the card's snapshot, `ark-species-cards.json`, the catalog row the card shows;
    // its expression from the published powers where the kind is published, else the one the Power table quotes.)
    const published = read("src/data/published-species-powers.json").powers as Record<string, {name: string; expression?: string; lesson?: string}>;
    const cards = read("src/data/ark-species-cards.json").bySlug as Record<string, [number | null, string | null, string | null]>;
    const quoted = new Map<string, string>();
    for (const row of read("data/ark/power-mechanisms.json").species as Array<{slug: string; power?: string; reason?: string}>) {
        const m = /” — (.+)$/.exec(row.reason ?? "");
        if (m && !quoted.has(row.slug)) quoted.set(row.slug, m[1].trim());
    }
    const powers: Record<string, {name: string; expression?: string; lesson?: string}> = {};
    for (const [slug, [, name, lesson]] of Object.entries(cards)) {
        if (!name) continue;
        const own = published[slug]?.name === name ? published[slug] : null;
        powers[slug] = {name, expression: own?.expression ?? quoted.get(slug), lesson: lesson ?? own?.lesson};
    }
    const recipes = read("data/ark/behaviour-recipes.json").species as Array<{slug: string; name: string; recipes?: Array<{id: string; weight: number; src?: {field?: string; phrase?: string; default?: string}}>}>;
    const hunts = new Map((read("data/ark/hunt-acts.json").acts as Array<{slug: string; act: string; because?: string; quote?: string | null}>).map((row) => [row.slug, row]));
    const court = read("src/ark-scene/court.json") as Record<string, string>;
    const defences = new Map((read("data/ark/defence-moves.json").species as Array<{slug: string; move: string; behaviour: string; quote?: string}>).map((row) => [row.slug, row]));
    const signature = (read("src/ark-scene/signature-lines.json").species ?? {}) as Record<string, Record<string, string>>;
    const out: Kind[] = [];
    for (const row of recipes) {
        const power = powers[row.slug];
        if (!power?.name) continue;
        const options: Option[] = [];
        for (const recipe of row.recipes ?? []) {
            const base = recipe.id.split("~")[0];
            const template = TEMPLATES[base] ?? TEMPLATES[recipe.id];
            if (!template || options.some((o) => o.key === `recipe:${base}`)) continue;
            const said = signature[row.slug]?.[base];
            const phrase = recipe.src?.phrase ? `its text: “${recipe.src.phrase}”` : recipe.src?.default ? `a default (${recipe.src.default})` : "its data";
            options.push({key: `recipe:${base}`, what: `${template.label}${CONTEST.has(base) ? " (its rivals' contest)" : ""}${said ? `; the log says “${said}”` : ""}`, from: `recipe ${base}, from ${phrase}`});
        }
        const hunt = hunts.get(row.slug);
        if (hunt) options.push({key: "hunt", what: `hunts by its own act “${hunt.act}”${hunt.because ? ` (${hunt.because})` : ""}`, from: `hunt act ${hunt.act}${hunt.quote ? `, its text: “${hunt.quote}”` : ""}`});
        if (court[row.slug]) options.push({key: "court", what: `courts with its display (${TEMPLATES[court[row.slug]]?.label ?? court[row.slug]})`, from: `courtship display ${court[row.slug]}`});
        const defence = defences.get(row.slug);
        if (defence) options.push({key: `defence:${defence.move}`, what: `when a predator is near it ${defence.behaviour}`, from: `defence move ${defence.move}${defence.quote ? `, its text: “${defence.quote}”` : ""}`});
        options.push({key: "escape", what: "gets away from a hunter that went for it (a chase it survives)", from: "an escape (any prey the Ark's hunters chase)"});
        out.push({slug: row.slug, name: row.name, power: {name: power.name, expression: power.expression ?? null, lesson: power.lesson ?? null}, options});
    }
    return out;
}

function prep() {
    const dir = arg("out")!;
    const n = Number(arg("batches", "4"));
    mkdirSync(dir, {recursive: true});
    // (`--answered <dir>`: kinds already read there, with the same Power, are not asked again.)
    const done = new Set<string>();
    const answered = arg("answered");
    if (answered) for (const f of readdirSync(answered).filter((f) => /^answers-.*\.json$/.test(f))) for (const a of JSON.parse(readFileSync(path.join(answered, f), "utf8")) as Array<{slug: string; power?: string}>) done.add(a.slug);
    const all = kinds().filter((k) => !done.has(k.slug));
    const size = Math.ceil(all.length / n);
    for (let i = 0; i < n; i++) writeFileSync(path.join(dir, `batch-${i + 1}.json`), JSON.stringify(all.slice(i * size, (i + 1) * size), null, 1));
    console.log(`${all.length} kinds with a Power and Ark behaviours, in ${n} batches → ${dir}`);
}

type Answer = {slug: string; on: string[]; how?: string; why?: string};

function build() {
    const dir = arg("in")!;
    const byslug = new Map(kinds().map((k) => [k.slug, k]));
    const court = read("src/ark-scene/court.json") as Record<string, string>;
    const answers: Answer[] = readdirSync(dir).filter((f) => /^answers-.*\.json$/.test(f)).flatMap((f) => JSON.parse(readFileSync(path.join(dir, f), "utf8")) as Answer[]);
    const full: Array<{slug: string; name: string; power: string; on: string[]; how: string | null; source: string}> = [];
    const compact: Record<string, [string, string, string]> = {};
    const problems: string[] = [];
    for (const answer of answers) {
        const kind = byslug.get(answer.slug);
        if (!kind) { problems.push(`${answer.slug}: not offered`); continue; }
        const offered = new Map(kind.options.map((o) => [o.key, o]));
        const on = [...new Set((answer.on ?? []).filter((key) => offered.has(key)))];
        const dropped = (answer.on ?? []).filter((key) => !offered.has(key));
        if (dropped.length) problems.push(`${answer.slug}: dropped ${dropped.join(", ")}`);
        const how = on.length ? String(answer.how ?? "").replace(/\s+/g, " ").trim() : "";
        if (on.length && (!how || how.length > 110)) { problems.push(`${answer.slug}: how ${how.length ? "too long" : "missing"}`); continue; }
        const source = on.length
            ? `Power “${kind.power.name}”${kind.power.expression ? ` (“${kind.power.expression}”)` : ""} ↔ ${on.map((key) => offered.get(key)!.from).join("; ")}. ${String(answer.why ?? "").trim()}`.trim()
            : `none: ${String(answer.why ?? "no Ark behaviour shows it").trim()}`;
        full.push({slug: kind.slug, name: kind.name, power: kind.power.name, on, how: how || null, source});
        // (The server's rows that show it: a matched courtship recipe is its `courting` rows too, a matched contest
        // recipe its won `contest` rows, so the live log can say them: `power-moments.ts`.)
        const shown = [...on];
        if (on.some((key) => key === `recipe:${court[kind.slug]}` || /^recipe:court_/.test(key)) && !shown.includes("court")) shown.push("court");
        if (on.some((key) => CONTEST.has(key.slice(7))) && !shown.includes("contest")) shown.push("contest");
        if (on.length) compact[kind.slug] = [kind.power.name, shown.join(","), how];
    }
    full.sort((a, b) => a.slug.localeCompare(b.slug));
    const matched = full.filter((row) => row.on.length).length;
    const counts: Record<string, number> = {};
    for (const row of full) for (const key of row.on) counts[key.split(":")[0]] = (counts[key.split(":")[0]] ?? 0) + 1;
    writeFileSync(path.join(ROOT, "data/ark/power-behaviours.json"), JSON.stringify({about: "POWERS IN THE ARK (12-05): each kind's AnimalDex Power matched to a behaviour the Ark already plays (its recipes, hunt act, courtship display, defence move or escape), with a human-readable source; kinds with no honest match have on []. Built by scripts/ark-power-behaviours.mts from Sonnet readers' answers (session tokens, no API).", version: "power-behaviours-1", counts: {kinds: full.length, matched, ...counts}, species: full}, null, 1) + "\n");
    writeFileSync(path.join(ROOT, "src/ark-scene/power-behaviours.json"), JSON.stringify({about: "Generated by scripts/ark-power-behaviours.mts (full rows with sources: data/ark/power-behaviours.json). slug -> [Power name, the behaviours that show it (recipe:<id>, hunt, court, contest, defence:<move>, escape; court and contest added where its matched recipe is its courtship display or a contest recipe), how it shows here]. Read by power-moments.ts; lazy, never in /ark's first JavaScript.", version: "power-behaviours-1", species: compact}) + "\n");
    console.log(`${full.length} kinds read, ${matched} matched`, counts);
    for (const p of problems) console.log("  !", p);
}

if (process.argv[2] === "prep") prep();
else if (process.argv[2] === "build") build();
else throw new Error("usage: ark-power-behaviours.mts prep --out <dir> | build --in <dir>");

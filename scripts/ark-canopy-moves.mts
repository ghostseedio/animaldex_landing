/**
 * p5 (monkeys): how each tree-living kind travels through the crowns, from its own stored text (the signature
 * behaviours catalogue, AnimalDex `docs/ark/signature-behaviours.json`: each row's `quote` is an exact span of the
 * species' stored text). Writes `src/ark-scene/canopy-moves.json` = {species: {<slug>: [mode, tail, quote]}}:
 *   brachiate  it swings arm over arm (brachiates, arm-swings)
 *   leap       it leaps or bounds between branches or trees (not a leap into water, not a bound on the ground)
 *   run        it runs along branches (and does not swing)
 *   tail       (with any mode) a prehensile tail grips branches
 * Only kinds whose behaviour profile climbs (`behaviours.json`), so a deer's "bounds between trees" never counts.
 *
 * Lane ARBOREAL (2026-12-01): with the catalogue export as a second argument (the read-only export of
 * scripts/ark-behaviour-profiles.mts: each species' stored habitat, where-to-look, sleep, spotlight, traits and facts),
 * also `range` = {<slug>: [mode, share, tail, mode quote, share quote]}, the canopy range trip's way for every
 * tree-living kind of the catalogue (`positions/canopy-range.ts`, behind voyage_config.canopy_range):
 *   brachiate  swings arm over arm (gibbons, siamang, spider monkeys)
 *   clamber    the orangutans' slow arm over arm (their genus)
 *   leap       long leaps between crowns (colobines, sakis, titis, giant squirrels)
 *   cling      vertical clinging and leaping: upright, legs push off, lands clinging to a trunk (sifakas, galagos...)
 *   run        runs and bounds along the limbs (lemurids, macaques, capuchins, squirrels, martens)
 *   glide      climbs high and glides down to a lower trunk on a membrane (flying squirrels, colugos, gliders)
 *   slow       slow climbing, only where crowns touch (sloths, chameleons, lorises, cuscuses, tree snakes)
 * share: the part of its waking time it spends up in the trees (the rest on the ground), from its own text
 * ("rarely descending to the ground" 0.97 ... "more time on the ground than any other lemur" 0.35), else its family's
 * (the quote then names the family prior). A kind is in `range` when its profile climbs and its text puts it in trees,
 * or its family lives in trees; the mode and share quotes are exact spans of its stored text, or a family prior.
 *
 *   npx tsx scripts/ark-canopy-moves.mts <signature-behaviours.json> [<catalogue export.json> [<export with sci names>]]
 */
import {readFileSync, writeFileSync} from "node:fs";
import path from "node:path";
import {canopyKindOf} from "../src/ark-scene/canopy-travel";

const source = process.argv[2];
if (!source) throw new Error("usage: ark-canopy-moves.mts <signature-behaviours.json>");
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const rows = (JSON.parse(readFileSync(source, "utf8")) as {rows: Array<{name: string; behaviour: string; quote: string}>}).rows;
const profiles = (JSON.parse(readFileSync(path.join(root, "src/ark-scene/behaviours.json"), "utf8")) as {species: Record<string, string>}).species;
const slugOf = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
// (Lane PC-FEEL: a climber its behaviour data leaves without the climb move, cited in climb-speeds.json `climbs`, as species.ts.)
const CLIMBS = (JSON.parse(readFileSync(path.join(root, "src/ark-control/climb-speeds.json"), "utf8")) as {climbs: Record<string, [number | null, string]>}).climbs;
const climbs = (slug: string) => {
    if (slug in CLIMBS) return true;
    const row = profiles[slug];
    if (!row) return false;
    const [move, moves] = row.split("|");
    return move === "climb" || moves.split(",").includes("climb");
};

const RULES: Array<[string, RegExp]> = [
    ["brachiate", /brachiat|arm[- ]over[- ]arm|arm-swing|swinging (movement|through)|long-arm swinging/i],
    ["leap", /(leap|bound)s?\b[^.]{0,40}\b(between|through|across|from one)\b[^.]{0,30}\b(branch|tree|canopy|crown|gap)|canopy (leap|gap)|bounding leaps/i],
    ["run", /runs? along branches/i]
];
const NEVER_SWINGS = /does not swing|never swings/i;
const TAIL = /prehensile tail|tail (curled|wrapped) (around|round) branch/i;
const found: Record<string, [string, number, string]> = {};
const tails = new Map<string, string>();
for (const row of rows) {
    const slug = slugOf(row.name);
    if (!climbs(slug)) continue;
    const text = `${row.behaviour} || ${row.quote}`;
    if (TAIL.test(text)) tails.set(slug, row.quote);
    for (const [mode, re] of RULES) {
        if (!re.test(text)) continue;
        if (mode === "brachiate" && NEVER_SWINGS.test(text)) continue;
        const had = found[slug];
        // The stronger way wins where a kind has more than one (brachiate over leap over run).
        const rank = (m: string) => ["run", "leap", "brachiate"].indexOf(m);
        if (!had || rank(mode) > rank(had[0])) found[slug] = [mode, 0, row.quote];
    }
}
for (const [slug, quote] of tails) {
    if (found[slug]) found[slug][1] = 1;
    else found[slug] = ["run", 1, quote];
}
const species = Object.fromEntries(Object.entries(found).sort(([a], [b]) => a.localeCompare(b)));

// MARK: - Lane ARBOREAL: the range ways

type ExportRow = {id?: string; slug: string; name: string; class_name?: string | null; order_name?: string | null; family_name?: string | null; typical_habitat?: string | null; where_to_look?: string | null; sleep_pattern?: string | null; species_spotlight?: string | null; realm_phrase?: string | null; signature_traits?: string[] | null; interesting_facts?: string[] | null};
type Mode = "brachiate" | "clamber" | "leap" | "cling" | "run" | "glide" | "slow";

/** The stored text as sentences (each an exact span of one field). */
function sentences(row: ExportRow): string[] {
    const out: string[] = [];
    for (const f of ["typical_habitat", "where_to_look", "sleep_pattern", "species_spotlight", "realm_phrase"] as const) {
        const v = row[f];
        if (v) out.push(...v.split(/(?<=[.!?])\s+/));
    }
    for (const f of ["signature_traits", "interesting_facts"] as const) out.push(...(row[f] ?? []));
    return out.map((t) => t.trim()).filter(Boolean);
}

/** Up in the trees at all (one sentence says so). */
const ARBOREAL = /\b((rest|sleep|feed|forage)s?\b[^.]{0,40}\btrees|arboreal|canopy|canopies|treetops?|tree crowns|tree-dwelling|tree squirrel|in (the )?trees|among (the )?branches|along (the )?branches|on tree trunks|tree trunks and|climb(s|ing)? (trees|trunks)|between trees|from tree to tree|tree hollows)\b/i;
/** A cited climbing that puts its life in the trees (lives, rests, feeds, hunts there), not only "climbs trees" (a stoat, a wolverine). */
const LIVES_UP = /\b(arboreal|canopy|tree squirrel|tree holes|(lives?|rests?|sleeps?|feeds?|hunts?|mainly|almost entirely)\b[^.;]{0,30}\b(in|among) (the )?trees)\b/i;
/** Its way, strongest first (a glider glides though it also runs; a swinger swings though it also leaps). */
const MODE_RULES: Array<[Mode, RegExp]> = [
    ["glide", /\bglid(e|es|er|ing)\b[^.]{0,80}\b(between|from|across|tree|trees|trunk|membrane|metres)\b|gliding membrane|patagium/i],
    ["brachiate", /brachiat|arm[- ]over[- ]arm|arm-swing|swinging (movement|through)|long-arm swinging/i],
    ["cling", /vertical cling|cling(s|ing)?[^.]{0,30}\b(trunk|stem)s?\b[^.]{0,40}\bleap|leaps? from trunk to trunk|lands? clinging/i],
    ["leap", /(leap|bound)(s|ing)?\b[^.]{0,40}\b(between|through|across|from one)\b[^.]{0,30}\b(branch|tree|canopy|crown|gap)|canopy (leap|gap)|bounding leaps|long, agile leaps/i],
    ["slow", /\b(moves? slowly|slow[- ]moving|slow climb|slowly through|deliberate(ly)? (climb|mov)|swaying gait)/i],
    ["run", /runs? along (a |the )?(branch|limb)|running along a limb|race(s)? through branches|quick dashes[^.]{0,30}branch/i]
];
/** Its share up in the trees, from what its text says of the ground (most up first). */
const SHARE_RULES: Array<[number, RegExp]> = [
    [0.97, /(nearly|almost) (their|its) entire li(fe|ves) in the[^.]{0,20}canopy|rarely (descending|descends|comes? down|coming down)|almost entirely in the[^.]{0,10}canopy|(almost never|seldom) (descends?|comes? down|on the ground)|keeping to the upper canopy/i],
    [0.35, /more time on the ground than|mostly (on the ground|terrestrial)|largely terrestrial|search the ground beneath/i],
    [0.5, /(cliffs?|rocks?|outcrops?)[^.]{0,40}\b(trees|forest)\b|\b(trees|forest)\b[^.]{0,40}(cliffs|rocks|outcrops)/i],
    [0.55, /both in trees and on the ground|between the canopy and the ground|both in the canopy and on the ground|between canopy, ground|semi-terrestrial|ground hunters|in trees and on the ground/i],
    [0.8, /(sometimes|occasionally) (comes?|descends?|coming) (down )?(to|on) the ground/i],
    [0.85, /spends? much of its time in trees|mainly on tree trunks|lives? (almost )?entirely in|tree-dwelling|fruit-loving canopy life|uses all levels of the canopy|forest canopy/i]
];
/** Where its text says nothing: its family's (the field guides' strata; ground-living families none). */
const FAMILY: Record<string, [Mode, number, string]> = {
    Hylobatidae: ["brachiate", 0.97, "gibbons travel and feed in the canopy and rarely come to the ground"],
    Hominidae: ["slow", 0.0, "the great apes but the orangutans live on the ground (the orangutan's genus: canopy-travel.ts)"],
    Atelidae: ["run", 0.95, "spider, woolly and howler monkeys keep to the canopy, prehensile tails gripping"],
    Pitheciidae: ["leap", 0.95, "sakis, uakaris and titis leap through the middle and upper canopy"],
    Cebidae: ["run", 0.85, "capuchins and squirrel monkeys run and bound through the canopy, at times on the ground"],
    Callitrichidae: ["run", 0.95, "marmosets and tamarins move through the understorey and lower canopy"],
    Aotidae: ["run", 0.95, "night monkeys travel through the canopy"],
    Lemuridae: ["run", 0.9, "true lemurs run and leap through the canopy (the ring-tail more on the ground)"],
    Indriidae: ["cling", 0.97, "sifakas and the indri cling upright to trunks and leap between them"],
    Lepilemuridae: ["cling", 0.97, "sportive lemurs are vertical clingers and leapers"],
    Galagidae: ["cling", 0.95, "galagos cling and leap"],
    Tarsiidae: ["cling", 0.95, "tarsiers cling to stems and leap"],
    Lorisidae: ["slow", 0.97, "lorises and pottos climb slowly, never leaping"],
    Cheirogaleidae: ["run", 0.95, "mouse and dwarf lemurs run along branches"],
    Bradypodidae: ["slow", 0.99, "three-toed sloths hang and climb slowly, coming down about once a week"],
    Megalonychidae: ["slow", 0.99, "two-toed sloths hang and climb slowly"],
    Petauridae: ["glide", 0.97, "gliders and striped possums keep to the trees"],
    Acrobatidae: ["glide", 0.97, "feathertail gliders glide between trees"],
    Cynocephalidae: ["glide", 0.99, "colugos glide between trunks and are nearly helpless on the ground"],
    Phalangeridae: ["slow", 0.9, "cuscuses climb slowly through the canopy"],
    Phascolarctidae: ["slow", 0.9, "koalas climb slowly and come down only to change trees"],
    Chamaeleonidae: ["slow", 0.95, "chameleons climb slowly with grasping feet and tail"],
    Cercopithecidae: ["run", 0.6, "macaques and guenons travel in the trees and on the ground (the leaf monkeys leap: their genus)"],
    Sciuridae: ["run", 0.7, "tree squirrels run and bound through the branches and forage on the ground"],
    Mustelidae: ["run", 0.5, "martens hunt in the trees and on the ground"],
    Viverridae: ["run", 0.7, "palm civets and binturongs climb and run along branches"],
    Procyonidae: ["run", 0.4, "coatis and raccoons forage on the ground and climb to rest"]
};
const TAILS = /prehensile tail|tail (curled|wrapped) (around|round) branch|tail that grips branches|tail (works|used) like a fifth limb/i;
const CLASSES = new Set(["Mammalia", "Squamata", "Reptilia", "Amphibia"]);

/** Leaf monkeys (colobines) live in the canopy more than the macaques do (their genus, canopy-travel.ts's table). */
const COLOBINES = new Set(["Colobus", "Piliocolobus", "Procolobus", "Trachypithecus", "Semnopithecus", "Presbytis", "Nasalis", "Pygathrix", "Rhinopithecus"]);

function rangeRows(exp: {rows: ExportRow[]}, sci: Map<string, string>): Record<string, [Mode, number, number, string, string]> {
    const sig = new Map<string, string[]>();
    for (const row of rows) {
        const slug = slugOf(row.name);
        sig.set(slug, [...(sig.get(slug) ?? []), row.quote]);
    }
    const out: Record<string, [Mode, number, number, string, string]> = {};
    for (const row of exp.rows) {
        if (!row.slug || !CLASSES.has(row.class_name ?? "")) continue;
        const family = FAMILY[row.family_name ?? ""];
        const text = [...sentences(row), ...(sig.get(row.slug) ?? [])];
        // (Not a sentence about its young alone: a young Komodo dragon's tree life is not its kind's.)
        // (Else, for a kind of a tree family, its cited climbing where that puts it in the trees: climb-speeds.json climbs.)
        const cited = CLIMBS[row.slug]?.[1].split("; speed")[0];
        const up = text.find((t) => ARBOREAL.test(t) && !/\b(young|juveniles?|hatchlings?|cubs?)\b/i.test(t)) ?? (family && cited && LIVES_UP.test(cited) ? `climb-speeds.json: ${cited}` : undefined);
        // (In the trees by its profile and its text, or by its family; a family that lives on the ground, none.)
        if (!((climbs(row.slug) && up) || (family && family[1] >= 0.85))) continue;
        // (A family of the ground, the great apes: only a genus that lives in the trees, the orangutans.)
        if (family && family[1] === 0 && !(canopyKindOf("", sci.get(row.id ?? "") ?? null)?.slow)) continue;
        let mode: [Mode, string] | null = null;
        for (const [m, re] of MODE_RULES) {
            const hit = text.find((t) => re.test(t) && !(m === "brachiate" && NEVER_SWINGS.test(t)));
            if (hit) {
                mode = [m, hit];
                break;
            }
        }
        // (Today's row where it has one: the same way it travels its round trips.)
        const old = found[row.slug];
        if (old && (!mode || (mode[0] !== "glide" && mode[0] !== "cling"))) mode = [old[0] as Mode, old[2]];
        // (Else its genus's way, the field guides' locomotor classes; else its family's.)
        const genus = (sci.get(row.id ?? "") ?? "").split(/\s+/)[0];
        const byGenus = genus ? canopyKindOf("", sci.get(row.id ?? "")) : null;
        if (!mode && byGenus) mode = [byGenus.slow ? "clamber" : byGenus.mode, `genus ${genus}: ${byGenus.mode === "brachiate" ? (byGenus.slow ? "the orangutans clamber slowly, arm over arm" : "gibbons and spider monkeys brachiate") : byGenus.mode === "leap" ? "leaf monkeys, sakis, titis and the indriids leap between crowns" : "runs and bounds along the limbs"}`];
        if (!mode && family) mode = [family[0], `family ${row.family_name}: ${family[2]}`];
        // (The orangutans' arm over arm is a slow clamber: their genus's, whatever the text calls it.)
        if (mode && mode[0] === "brachiate" && byGenus && byGenus.slow) mode = ["clamber", mode[1]];
        if (!mode) mode = ["run", up!];
        let share: [number, string] | null = null;
        for (const [v, re] of SHARE_RULES) {
            const hit = text.find((t) => re.test(t));
            if (hit) {
                share = [v, hit];
                break;
            }
        }
        // (A sentence that only puts it in the canopy says less than its family's strata: the more arboreal of the two.)
        const prior: [number, string] | null = genus === "Pongo" ? [0.9, "genus Pongo: the orangutans are the most arboreal of the great apes, the Bornean's adult males coming down most"] : COLOBINES.has(genus) ? [0.9, `genus ${genus}: leaf monkeys keep to the canopy, coming down to cross or to feed`] : family ? [family[1], `family ${row.family_name}: ${family[2]}`] : null;
        if (share && share[0] === 0.85 && prior && prior[0] > share[0]) share = prior;
        if (!share) share = prior ?? [0.75, up ?? `family ${row.family_name}`];
        const tail = text.some((t) => TAILS.test(t)) || (old ? old[1] === 1 : false) ? 1 : 0;
        out[row.slug] = [mode[0], share[0], tail, mode[1], share[1]];
    }
    return Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)));
}

// (A third file, optional: a catalogue export with each species' scientific name (`sci`, by id), for its genus.)
const sciRows = process.argv[4] ? (JSON.parse(readFileSync(process.argv[4], "utf8")) as {rows: Array<{r: {species: Array<{id: string; sci: string}>}}>}).rows[0].r.species : [];
const range = process.argv[3] ? rangeRows(JSON.parse(readFileSync(process.argv[3], "utf8")) as {rows: ExportRow[]}, new Map(sciRows.map((r) => [r.id, r.sci]))) : null;
const about = "Generated by scripts/ark-canopy-moves.mts from the signature behaviours catalogue (each quote an exact span of the species' stored text). species: {slug: [mode (brachiate | leap | run), 1 when a prehensile tail grips branches, the deciding quote]}. Only kinds whose behaviour profile climbs.";
const rangeAbout = "Lane ARBOREAL: range: {slug: [mode (brachiate | clamber | leap | cling | run | glide | slow), share of waking time up in the trees (0-1), 1 when a prehensile tail grips branches, the mode's quote, the share's quote]}, from the signature behaviours and the catalogue's stored text (each quote an exact span of it, or 'family <Family>: <prior>' where the text says nothing). Read by positions/canopy-ways.json (scripts/ark-canopy-graph.mts) for the canopy range trip, behind voyage_config.canopy_range.";
writeFileSync(path.join(root, "src/ark-scene/canopy-moves.json"), JSON.stringify(range ? {about, species, rangeAbout, range} : {about, species}, null, 1) + "\n");
if (range) console.log(Object.entries(range).map(([s, v]) => `${s}: ${v[0]} ${v[1]}${v[2] ? " +tail" : ""}  "${v[3].slice(0, 70)}" / "${v[4].slice(0, 70)}"`).join("\n"));
console.log(Object.entries(species).map(([s, v]) => `${s}: ${v[0]}${v[1] ? " +tail" : ""}  "${v[2].slice(0, 90)}"`).join("\n"));

/**
 * PLAY (owner 2026-12-04, coordinator 70; lane ARK-FOOD): which Ark kinds play, who of them, and in what forms.
 *
 * usage: npx tsx scripts/ark-play-profiles.mts texts.json
 *   texts.json: a read-only export, {rows: [{id, cls, ord, fam, fg, ev}]}: each kind's taxonomy (species_taxonomy) and its
 *   stored text (species_field_guide spotlight, story, signature traits, facts, offspring and sex notes; the behaviour
 *   evidence's observations).
 * Writes data/ark/play-profiles.json (with each kind's sources) and src/ark-scene/play.json (the scene's compact rows).
 *
 * Realism first: a kind plays only where the research says its family plays (the cited priors below: Fagen 1981 "Animal
 * Play Behavior"; Burghardt 2005 "The Genesis of Animal Play"; the family studies named per row). Its own stored text then
 * adds the forms it names (wrestling, chasing, sliding...). Stored text alone never makes a kind play: on the 2026-12-04
 * catalogue every one of the 28 kinds with "play"-like words and no prior was a false positive (beetles that wrestle
 * rivals, turtles that slide into water, "playful" as a metaphor), so no invented play.
 * who: "young" (play is mostly juvenile: Fagen 1981) or "all" (adults of social kinds play too: canids, otters, great apes,
 * corvids, parrots, dolphins). Domestic breeds without a taxonomy row are left out (their play_run recipes stand).
 */
import fs from "node:fs";
import path from "node:path";

type Prior = {who: "young" | "all"; forms: string[]; source: string};
const FAMILY: Record<string, Prior> = {
    Canidae: {who: "all", forms: ["bow", "chase", "wrestle"], source: "Bekoff 1977, 1995 (the canid play bow); Fagen 1981"},
    Felidae: {who: "young", forms: ["pounce", "wrestle", "chase"], source: "Caro 1981 (kitten play); Fagen 1981"},
    Ursidae: {who: "young", forms: ["wrestle", "chase"], source: "Fagen 1981; Burghardt 2005"},
    Mustelidae: {who: "all", forms: ["wrestle", "chase"], source: "Fagen 1981; Beckel 1991 (otter slides)"},
    Procyonidae: {who: "young", forms: ["wrestle", "chase"], source: "Fagen 1981"},
    Hyaenidae: {who: "young", forms: ["wrestle", "chase"], source: "Drea et al. 1996 (spotted hyena cubs)"},
    Herpestidae: {who: "young", forms: ["wrestle", "chase"], source: "Sharpe 2005 (meerkat play-fighting)"},
    Hominidae: {who: "all", forms: ["wrestle", "chase"], source: "Fagen 1981; Burghardt 2005"},
    Cercopithecidae: {who: "young", forms: ["wrestle", "chase"], source: "Fagen 1981"},
    Cebidae: {who: "young", forms: ["wrestle", "chase"], source: "Fagen 1981"},
    Atelidae: {who: "young", forms: ["wrestle", "chase"], source: "Fagen 1981"},
    Hylobatidae: {who: "young", forms: ["chase"], source: "Fagen 1981"},
    Lemuridae: {who: "young", forms: ["wrestle", "chase"], source: "Fagen 1981"},
    Elephantidae: {who: "young", forms: ["wrestle", "chase"], source: "Lee & Moss 2014 (calf play)"},
    Equidae: {who: "young", forms: ["frisk", "chase", "wrestle"], source: "McDonnell & Poulin 2002 (foal play)"},
    Bovidae: {who: "young", forms: ["frisk", "chase"], source: "Byers 1984 (locomotor play); Fagen 1981"},
    Cervidae: {who: "young", forms: ["frisk", "chase"], source: "Byers 1984"},
    Suidae: {who: "young", forms: ["frisk", "chase", "wrestle"], source: "Newberry, Wood-Gush & Hall 1988 (piglet play)"},
    Camelidae: {who: "young", forms: ["frisk", "chase"], source: "Fagen 1981"},
    Giraffidae: {who: "young", forms: ["frisk"], source: "Fagen 1981"},
    Rhinocerotidae: {who: "young", forms: ["frisk"], source: "Fagen 1981"},
    Macropodidae: {who: "young", forms: ["box", "chase"], source: "Watson & Croft 1993 (red-necked wallaby play)"},
    Muridae: {who: "young", forms: ["wrestle"], source: "Pellis & Pellis 2009 (rat play-fighting)"},
    Sciuridae: {who: "young", forms: ["chase", "wrestle"], source: "Fagen 1981"},
    Corvidae: {who: "all", forms: ["chase", "wrestle"], source: "Heinrich & Smolker 1998 (raven play)"},
    Psittacidae: {who: "all", forms: ["wrestle"], source: "Diamond & Bond 1999 (parrot play)"},
    Cacatuidae: {who: "all", forms: ["wrestle"], source: "Diamond & Bond 1999"},
    Psittaculidae: {who: "all", forms: ["wrestle"], source: "Diamond & Bond 1999"},
    Nestoridae: {who: "all", forms: ["wrestle", "chase"], source: "Diamond & Bond 1999 (kea)"},
    Strigopidae: {who: "all", forms: ["wrestle"], source: "Diamond & Bond 1999"},
    Delphinidae: {who: "all", forms: ["chase", "object"], source: "Paulos, Trone & Kuczaj 2010 (dolphin play)"},
    Otariidae: {who: "young", forms: ["wrestle", "chase"], source: "Fagen 1981"},
    Phocidae: {who: "young", forms: ["wrestle"], source: "Fagen 1981"}
};

const PLAY = /\b(play|plays|playful|playfully|playing|played|playtime|frolic\w*|play-fight\w*|play fight\w*|wrestl\w*|tumbl\w*|sliding|slides|toboggan\w*)\b/i;
const NOT = /plays? (a|an|the)? ?(\w+ )?(role|part)|role|display|plays? dead|playing dead|playful (looks|cohesion|receptivity)|teaches playful|plays? out|recordings?|rival|prey|slides? (into|off|straight|through)|sliding (into|off)|tumbler/i;

function formsOf(sentence: string): string[] {
    const t = sentence.toLowerCase();
    const out = new Set<string>();
    if (/wrestl|play-fight|play fight|tussl|tumbl/.test(t)) out.add("wrestle");
    if (/chas/.test(t)) out.add("chase");
    if (/slid|toboggan/.test(t)) out.add("slide");
    if (/pounc/.test(t)) out.add("pounce");
    if (/frolic|gambol|caper|pronk/.test(t)) out.add("frisk");
    return Array.from(out);
}

const [exportPath] = process.argv.slice(2);
if (!exportPath) {
    console.error("usage: ark-play-profiles.mts texts.json");
    process.exit(1);
}
const root = path.resolve(import.meta.dirname, "..");
const rows = (JSON.parse(fs.readFileSync(exportPath, "utf8")) as {rows: Array<{id: string; cls: string | null; ord: string | null; fam: string | null; fg: string | null; ev: string | null}>}).rows;
const profiles = (JSON.parse(fs.readFileSync(path.join(root, "data/ark/intelligence-profiles.json"), "utf8")) as {profiles: Array<{id: string; slug: string; excluded?: unknown}>}).profiles;
const slugOf = new Map(profiles.filter((p) => !p.excluded).map((p) => [p.id, p.slug]));

type Out = {slug: string; family: string; who: "young" | "all"; forms: string[]; prior: string; phrase: string | null};
const out: Out[] = [];
for (const r of rows.sort((a, b) => a.id.localeCompare(b.id))) {
    const slug = slugOf.get(r.id);
    const prior = r.fam ? FAMILY[r.fam] : undefined;
    if (!slug || !prior) continue;
    const text = [r.fg, r.ev].filter(Boolean).join(" | ");
    const hits = text.split(/(?<=[.!?])\s+|\s*\|\s*/).map((s) => s.trim()).filter((s) => s && PLAY.test(s) && !NOT.test(s));
    const forms = new Set(prior.forms);
    for (const h of hits) for (const f of formsOf(h)) forms.add(f);
    // Otters slide (Beckel 1991): the family's otters, by name (no genus on the export).
    if (r.fam === "Mustelidae" && /otter/.test(slug)) forms.add("slide");
    if (slug === "sea-otter") forms.delete("slide"); // a sea otter lives at sea: no banks to slide down (its text's "slides" are into the water)
    out.push({slug, family: r.fam!, who: prior.who, forms: Array.from(forms).sort(), prior: `${r.fam}: ${prior.source}`, phrase: hits[0]?.slice(0, 240) ?? null});
}
out.sort((a, b) => a.slug.localeCompare(b.slug));
fs.writeFileSync(
    path.join(root, "data/ark/play-profiles.json"),
    JSON.stringify({about: "Generated by scripts/ark-play-profiles.mts (PLAY, DECISIONS-play): kinds that play, from cited family priors refined by each kind's stored text. No AI calls.", generated: new Date().toISOString().slice(0, 10), kinds: out.length, profiles: out}, null, 1) + "\n"
);
// The scene's rows: slug -> "y|forms" (y: young only) or "a|forms" (adults too).
const compact: Record<string, string> = {};
for (const p of out) compact[p.slug] = `${p.who === "young" ? "y" : "a"}|${p.forms.join(",")}`;
fs.writeFileSync(path.join(root, "src/ark-scene/play.json"), JSON.stringify(compact) + "\n");
console.log(`${out.length} kinds play`);

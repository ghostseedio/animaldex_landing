/**
 * MATING ACTS (owner via coordinator 70, 2026-12-05: "show actual mating for each animal like real animations: ostriches
 * go left and right behind one another with the male's head; dogs 'doggy style', same with some beetles; snakes entangle
 * with each other, etc."): each kind's mating family, the posture its pairs take (src/ark-scene/mating-acts.ts).
 *
 * usage: npx tsx scripts/ark-mating-acts.mts taxonomy.json [mated.json]
 *   taxonomy.json: a read-only export of species_taxonomy, {rows: [{id, phylum, cls, ord, fam}]};
 *   mated.json (optional, for the census only): {rows: [{id, n}]}, the kinds with `mated` events lately and how many.
 * Writes src/ark-scene/mating-acts.json (slug -> family index) and data/ark/mating-acts-census.json (every kind: its
 * family and why; the census of the kinds that mated, with 'none' counted).
 *
 * The family, first that applies:
 *   1. its way of breeding (src/ark-scene/reproduction-ways.json, decision 440): those acts are repro.ts's own
 *      (spawn_night, spawn_pair, amplexus, pouch, in_place, spermatophore); asexual or parthenogenetic kinds never pair;
 *   2. its taxonomy (class, order, family), each rule with its source in mating-acts.ts FAMILIES;
 *   3. its rig's body plan (data/ark/intelligence-profiles.json `plan`) where the taxonomy is missing (fish with no
 *      class in the backbone's answer, a snake with no family).
 */

import fs from "node:fs";
import path from "node:path";
import {MATING_FAMILY_NAMES, type MatingFamily} from "@/ark-scene/mating-acts";

type Tax = {id: string; phylum: string | null; cls: string | null; ord: string | null; fam: string | null; parent?: string | null};

const SNAKES = new Set([
    "Boidae", "Pythonidae", "Colubridae", "Elapidae", "Viperidae", "Natricidae", "Lamprophiidae", "Typhlopidae", "Leptotyphlopidae",
    "Acrochordidae", "Homalopsidae", "Xenopeltidae", "Aniliidae", "Tropidophiidae", "Uropeltidae", "Cylindrophiidae", "Dipsadidae",
    "Pseudoxyrhophiidae", "Atractaspididae", "Pareidae", "Xenodermidae", "Calamariidae", "Sibynophiidae", "Hydrophiidae",
    "Loxocemidae", "Bolyeriidae", "Anomalepididae", "Gerrhopilidae", "Xenotyphlopidae", "Pseudaspididae", "Prosymnidae",
    "Psammophiidae", "Colubrinae", "Erycidae", "Sanziniidae", "Charinidae", "Ungaliophiidae", "Anomochilidae", "Lamprophiinae"
]);
const RATITES = new Set(["Struthionidae", "Rheidae", "Dromaiidae", "Casuariidae"]);
const CETACEANS = new Set([
    "Delphinidae", "Balaenopteridae", "Physeteridae", "Monodontidae", "Phocoenidae", "Balaenidae", "Ziphiidae", "Eschrichtiidae",
    "Iniidae", "Platanistidae", "Pontoporiidae", "Kogiidae", "Lipotidae", "Neobalaenidae", "Trichechidae", "Dugongidae"
]);
const FISH_CLASSES = new Set(["Actinopterygii", "Sarcopterygii", "Cephalaspidomorphi", "Petromyzonti", "Myxini", "Teleostei"]);
const SHARKS = new Set(["Elasmobranchii", "Chondrichthyes", "Holocephali"]);
const END_TO_END = new Set(["Lepidoptera", "Hemiptera", "Blattodea", "Mecoptera", "Trichoptera", "Dermaptera"]);
const ON_SHELL = new Set(["Stylommatophora", "Systellommatophora", "Nudibranchia", "Pleurobranchida", "Aplysiida", "Ellobiida", "Hygrophila", "Cephalaspidea", "Sacoglossa"]);
const PACKET = new Set(["Scorpiones", "Pseudoscorpiones", "Amblypygi", "Thelyphonida", "Uropygi", "Solifugae", "Schizomida", "Trombidiformes", "Sarcoptiformes", "Mesostigmata"]);

/** Its family by its taxonomy and plan; null: none known. */
function byTaxonomy(t: Tax | undefined, plan: string | null): [MatingFamily, string] | null {
    const cls = t?.cls ?? null;
    const ord = t?.ord ?? null;
    const fam = t?.fam ?? null;
    const phylum = t?.phylum ?? null;
    if (cls === "Mammalia") {
        if (fam === "Canidae") return ["canid_tie", "Canidae"];
        if (fam && CETACEANS.has(fam)) return ["belly", `${fam}: belly to belly in the water`];
        return ["mount", `Mammalia${ord ? ` (${ord})` : ""}`];
    }
    if (cls === "Aves") {
        if (fam && RATITES.has(fam)) return ["ratite", fam];
        if (fam === "Anatidae") return ["waterfowl", "Anatidae"];
        return ["bird", `Aves${ord ? ` (${ord})` : ""}`];
    }
    if (cls === "Crocodylia" || ord === "Crocodylia") return ["croc", "Crocodylia"];
    if (cls === "Testudines" || ord === "Testudines") return ["turtle", "Testudines"];
    if (cls === "Squamata" || cls === "Reptilia" || ord === "Squamata" || cls === "Rhynchocephalia") {
        if ((fam && SNAKES.has(fam)) || plan === "legless") return ["snake", fam ?? "legless Squamata"];
        return ["lizard", fam ?? "Squamata"];
    }
    if (cls === "Amphibia") {
        if (ord === "Anura") return ["amplexus", "Anura"];
        if (ord === "Caudata") return ["spermatophore", "Caudata"];
        return ["snake", `${ord ?? "Amphibia"}: entwined (caecilians)`];
    }
    if (cls === "Insecta") {
        if (ord === "Odonata") return ["wheel", "Odonata"];
        if (ord && END_TO_END.has(ord)) return ["end_to_end", ord];
        if (ord === "Zygentoma" || ord === "Archaeognatha" || ord === "Collembola") return ["spermatophore", ord];
        return ["on_top", ord ?? "Insecta"];
    }
    if (cls === "Arachnida") {
        if (ord === "Araneae") return ["spider", "Araneae"];
        if (ord === "Ixodida") return ["belly", "Ixodida: he crawls under her"];
        if (ord && PACKET.has(ord)) return ["spermatophore", ord];
        return ["on_top", ord ?? "Arachnida"];
    }
    if (cls === "Malacostraca") {
        if (ord === "Decapoda") return ["belly", "Decapoda"];
        return ["on_top", ord ?? "Malacostraca"];
    }
    if (cls === "Diplopoda") return ["belly", "Diplopoda: coiled together, belly to belly"];
    if (cls === "Chilopoda") return ["spermatophore", "Chilopoda"];
    if (cls === "Gastropoda") return ord && ON_SHELL.has(ord) ? ["hermaphrodite", ord] : ["on_top", `${ord ?? "Gastropoda"}: on her shell`];
    if (cls === "Cephalopoda") return ["reach", "Cephalopoda"];
    if (cls === "Clitellata") return ["hermaphrodite", "Clitellata"];
    if (cls && SHARKS.has(cls)) return ["belly", cls];
    if ((cls && FISH_CLASSES.has(cls)) || (!cls && plan === "fish")) return ["spawn", cls ?? `${ord ?? "fish"} (plan fish)`];
    if (cls === "Polychaeta" || (phylum && ["Cnidaria", "Echinodermata", "Porifera", "Ctenophora", "Mollusca", "Bryozoa", "Brachiopoda"].includes(phylum))) return ["spawn_night", `${cls ?? phylum}: spawns`];
    if (plan === "legless") return ["snake", "plan legless"];
    if (plan === "lizard") return ["lizard", "plan lizard"];
    if (plan === "turtle") return ["turtle", "plan turtle"];
    if (plan === "amphibian") return ["amplexus", "plan amphibian"];
    if (plan === "fish") return ["spawn", "plan fish"];
    if (plan === "flying_bird" || plan === "walking_bird") return ["bird", "plan bird"];
    if (plan === "quadruped" || plan === "bat" || plan === "primate") return ["mount", `plan ${plan}`];
    if (plan === "insect" || plan === "flying_insect" || plan === "arachnid" || plan === "crustacean") return ["on_top", `plan ${plan}`];
    return null;
}

/** People (never shown mating) and the catalogue's plants (never pair). */
const PEOPLE = /^(human|person|people)(-|$)/;
/** Livebearing fish breeds with no taxonomy row (guppies, mollies, platies, swordtails). */
const LIVEBEARERS = /(guppy|molly|platy|swordtail)$/;
const PLANTS = /(flytrap|sundew|pitcher-plant|bladderwort)/;

const WAY_ACT: Record<string, MatingFamily | "never"> = {
    broadcast: "spawn_night",
    brooding: "spawn_night",
    spawn_pair: "spawn_pair",
    amplexus: "amplexus",
    male_pregnancy: "pouch",
    sessile_copulation: "in_place",
    spermatophore: "spermatophore",
    asexual: "never",
    parthenogenesis: "never"
};

const [taxPath, matedPath] = process.argv.slice(2);
if (!taxPath) {
    console.error("usage: ark-mating-acts.mts taxonomy.json [mated.json]");
    process.exit(1);
}
const root = path.resolve(import.meta.dirname, "..");
const tax = new Map((JSON.parse(fs.readFileSync(taxPath, "utf8")) as {rows: Tax[]}).rows.map((r) => [r.id, r]));
const profiles = (JSON.parse(fs.readFileSync(path.join(root, "data/ark/intelligence-profiles.json"), "utf8")) as {profiles: Array<{id: string; slug: string; name: string; plan: string | null}>}).profiles;
const ways = (JSON.parse(fs.readFileSync(path.join(root, "src/ark-scene/reproduction-ways.json"), "utf8")) as {kinds: Record<string, string>}).kinds;

const kinds: Record<string, number> = {};
const rows: Array<{slug: string; name: string; family: MatingFamily | "never" | "none"; why: string}> = [];
const famOf = new Map<string, MatingFamily | "never" | "none">();
for (const p of [...profiles].sort((a, b) => a.slug.localeCompare(b.slug))) {
    // (A breed is its parent kind: its taxonomy and its way of breeding.)
    const own = tax.get(p.id);
    const id = own?.parent ?? p.id;
    const way = (ways[p.id] ?? ways[id])?.split("|")[0];
    let family: MatingFamily | "never" | "none";
    let why: string;
    if (way && WAY_ACT[way]) {
        family = WAY_ACT[way];
        why = `its way of breeding: ${way}`;
    } else {
        const t = own?.cls || own?.ord ? own : tax.get(id) ?? own;
        const hit = LIVEBEARERS.test(p.slug) && !t?.cls ? (["spawn", "Poeciliidae (by name: no taxonomy row): a brief thrust from her side"] as [MatingFamily, string]) : PEOPLE.test(p.slug) ? (["private", "people: never shown"] as [MatingFamily, string]) : PLANTS.test(p.slug) ? null : byTaxonomy(t, p.plan);
        family = hit ? hit[0] : PLANTS.test(p.slug) ? "never" : "none";
        why = hit ? hit[1] : PLANTS.test(p.slug) ? "a plant" : "no taxonomy and no plan";
    }
    famOf.set(p.id, family);
    rows.push({slug: p.slug, name: p.name, family, why});
    if (family !== "none" && family !== "never") kinds[p.slug] = MATING_FAMILY_NAMES.indexOf(family);
}

const census: Record<string, {kinds: number; matings: number; plays: boolean}> = {};
let noneKinds: string[] = [];
let unprofiled = 0;
if (matedPath) {
    const mated = (JSON.parse(fs.readFileSync(matedPath, "utf8")) as {rows: Array<{id: string; n: number}>}).rows;
    const slugOf = new Map(profiles.map((p) => [p.id, p.slug]));
    for (const m of mated) {
        const family = famOf.get(m.id);
        if (!family) {
            unprofiled++;
            continue;
        }
        const c = (census[family] ??= {kinds: 0, matings: 0, plays: family !== "none" && family !== "never" && family !== "private"});
        c.kinds++;
        c.matings += m.n;
        if (family === "none") noneKinds.push(slugOf.get(m.id)!);
    }
}
noneKinds = noneKinds.sort();

fs.writeFileSync(
    path.join(root, "src/ark-scene/mating-acts.json"),
    JSON.stringify({about: "Generated by scripts/ark-mating-acts.mts from the species taxonomy, the ways of breeding and the rigs' plans: slug -> index into mating-acts.ts MATING_FAMILY_NAMES. Kinds not listed: none known (they keep the plan's mount kind).", kinds}).replace(/,"/g, ',\n"') + "\n"
);
fs.writeFileSync(path.join(root, "data/ark/mating-acts-census.json"), JSON.stringify({census, none: noneKinds, unprofiled, kinds: rows}, null, 1) + "\n");
console.log(JSON.stringify({families: Object.keys(kinds).length, census, none: noneKinds, unprofiled}, null, 1));

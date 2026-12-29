/**
 * The class of every catalog animal the site is built from, as the word its page shows (Bird, Fish, Insect …):
 * src/data/species-categories.json, {"<category>": ["<scientific name in lower case>", …]}.
 *
 * Every name in src/data/published-seo-animal-pages.json is looked up at GBIF (the Global Biodiversity Information
 * Facility, an open service, no key needed); the rule from class to word is `categoryOfClass` in
 * src/lib/species-category.ts. The snapshot's own `category` fields are rewritten to match.
 *
 * Run: npx tsx scripts/refreshSpeciesCategories.mts   (about two minutes; again when the snapshot gets new animals)
 */
import {readFileSync, writeFileSync} from "node:fs";
import {join} from "node:path";
import {categoryOfClass} from "../src/lib/species-category";

const GBIF = "https://api.gbif.org/v1/species/match?kingdom=Animalia&name=";
const AT_ONCE = 6;
const data = (file: string) => join(import.meta.dirname, "..", "src/data", file);

/** Names GBIF does not know, gives to another animal, or files under a class whose word would be wrong. By page. */
const BY_HAND: Record<string, string> = {
    "bronze-corydoras": "Fish",
    // A freshwater animal, unlike the rest of its phylum here.
    "common-hydra": "Invertebrate",
    "freshwater-crab": "Crustacean",
    "louse": "Insect",
    "panda-corydoras": "Fish",
    "paper-wasp": "Insect",
    "potter-wasp": "Insect",
    "ray": "Fish",
    "snowy-plover": "Bird",
    "spider-monkey": "Mammal",
    "staghorn-coral": "Marine invertebrate",
    "tarpon": "Fish",
    "weevil": "Insect",
    // Also the name of a genus of snails.
    "woodlouse": "Crustacean"
};

type SnapshotEntry = {slug: string; name: string; analysis: {scientificName: string; category: string}};
const snapshot = JSON.parse(readFileSync(data("published-seo-animal-pages.json"), "utf8")) as {entries: SnapshotEntry[]};

async function classOf(name: string): Promise<{phylum?: string; class?: string} | null> {
    for (let attempt = 1; attempt <= 5; attempt++) {
        try {
            const response = await fetch(`${GBIF}${encodeURIComponent(name)}`, {headers: {Accept: "application/json"}, signal: AbortSignal.timeout(30_000)});
            if (response.ok) return await response.json() as {phylum?: string; class?: string};
        } catch {
            // Try again below.
        }
        await new Promise((resolve) => setTimeout(resolve, 1000 * attempt));
    }
    throw new Error(`GBIF did not answer: ${name}`);
}

/** Many animals carry "Scientific classification under review": their page's name tells them apart. */
const keyOf = (entry: SnapshotEntry) => (/under review/i.test(entry.analysis.scientificName) ? entry.name : entry.analysis.scientificName).trim().toLowerCase();

const categories = new Map<string, string>();
const unknown: string[] = [];
const changed: string[] = [];
const queue = [...snapshot.entries];
await Promise.all(Array.from({length: AT_ONCE}, async () => {
    for (let entry = queue.shift(); entry; entry = queue.shift()) {
        const plain = entry.analysis.scientificName.replace(/\(.*?\)/g, "").replace(/\bspp?\.?$|\bhybrid\b/g, "").trim();
        const found = BY_HAND[entry.slug] ? null : await classOf(plain);
        const category = BY_HAND[entry.slug] ?? (found?.phylum ? categoryOfClass(found.phylum, found.class) : null);
        if (!category) {
            unknown.push(`${entry.slug} (${entry.analysis.scientificName})`);
            continue;
        }
        categories.set(keyOf(entry), category);
        if (entry.analysis.category !== category) {
            changed.push(`${entry.slug}: ${entry.analysis.category} -> ${category}`);
            entry.analysis.category = category;
        }
    }
}));

const words = [...new Set(categories.values())].sort();
const lists = words.map((word) => `${JSON.stringify(word)}: ${JSON.stringify([...categories].filter(([, category]) => category === word).map(([name]) => name).sort())}`);
writeFileSync(data("species-categories.json"), `{\n${lists.join(",\n")}\n}\n`);
writeFileSync(data("published-seo-animal-pages.json"), `${JSON.stringify(snapshot, null, 2)}\n`);
console.log(`${categories.size} names, ${changed.length} pages changed`);
console.log(changed.sort().join("\n"));
if (unknown.length) console.log(`Not known to GBIF, add them to BY_HAND: ${unknown.sort().join(", ")}`);

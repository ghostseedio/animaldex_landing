/**
 * Which page at GBIF (gbif.org/species/<key>) is about the same animal as each of our species pages, as a build-time
 * file: src/data/species-gbif.json, {"<animal page slug>": <GBIF key>}. The species page names it in its structured data
 * (`sameAs`), so a machine can tie our animal to the same animal elsewhere.
 *
 * Every published animal's scientific name is matched against GBIF's names (an open service, no key needed). Only sure
 * matches are written: the rule is `sureGbifKey` in src/lib/seo/species-gbif-match.ts.
 *
 * Run: npx tsx scripts/refreshSpeciesGbif.mts [--matches <folder>]
 * With --matches it reads saved matches (<slug>.json, {"match": {key, rank, type, status, name}}) and only asks GBIF for
 * the ones that are missing. Run it again when the list of published animals grows.
 */
import {existsSync, readFileSync, writeFileSync} from "node:fs";
import {join} from "node:path";
import publishedSlugs from "../src/data/published-seo-slugs.json";
import {sureGbifKey, type GbifMatch} from "../src/lib/seo/species-gbif-match";
import {isBreedSpeciesEntry} from "../src/lib/species-breed";
import {getPublishedSpeciesForContent} from "../src/lib/static-species-overlay";

const GBIF = "https://api.gbif.org/v1";
const AT_ONCE = 4;
const output = join(import.meta.dirname, "..", "src/data/species-gbif.json");
const matchesFlag = process.argv.indexOf("--matches");
const savedMatches = matchesFlag > 0 ? process.argv[matchesFlag + 1] : null;

async function ask<T>(url: string): Promise<T | null> {
    for (let attempt = 1; attempt <= 5; attempt++) {
        try {
            const response = await fetch(url, {headers: {Accept: "application/json"}, signal: AbortSignal.timeout(30_000)});
            if (response.ok) return await response.json() as T;
            if (response.status === 404) return null;
        } catch {
            // Try again below.
        }
        await new Promise((resolve) => setTimeout(resolve, 1000 * attempt));
    }
    throw new Error(`GBIF did not answer: ${url}`);
}

type GbifName = {
    usageKey?: number;
    acceptedUsageKey?: number;
    rank?: string;
    matchType?: string;
    status?: string;
    canonicalName?: string;
};

/** "Genus species" or "Genus species subspecies"; a note in brackets is not part of the name. */
function plainScientificName(name: string) {
    const plain = name.replace(/\(.*?\)/g, "").replace(/\s+/g, " ").trim();
    return /^[A-Z][a-z-]+( [a-z-]+){1,2}$/.test(plain) ? plain : null;
}

async function matchOf(slug: string, scientificName: string): Promise<GbifMatch | null> {
    const saved = savedMatches ? join(savedMatches, `${slug}.json`) : null;
    if (saved && existsSync(saved)) return (JSON.parse(readFileSync(saved, "utf8")) as {match: GbifMatch | null}).match;
    const found = await ask<GbifName>(`${GBIF}/species/match?kingdom=Animalia&name=${encodeURIComponent(scientificName)}`);
    return found ? {
        key: found.acceptedUsageKey ?? found.usageKey,
        rank: found.rank,
        type: found.matchType,
        status: found.status,
        name: found.canonicalName
    } : null;
}

const slugs = [...publishedSlugs.animals].sort();
const keys = new Map<string, number>();
const leftOut: string[] = [];

async function work(slug: string) {
    const entry = getPublishedSpeciesForContent(slug);
    const scientificName = entry ? plainScientificName(entry.analysis.scientificName) : null;
    if (!entry || !scientificName) {
        leftOut.push(`${slug} (no species name)`);
        return;
    }
    const match = await matchOf(slug, scientificName);
    if (match?.key && match.status?.endsWith("SYNONYM")) {
        match.acceptedName = (await ask<GbifName>(`${GBIF}/species/${match.key}`))?.canonicalName;
    }
    const key = sureGbifKey({
        scientificName,
        kind: entry.databaseSource?.identityKind,
        breed: isBreedSpeciesEntry(entry)
    }, match);
    if (key) keys.set(slug, key);
    else leftOut.push(`${slug} (${scientificName}: ${match?.type ?? "no match"} ${match?.name ?? ""}${match?.acceptedName ? ` > ${match.acceptedName}` : ""})`);
}

const queue = [...slugs];
await Promise.all(Array.from({length: AT_ONCE}, async () => {
    for (let slug = queue.shift(); slug; slug = queue.shift()) await work(slug);
}));

const lines = slugs.filter((slug) => keys.has(slug)).map((slug) => `${JSON.stringify(slug)}:${keys.get(slug)}`);
writeFileSync(output, `{\n${lines.join(",\n")}\n}\n`);
console.log(`${lines.length} of ${slugs.length} animals have a GBIF page; ${leftOut.length} left out`);
console.log(leftOut.sort().join("\n"));

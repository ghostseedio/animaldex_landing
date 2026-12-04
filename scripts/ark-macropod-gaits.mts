#!/usr/bin/env -S npx tsx
/**
 * How kangaroos, wallabies and their kin get about (lane SURFACES, resume14 item 2.2; PC-FEEL resume8 item 2, owner
 * 12-03 "signature movements": "Kangaroos and wallabies: slow pentapedal walk (tail as a fifth leg), switching to the
 * bounding hop at speed"), by genus and family from the stored taxonomy only. Deterministic rules, no AI calls. The
 * mover (`ark-control/species.ts`) and the scene (`locomotion/macropod.ts`) read it.
 *
 *   pentapedal  the large kangaroos and wallabies (genera Macropus, Osphranter and Notamacropus, which was part of
 *               Macropus until 2019): slow, they walk on five legs, the forelimbs and the tail planted while the hind
 *               legs swing forward together (Dawson & Taylor 1973, Nature 246:313: red kangaroos, 1 to 6 km/h; the
 *               tail propels and powers it, O'Connor et al. 2014, Biol. Lett. 10:20140381); faster they hop. "Employed
 *               almost exclusively by large species of the genera Macropus and Osphranter"; some smaller macropodines
 *               never walk on five legs (Dawson et al. 2015, Aust. J. Zool. 63:192).
 *   hop         every other kangaroo family member that hops (Macropodidae: pademelons, rock-wallabies, the quokka, tree
 *               kangaroos on the ground; Potoroidae: bettongs and potoroos): a slow quadrupedal bound, then the hop.
 *               (The musky rat-kangaroo, Hypsiprymnodontidae, bounds on all fours and never hops: none.)
 *
 * Input (read-only, local): a catalogue export with rows of species carrying `name`, `sci` and `family_name` (the
 * reproduction lane's `export.json`: `{rows: [{r: {species: [...]}}]}`), or a plain list of such rows. The slug is the
 * catalogue's own from the common name (lower case, apostrophes dropped, anything else to a hyphen).
 *
 *   npx tsx scripts/ark-macropod-gaits.mts <export.json>
 *
 * Output: `src/ark-scene/locomotion/macropod-gaits.json` ({about, species: {slug: gait}}) with the rule per species.
 */

import fs from "node:fs";
import path from "node:path";

type Row = {name?: string; sci?: string; family_name?: string | null};
const exportPath = process.argv[2];
if (!exportPath) {
    console.error("usage: ark-macropod-gaits.mts <export.json>");
    process.exit(1);
}
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const raw = JSON.parse(fs.readFileSync(exportPath, "utf8")) as unknown;
const rows: Row[] = Array.isArray(raw) ? (raw as Row[]) : ((raw as {rows: Array<{r: {species: Row[]}}>}).rows ?? []).flatMap((row) => row.r?.species ?? []);

const PENTAPEDAL_GENERA = new Set(["Macropus", "Osphranter", "Notamacropus"]);
const slugOf = (name: string) => name.toLowerCase().replace(/['’]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

const species: Record<string, "pentapedal" | "hop"> = {};
const why: Record<string, string> = {};
for (const row of rows) {
    if (!row.name || !row.sci) continue;
    const genus = row.sci.trim().split(/\s+/)[0];
    const family = row.family_name ?? "";
    if (family !== "Macropodidae" && family !== "Potoroidae") continue;
    const slug = slugOf(row.name);
    const gait = family === "Macropodidae" && PENTAPEDAL_GENERA.has(genus) ? "pentapedal" : "hop";
    species[slug] = gait;
    why[slug] = `${family}, ${row.sci}: ${gait === "pentapedal" ? "a large kangaroo or wallaby: five legs slow, hops fast" : "a slow bound on all fours, hops fast"}`;
}
const sorted = Object.fromEntries(Object.keys(species).sort().map((slug) => [slug, species[slug]]));
const out = {
    about: "Macropod gaits by genus and family from the stored taxonomy (scripts/ark-macropod-gaits.mts): pentapedal = Macropus, Osphranter, Notamacropus (Dawson & Taylor 1973; Dawson et al. 2015); hop = the other Macropodidae and the Potoroidae.",
    why: Object.fromEntries(Object.keys(why).sort().map((slug) => [slug, why[slug]])),
    species: sorted
};
const file = path.join(root, "src/ark-scene/locomotion/macropod-gaits.json");
fs.writeFileSync(file, `${JSON.stringify(out, null, 1)}\n`);
console.log(`${Object.keys(sorted).length} macropods -> ${path.relative(root, file)}`, sorted);

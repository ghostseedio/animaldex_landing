#!/usr/bin/env -S npx tsx
/**
 * `src/ark-scene/mouths.json`: where each Ark species' mouth is on its model, for eating (coordinator 70 for the owner,
 * 2026-12-04: "EATING MUST LOOK REAL ... we know where the mouth is on each rig"; `meal-mouth.ts`). Read from the talking
 * models' own mouth data (`assets/<slug>.talking.json`: the jaw's hinge, the mouth cavity's centre and radii, how far the
 * jaw opens), in the mesh's own space, which the Ark model shares (as the eyes in `animal-look.json`).
 *
 *   npx tsx scripts/ark-mouths.mts [build dir]
 *
 * Rows: [cavity x, y, z, cavity radius x, y, z (half its width, its height, its length), hinge x, y, z, open degrees],
 * to 4 decimals; only species with an Ark model (`ark/manifest.json`).
 */
import {existsSync, readFileSync, writeFileSync} from "node:fs";
import os from "node:os";
import {dirname, join, resolve} from "node:path";
import {fileURLToPath} from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const build = resolve(process.argv[2] ?? join(os.homedir(), "animaldex-talking-models"));
const read = <T>(path: string): T => JSON.parse(readFileSync(path, "utf8")) as T;
type Talking = {hinge?: number[]; cavity_center?: number[]; cavity_radii?: number[]; max_open_degrees?: number};

const models = read<{models: Record<string, string>}>(join(build, "ark", "manifest.json")).models;
const r4 = (v: number) => Math.round(v * 1e4) / 1e4;
const species: Record<string, number[]> = {};
let missing = 0;
for (const slug of Object.keys(models).sort()) {
    const file = join(build, "assets", `${slug}.talking.json`);
    const t = existsSync(file) ? read<Talking>(file) : null;
    if (!t?.cavity_center || !t.cavity_radii || !t.hinge) {
        missing++;
        continue;
    }
    species[slug] = [...t.cavity_center, ...t.cavity_radii, ...t.hinge, t.max_open_degrees ?? 20].map(r4);
}
// kinds whose talking model's mouth is off their Ark mesh (a talking model that faced the other way, a different
// pose or scale): the RIG-FIX mouth sweep's corrections, checked by eye (scripts/ark-mouths-overrides.json, 12-05)
const overrides = read<{species: Record<string, number[]>}>(join(root, "scripts", "ark-mouths-overrides.json")).species;
for (const [slug, row] of Object.entries(overrides)) {
    if (species[slug]) species[slug] = row;
}
const out = {
    about: "Each Ark species' mouth on its model (the talking model's mouth data, mesh space): [cavity x, y, z, radius x, y, z, hinge x, y, z, open degrees]. Built by scripts/ark-mouths.mts.",
    species
};
writeFileSync(join(root, "src/ark-scene/mouths.json"), JSON.stringify(out) + "\n");
console.log(`${Object.keys(species).length} species, ${missing} without mouth data`);

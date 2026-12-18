#!/usr/bin/env -S npx tsx
/**
 * The wild island's fire grid for the scene (lane ark-env-scene; ~/AnimalDex-work/ark-env/DESIGN.md §12, amendment B1): the
 * shared front module's `fireGridOf` (src/ark-scene/positions/wildfire.ts, a pinned copy of AnimalDex
 * `_shared/ark-positions/wildfire.ts`) over the v3 positions atlas's wild island (atlas-v3.json, the engine's own), run
 * length encoded (each 4 m cell's burnable band, -1 where nothing burns). The atlas is 5.4 MB and never ships to a page;
 * this is ~6 KB and loads with the scene. src/lib/ark-wildfire-scene.test.ts checks it is exactly the atlas's grid.
 *
 *   npx tsx scripts/ark-fire-grid.mts --out src/ark-scene/positions/fire-grid-v3.json
 */
import {readFileSync, writeFileSync} from "node:fs";
const {decodeAtlas} = await import("../src/ark-scene/positions/positions.ts");
const {fireGridOf, WILDFIRE_VERSION} = await import("../src/ark-scene/positions/wildfire.ts");

const at = process.argv.indexOf("--out");
const out = at > 0 ? process.argv[at + 1] : "src/ark-scene/positions/fire-grid-v3.json";
const atlas = decodeAtlas(JSON.parse(readFileSync("src/ark-scene/positions/atlas-v3.json", "utf8")));
const grid = fireGridOf(atlas.islands.wild as never);
if (!grid) throw new Error("atlas-v3.json's wild island has no habitat grid");
const runs: number[] = [];
for (let i = 0; i < grid.fuel.length; i++) {
    if (runs.length && runs[runs.length - 2] === grid.fuel[i]) runs[runs.length - 1]++;
    else runs.push(grid.fuel[i], 1);
}
writeFileSync(out, JSON.stringify({about: "The wild island's fire grid (scripts/ark-fire-grid.mts): fireGridOf over atlas-v3.json's wild island, run-length encoded as [band, count, ...] (band -1: nothing burns).", wildfireVersion: WILDFIRE_VERSION, x0: grid.x0, z0: grid.z0, cell: grid.cell, nx: grid.nx, nz: grid.nz, bands: grid.bands, runs}) + "\n");
console.log(out, grid.nx, grid.nz, runs.length / 2, "runs");

/**
 * The mouths table (`mouths.json`, `meal-mouth.ts`), read on the first meal drawn near. Here, the JSON's own dynamic
 * import (a chunk of its own on the /ark page). The embed's bundle has `mouths-data.embed.ts` in this module's place
 * (`scripts/build-ark-bundle.mjs` lazyData): its one-file bundle has no chunks, so the import would put the table
 * (194 KB) in the code every phone downloads first.
 */
export function loadMouthTable(): Promise<unknown> {
    return import("@/ark-scene/mouths.json");
}

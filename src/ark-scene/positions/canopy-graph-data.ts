/**
 * The canopy graph for a world (`canopy-range-scene.ts`, only once the range's switch is seen on). Here, the JSON's own
 * dynamic import (the /ark page's own chunk). The embed's bundle has `canopy-graph-data.embed.ts` in this module's
 * place (`scripts/build-ark-bundle.mjs`): its one-file bundle has no chunks, so the import put both graphs (3.3 MB,
 * 0.7 MB gzipped) in the code every phone downloads and parses first (PERF phone pass, 12-04).
 */
export function loadCanopyGraph(key: "v2" | "v3"): Promise<unknown> {
    return key === "v3" ? import("@/ark-scene/positions/canopy-graph-v3.json") : import("@/ark-scene/positions/canopy-graph.json");
}

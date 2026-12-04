/**
 * `canopy-graph-data.ts` in the embed's bundle (`scripts/build-ark-bundle.mjs`; the build copies both graphs beside it,
 * `public/ark/canopy-graph.json` and `canopy-graph-v3.json`): the world's graph read when the canopy range is on.
 */
import {fetchOk, readUntilIn} from "@/ark-scene/model-files";

export function loadCanopyGraph(key: "v2" | "v3"): Promise<unknown> {
    const url = key === "v3" ? `/ark/canopy-graph-v3.json?v=${process.env.ARK_CANOPY_GRAPH_V3_V ?? ""}` : `/ark/canopy-graph.json?v=${process.env.ARK_CANOPY_GRAPH_V ?? ""}`;
    return readUntilIn("canopy graph", async () => (await fetchOk(url)).json());
}

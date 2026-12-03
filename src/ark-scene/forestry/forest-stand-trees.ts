/**
 * The logging stands' trees from the world's own lists (lane SURFACES): what `asset-trees.ts` hands `ForestTrees` as it
 * draws the island (each decor, forest-fill and jungle tree the asset library places, not the falls' plunge pool's,
 * within a stand), for a reader that draws nothing (the server's terrain, `ark-control/forest.ts`). A tree whose crown
 * holds a perch (`perches`: where the animals aboard live or sleep up in a tree) is left standing, as `ForestTrees` keeps
 * it.
 */

import {forestFill, worldDecor} from "@/ark-scene/decor";
import {jungleTrees} from "@/ark-scene/islands/wild/jungle";
import {inPool} from "@/ark-scene/islands/wild/falls";
import {ASSETS, assetTreePlacement} from "@/ark-scene/tree-assets";
import {arkWildWorld, onArkWorld} from "@/ark-scene/world";
import type {StandTable} from "@/ark-scene/positions/forestry";
import {footRadius, trunkRadius} from "@/ark-scene/forestry/forest-trees";
import type {ForestTree} from "@/ark-control/forest";

type Candidate = ForestTree & {crown: number};
let built: {table: StandTable; trees: Candidate[]} | null = null;
onArkWorld(() => {
    built = null;
});

/** Every tree in a stand of `table`, as the renderer's override sees it, less those a perch keeps standing. */
export function forestStandTrees(table: StandTable, perches: ReadonlyArray<{x: number; z: number}> = []): ForestTree[] {
    if (!built || built.table !== table) {
        const trees: Candidate[] = [];
        for (const list of [worldDecor(), forestFill(), jungleTrees()] as ReadonlyArray<ReadonlyArray<{x: number; y: number; z: number}>>) {
            for (const item of list) {
                const placed = assetTreePlacement(item as never);
                if (!placed) continue;
                if (arkWildWorld() && inPool(item.x, item.z, 0.8)) continue;
                if (!table.stands.some((s) => (s.x - item.x) ** 2 + (s.z - item.z) ** 2 <= s.r * s.r)) continue;
                const buttress = ASSETS[placed.id]?.kind === "emergent";
                trees.push({x: item.x, y: item.y, z: item.z, radius: footRadius(placed.height, buttress), trunk: trunkRadius(placed.height), height: placed.height, buttress, root: {x: placed.x, y: placed.y, z: placed.z}, crown: placed.radius});
            }
        }
        built = {table, trees};
    }
    return built.trees.filter((t) => !perches.some((p) => (p.x - t.x) ** 2 + (p.z - t.z) ** 2 <= (t.crown + 0.5) ** 2));
}

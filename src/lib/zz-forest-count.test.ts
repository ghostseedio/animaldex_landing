import "@/lib/ark-world-v3-first";
import test from "node:test";
import stands from "@/ark-scene/positions/forest-stands.json";
import {loggingsAround, inStand, type StandTable} from "@/ark-scene/positions/forestry";
import {treeFate} from "@/ark-scene/forestry/forest-state";
import {worldDecor, forestFill} from "@/ark-scene/decor";
import {jungleTrees} from "@/ark-scene/islands/wild/jungle";
import {assetTreePlacement} from "@/ark-scene/tree-pick";

test("count", () => {
    const table = stands as unknown as StandTable;
    const trees: Array<{x: number; z: number; h: number}> = [];
    for (const list of [worldDecor(), forestFill(), jungleTrees()] as Array<Array<{x: number; z: number; kind: string}>>) {
        for (const item of list) {
            const p = assetTreePlacement(item as never);
            if (!p) continue;
            if (table.stands.some((s) => Math.hypot(s.x - item.x, s.z - item.z) <= s.r)) trees.push({x: item.x, z: item.z, h: p.height});
        }
    }
    console.log("stands", table.stands.length, "world", table.world, "v3 trees in stands", trees.length);
    const counts: Record<string, number> = {};
    let samples = 0;
    for (let day = 303; day < 303 + 24 * 10; day += 0.05) {
        samples++;
        const gs = loggingsAround(table, 303, day);
        for (const t of trees) {
            let g = null;
            for (const l of gs) if (inStand(l, t.x, t.z)) g = l;
            const f = g ? treeFate(g, t.x, t.z, day) : {state: "standing" as const};
            const k = f.state === "sapling" ? (f.growth >= 1 ? "grown" : "sapling") : f.state;
            counts[k] = (counts[k] ?? 0) + 1;
        }
    }
    for (const [k, v] of Object.entries(counts)) console.log(k, (v / samples).toFixed(2), "trees on average");
});

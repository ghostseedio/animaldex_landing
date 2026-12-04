/**
 * The seagrass beds (ARK-FOOD, resume18 item 1; app DECISIONS 593): every 2 m cell of the wild island's sea where
 * `reef.ts` seagrassBedAt says a meadow grows (tested at the cell's middle). The page draws its meadows on these cells
 * (reef.ts reefGrowth) and the engine sizes its `seagrass` food from them: the app keeps a byte-identical copy at
 * supabase/functions/_shared/ark-positions/seagrass-beds-v3.json. Run: ARK_WORLD=v3 npx tsx scripts/ark-seagrass-beds.mts
 */
import {writeFileSync} from "node:fs";
// (The reef first: its imports set the world up in the order the page loads them.)
import {seagrassBedAt, SEAGRASS_CELL} from "@/ark-scene/reef";
import {arkWorld} from "@/ark-scene/world";
import {WILD_HALF} from "@/ark-scene/islands/wild/frame";

const world = arkWorld();
if (world !== "v3") throw new Error(`ARK_WORLD=v3 (got ${world})`);
const g = Math.floor(WILD_HALF / SEAGRASS_CELL);
const cells: number[] = [];
for (let cz = -g; cz < g; cz++) for (let cx = -g; cx < g; cx++) if (seagrassBedAt((cx + 0.5) * SEAGRASS_CELL, (cz + 0.5) * SEAGRASS_CELL)) cells.push(cx, cz);
const out = {world, cell: SEAGRASS_CELL, about: "seagrass bed cells [cx, cz, ...]: the cell is x in [cx*cell, (cx+1)*cell), z likewise (reef.ts seagrassBedAt)", cells};
writeFileSync("src/ark-scene/seagrass-beds-v3.json", JSON.stringify(out) + "\n");
console.log(JSON.stringify({world, cells: cells.length / 2, m2: (cells.length / 2) * SEAGRASS_CELL ** 2}));

/**
 * ORDERS (lane orders-chat, 2026-12-18; docs: ~/AnimalDex-work/animal-commands/DESIGN.md §3, §9): the acts a kind can be
 * ordered to do from chat, as one compact data file the chat server reads. The chat edge (AnimalDex repo, Supabase
 * functions) cannot load this repo's `behavioursOf` (templates, blocks and four json tables), so this script writes
 * its answer for every kind: the ids of what the kind's own data says it does (`behavioursOf`: signature, play,
 * defence), whether it hunts (`huntsOf`) or courts (`courtsOf`), and whether its recipes hold a contest display.
 *
 * usage: npx tsx scripts/ark-order-acts.mts
 * Writes src/ark-control/order-acts.json, copied byte for byte to AnimalDex supabase/functions/_shared/ark-orders/
 * order-acts.json. src/lib/ark-order-acts.test.ts checks the file is what this script writes now (so a change in
 * behaviours.ts or its data fails CI until the file is regenerated) and its pinned hash (ORDER-ACTS-PIN.json); the
 * AnimalDex test checks the same hash. Change both together, in both repos.
 *
 * Row: "id:k,id:k,..." with k = s signature, p play (a "!" after it: only the young play), d defence, h hunt, c court,
 * x challenge (the recipes hold a contest display). Hunt, court and challenge are acts of their own, not recipe ids.
 */
import fs from "node:fs";
import path from "node:path";
import {buildOrderActs} from "../src/lib/ark-order-acts-build";

if (process.argv[1] && process.argv[1].endsWith("ark-order-acts.mts")) {
    const out = path.join(process.cwd(), "src/ark-control/order-acts.json");
    const data = buildOrderActs();
    fs.writeFileSync(out, JSON.stringify(data) + "\n");
    console.log(`order-acts: ${Object.keys(data.species).length} kinds, ${fs.statSync(out).size} bytes -> ${out}`);
}

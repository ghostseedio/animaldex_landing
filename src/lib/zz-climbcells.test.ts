import "@/lib/ark-world-v3-first";
import test from "node:test";
import {LazyTerrain, CELL} from "@/ark-control/terrain";
import {openIsland} from "@/ark-control/islands";
import {solidDistance} from "@/ark-control/solids";
test("climb cells", async () => {
    const source = await openIsland("wild", {code: "probe"});
    const t = new LazyTerrain(source, 1 << 20);
    let n = 0; const by: Record<string, number> = {};
    for (let i = 0; i < 400000 && n < 3000; i++) {
        const x = Math.round((Math.random() * 2 - 1) * source.half * 0.9) + 0.5, z = Math.round((Math.random() * 2 - 1) * source.half * 0.9) + 0.5;
        const c = t.cell(x, z); if (!c || !(c.flags & CELL.CLIMB) || c.depth > 0) continue;
        n++;
        let best = "none", d = 9;
        for (const s of t.solids!.near(x, z, 1.5)) { const e = solidDistance(s, x, z); if (e < d) { d = e; best = s.kind; } }
        const k = d <= 1.0 ? best : "nothing within 1 m";
        by[k] = (by[k] ?? 0) + 1;
    }
    console.log("climb cells", n, JSON.stringify(by));
});

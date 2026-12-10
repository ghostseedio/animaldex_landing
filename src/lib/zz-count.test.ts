import "@/lib/ark-world-v3-first";
import test from "node:test";
import {openIsland} from "@/ark-control/islands";
import {canopyPointsOf} from "@/ark-practice/canopy-points";
test("count", async () => {
    const source = await openIsland("wild", {code: "probe"});
    const s = source.sampler as any;
    const seen = new Set<string>(); const by: Record<string, number> = {}; const hosts = new Set<string>();
    const step = 16;
    const t0 = Date.now();
    for (let x = -source.half; x < source.half; x += step) for (let z = -source.half; z < source.half; z += step) {
        for (const p of canopyPointsOf(s, x + step / 2, z + step / 2, step * 0.75)) { if (seen.has(p.id)) continue; seen.add(p.id); by[p.tag!] = (by[p.tag!] ?? 0) + 1; hosts.add(p.host); }
    }
    console.log("half", source.half, "points", seen.size, JSON.stringify(by), "trees", hosts.size, "ms", Date.now() - t0);
});

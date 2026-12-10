import "@/lib/ark-world-v3-first";
import test from "node:test";
import {LazyTerrain} from "@/ark-control/terrain";
import {openIsland} from "@/ark-control/islands";
test("cost", async () => {
    const source = await openIsland("wild", {code: "probe"});
    const withT = new LazyTerrain(source, 1 << 21);
    const without = new LazyTerrain({...source, trees: undefined} as never, 1 << 21);
    const pts: number[] = [];
    let seed = 3; const r = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    // Half under trees (near a trunk), half anywhere.
    const trunks = (source.solids as any[]).filter((s) => s.kind === "trunk");
    for (let i = 0; i < 200000; i++) { if (i % 2) { const t = trunks[Math.floor(r() * trunks.length)]; pts.push(t.x + (r() - 0.5) * 6, t.z + (r() - 0.5) * 6); } else pts.push((r() * 2 - 1) * source.half * 0.9, (r() * 2 - 1) * source.half * 0.9); }
    for (const t of [without, withT]) for (let i = 0; i < pts.length; i += 2) t.cell(pts[i], pts[i + 1]); // warm the caches
    for (const [name, t] of [["without", without], ["with", withT]] as const) {
        const t0 = process.hrtime.bigint();
        for (let rep = 0; rep < 5; rep++) for (let i = 0; i < pts.length; i += 2) t.cell(pts[i], pts[i + 1]);
        const ns = Number(process.hrtime.bigint() - t0) / (5 * pts.length / 2);
        console.log(`cell() ${name} trees: ${ns.toFixed(0)} ns a call`);
    }
});

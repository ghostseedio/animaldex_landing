import "@/lib/ark-world-v3-first";
import test from "node:test";
import {openIsland} from "@/ark-control/islands";
import {LazyTerrain} from "@/ark-control/terrain";
test("tm4", {timeout: 600_000}, async () => {
    const t: any = new LazyTerrain(await openIsland("wild", {code: "test"}), 1 << 22);
    const x = 146.04, z = 96.45;
    for (const y of [12, 14, 18, 22, 26, 30]) { const r = t.rocks?.top(x, z, y); console.log("below", y, r ? JSON.stringify({y: r.y, id: r.id ?? r.place?.id}) : "-"); }
    const {drawnRockPlaces} = await import("@/ark-scene/collide/rock-surfaces");
    const near = drawnRockPlaces().map((p) => ({id: p.id, shape: p.shape, d: Math.hypot(p.m[12] - x, p.m[14] - z), y: p.m[13], sy: Math.hypot(p.m[4], p.m[5], p.m[6])})).sort((a, b) => a.d - b.d).slice(0, 6);
    for (const p of near) console.log(p.id, p.shape, "d", p.d.toFixed(1), "seat", p.y.toFixed(1), "yscale", p.sy.toFixed(2));
});

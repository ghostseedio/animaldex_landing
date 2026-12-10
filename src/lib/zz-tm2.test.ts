import "@/lib/ark-world-v3-first";
import test from "node:test";
import {openIsland} from "@/ark-control/islands";
import {LazyTerrain} from "@/ark-control/terrain";
test("tm2", {timeout: 600_000}, async () => {
    const t: any = new LazyTerrain(await openIsland("wild", {code: "test"}), 1 << 22);
    const {landformPieces} = await import("@/ark-scene/islands/wild/art/landforms");
    const {termiteMoundFootprints} = await import("@/ark-scene/props/areas");
    for (const [x, z] of [[146.04, 96.45], [220.76, 57.62], [67.17, 78.1], [72.7, 149.15], [82.08, 61.92]]) {
        const g = t.height(x, z);
        const top = t.rocks?.top(x, z, 40);
        const sol = (t.solids.touching(x, z, g, {radius: 0.1, height: 0.5}) as any[]).map((s) => s.id).slice(0, 3);
        const lf = landformPieces().map((p: any) => ({...p, d: Math.hypot(p.x - x, p.z - z)})).sort((a: any, b: any) => a.d - b.d)[0];
        console.log(x, z, "ground", g.toFixed(2), "rock top", top ? top.y.toFixed(2) : "-", "solids", sol.join(","), "nearest landform", lf.asset, lf.d.toFixed(1), "r", lf.radius.toFixed(1), "h", lf.height.toFixed(1));
    }
    console.log("mounds", termiteMoundFootprints().length);
});

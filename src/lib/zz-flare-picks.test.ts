import "@/lib/ark-world-v3-first";
import test from "node:test";
import {buildColliders, type CircleCollider} from "@/ark-scene/collide/colliders";
import {flareReach} from "@/ark-control/trunk-flare";
import {sampleGround} from "@/ark-scene/world";
test("picks", () => {
    const all = buildColliders(null).filter((c): c is CircleCollider => c.kind === "trunk" && c.shape === "circle" && !!c.cone?.flare).map((c) => c.cone!.flare!);
    for (const asset of ["kapok-a", "kapok-b", "emergent-b", "emergent-a"]) {
        const list = all.filter((f) => f.asset === asset).sort((a, b) => b.k - a.k).slice(0, 4);
        for (const f of list) {
            let slope = 0;
            for (let a = 0; a < 6.28; a += 0.5) slope = Math.max(slope, Math.abs(sampleGround(f.x + Math.cos(a) * flareReach(f), f.z + Math.sin(a) * flareReach(f)).height - f.y));
            console.log(asset, f.x.toFixed(1), f.z.toFixed(1), "y", f.y.toFixed(2), "k", f.k.toFixed(2), "reach", flareReach(f).toFixed(2), "slope", slope.toFixed(2));
        }
    }
});

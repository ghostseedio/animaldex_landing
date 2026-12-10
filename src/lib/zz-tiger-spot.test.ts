import "@/lib/ark-world-v3-first";
import test from "node:test";
import {LazyTerrain} from "@/ark-control/terrain";
import {openIsland} from "@/ark-control/islands";
import {abilitiesOf} from "@/ark-control/species";
import {practiceWildSource} from "@/ark-practice/terrain";
import {worldSampler} from "@/ark-scene/world-sampler";
import {solidDistance} from "@/ark-control/solids";
import {flareDistance} from "@/ark-control/trunk-flare";
test("spot", async () => {
    const island = await openIsland("wild", {code: "test"});
    const practice = new LazyTerrain(practiceWildSource(island.half, worldSampler()), 1 << 16);
    const a = abilitiesOf("sumatran-tiger");
    for (const [x, z, y] of [[-251.9, 16.66, 4.748], [-251.98, 16.66, 4.744]]) {
        for (const s of practice.solids!.near(x, z, 1)) {
            const fl = s.shape === "circle" && s.cone?.flare ? flareDistance(s.cone.flare, x, z, y) : NaN;
            if (s.kind === "trunk") console.log(JSON.stringify(s)); console.log(x, z, s.id, s.kind, "solid", solidDistance(s, x, z, y, a.height).toFixed(3), "flare", fl.toFixed(3), "r", a.radius, "h", a.height, "y0", s.y0, "y1", s.y1);
        }
        console.log("rocks", JSON.stringify(practice.rocks?.top(x, z, y + 0.05)));
    }
});
import {forestFill, worldDecor} from "@/ark-scene/decor";
import {jungleTrees} from "@/ark-scene/islands/wild/jungle";
import {assetTreePlacement} from "@/ark-scene/tree-assets";
import {hasFlare} from "@/ark-control/trunk-flare";
test("flares near", () => {
    const [x, z, y] = [-251.98, 16.66, 4.744];
    ([["decor", worldDecor()], ["fill", forestFill()], ["jungle", jungleTrees()]] as Array<[string, ReadonlyArray<Record<string, unknown>>]>).forEach(([name, list]) => list.forEach((item, i) => {
        const p = assetTreePlacement(item as never);
        if (p && hasFlare(p.id) && Math.hypot(p.x - x, p.z - z) < 8) console.log("FL", name, i, JSON.stringify(p), p.id, p.x.toFixed(2), p.z.toFixed(2), p.y.toFixed(2), "d", flareDistance({asset: p.id, x: p.x, y: p.y, z: p.z, rot: p.rotation, k: p.scale}, x, z, y).toFixed(3));
    }));
});

import "@/lib/ark-world-v3-first";
import test from "node:test";
import {writeFileSync} from "node:fs";
import {LazyTerrain, standingCell} from "@/ark-control/terrain";
import {openIsland} from "@/ark-control/islands";
import {abilitiesOf} from "@/ark-control/species";
import {NO_INPUT, startMover, stepMover} from "@/ark-control/movement";
import {practiceWildSource} from "@/ark-practice/terrain";
import {worldSampler} from "@/ark-scene/world-sampler";
import {forestFill, worldDecor} from "@/ark-scene/decor";
import {jungleTrees} from "@/ark-scene/islands/wild/jungle";
import {assetTreePlacement} from "@/ark-scene/tree-assets";
import {flareDistance, flareReach, hasFlare, type TrunkFlare} from "@/ark-control/trunk-flare";
test("track", async () => {
    const island = await openIsland("wild", {code: "test"});
    const practice = new LazyTerrain(practiceWildSource(island.half, worldSampler()), 1 << 16);
    const want = (process.env.TREES ?? "-251.6,18.7;-252.1,144.6").split(";").map((s) => s.split(",").map(Number));
    const trees: TrunkFlare[] = [];
    for (const list of [worldDecor(), forestFill(), jungleTrees()] as Array<ReadonlyArray<Record<string, unknown>>>) {
        for (const item of list) {
            const p = assetTreePlacement(item as never);
            if (p && hasFlare(p.id) && want.some(([x, z]) => Math.hypot(p.x - x, p.z - z) < 0.3)) trees.push({asset: p.id, x: p.x, y: p.y, z: p.z, rot: p.rotation, k: p.scale});
        }
    }
    const a = abilitiesOf("sumatran-tiger");
    const ctx = {a, facts: {id: "m", slug: "sumatran-tiger", zone: "rainforest", area: null, enclosure: null}, terrain: practice, sig: null};
    const out = trees.map((f) => {
        const runs = [];
        for (let k = 0; k < 8; k++) {
            const ang = (k / 8) * Math.PI * 2 + 0.2;
            const L = flareReach(f) + 4;
            const x0 = f.x + Math.cos(ang) * L, z0 = f.z + Math.sin(ang) * L;
            let s = startMover({x: x0, y: standingCell(practice, x0, z0, "ground", 99).ground, z: z0, yaw: 0, mode: "ground"}, ctx as never);
            const path: number[][] = [];
            let deepest = -Infinity;
            for (let i = 0; i < 60 * 6; i++) {
                s = stepMover(s, {...NO_INPUT, dirX: -Math.cos(ang), dirZ: -Math.sin(ang), amount: 1}, 1 / 60, ctx as never);
                if (i % 6 === 0) path.push([+s.x.toFixed(3), +s.y.toFixed(3), +s.z.toFixed(3)]);
                const pen = a.radius - flareDistance(f, s.x, s.z, s.y);
                if (process.env.TRACE && Number(process.env.TRACE) === k && f.asset === 'kapok-a' && pen > -0.01) console.log(`step ${i} ${s.mode} y ${s.y.toFixed(3)} pen ${pen.toFixed(3)} at ${s.x.toFixed(3)},${s.z.toFixed(3)}`);
                if (pen > deepest) { deepest = pen; (globalThis as any).__w = `${s.mode} y ${s.y.toFixed(2)} at ${s.x.toFixed(2)},${s.z.toFixed(2)} root ${f.y.toFixed(2)}`; }
            }
            path.push([s.x, s.y, s.z]);
            runs.push({k, path, deepest, where: (globalThis as any).__w});
        }
        return {f, radius: a.radius, runs};
    });
    writeFileSync(process.env.OUT ?? "/tmp/tigertrack.json", JSON.stringify(out));
    for (const t of out) for (const r of t.runs) console.log(t.f.asset, r.k, r.deepest.toFixed(3), r.where);
});

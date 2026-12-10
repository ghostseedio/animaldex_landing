import "@/lib/ark-world-v3-first";
import test from "node:test";
import {LazyTerrain, standingCell, type Terrain} from "@/ark-control/terrain";
import {openIsland} from "@/ark-control/islands";
import {abilitiesOf} from "@/ark-control/species";
import {NO_INPUT, startMover, stepMover} from "@/ark-control/movement";
import {practiceWildSource} from "@/ark-practice/terrain";
import {worldSampler} from "@/ark-scene/world-sampler";
import {forestFill, worldDecor} from "@/ark-scene/decor";
import {jungleTrees} from "@/ark-scene/islands/wild/jungle";
import {assetTreePlacement} from "@/ark-scene/tree-assets";
import {flareDistance, flareReach, hasFlare, type TrunkFlare} from "@/ark-control/trunk-flare";

test("probe", async () => {
    const island = await openIsland("wild", {code: "test"});
    const live = new LazyTerrain(island, 1 << 21);
    const practice = new LazyTerrain(practiceWildSource(island.half, worldSampler()), 1 << 16);
    const all: TrunkFlare[] = [];
    for (const list of [worldDecor(), forestFill(), jungleTrees()] as Array<ReadonlyArray<Record<string, unknown>>>) {
        for (const item of list) {
            const p = assetTreePlacement(item as never);
            if (p && hasFlare(p.id)) all.push({asset: p.id, x: p.x, y: p.y, z: p.z, rot: p.rotation, k: p.scale});
        }
    }
    const by: Record<string, number> = {};
    for (const f of all) by[f.asset] = (by[f.asset] ?? 0) + 1;
    console.log("flared trees", all.length, JSON.stringify(by));
    // Five: the most open of each kind.
    const room = (f: TrunkFlare) => Math.min(...all.filter((g) => g !== f).map((g) => Math.hypot(g.x - f.x, g.z - f.z) - flareReach(g) - flareReach(f)));
    const picks: TrunkFlare[] = [];
    for (const asset of ["emergent-a", "emergent-b", "kapok-a", "kapok-b", "mangrove-a"]) {
        const cands = all.filter((f) => f.asset === asset).map((f) => ({f, room: room(f)})).sort((a, b) => b.room - a.room);
        if (cands[0]) picks.push(cands[0].f);
    }
    for (const f of picks) console.log(f.asset, f.x.toFixed(1), f.z.toFixed(1), "y", f.y.toFixed(2), "k", f.k.toFixed(2), "reach", flareReach(f).toFixed(2));
    for (const [name, terrain] of [["live", live], ["practice", practice]] as Array<[string, Terrain]>) {
        for (const slug of ["sumatran-tiger", "white-tailed-deer", "wild-boar"]) {
            const a = abilitiesOf(slug);
            const facts = {id: "m", slug, zone: "rainforest" as const, area: null, enclosure: null};
            const ctx = {a, facts, terrain, sig: null};
            let worst = -Infinity;
            let where = "";
            for (const f of picks) {
                for (let k = 0; k < 8; k++) {
                    const ang = (k / 8) * Math.PI * 2 + 0.2;
                    const L = flareReach(f) + 4;
                    const x0 = f.x + Math.cos(ang) * L;
                    const z0 = f.z + Math.sin(ang) * L;
                    let s = startMover({x: x0, y: standingCell(terrain, x0, z0, "ground", 99).ground, z: z0, yaw: 0, mode: "ground"}, ctx as never);
                    for (let i = 0; i < 60 * 6; i++) {
                        s = stepMover(s, {...NO_INPUT, dirX: -Math.cos(ang), dirZ: -Math.sin(ang), amount: 1}, 1 / 60, ctx as never);
                        if (s.mode !== "ground") continue;
                        const d = flareDistance(f, s.x, s.z, s.y);
                        const pen = a.radius - d;
                        if (pen > worst) {
                            worst = pen;
                            where = `${f.asset} dir ${k} at ${s.x.toFixed(2)},${s.z.toFixed(2)} y ${s.y.toFixed(2)} mode ${s.mode}`;
                        }
                    }
                }
            }
            console.log(name, slug, "radius", a.radius, "worst pen", worst.toFixed(3), where);
        }
    }
});

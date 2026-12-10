import test from "node:test";
import {townColliderList} from "@/ark-scene/islands/town/colliders";
import {townTrees, townZooTrees} from "@/ark-scene/islands/town/trees";
import {townPlan} from "@/ark-scene/islands/town/plan";
import {zooLayout} from "@/ark-scene/islands/town/areas";
import {placedTrunk} from "@/ark-scene/tree-climb";
import {colliderDistance} from "@/ark-scene/collide/colliders";
const OPEN = ["aviaries-1", "aviaries-2", "bears_wolves-1", "childrens_farm-1", "hoofstock_paddocks-1", "hoofstock_paddocks-2", "safari_plains-1", "small_mammals-1", "zoo_waders-1", "zoo_wetland-1", "zoo_walkabout-1", "big_cats-3"];
const q = (xs: number[], p: number) => { const a = xs.slice().sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.floor(p * a.length))]; };
const cm = (v: number) => (v * 100).toFixed(1);
test("town trunk gaps", () => {
    const plan = townPlan();
    const list = townColliderList(OPEN, {x: 0, z: 0}).filter((c) => c.kind === "trunk") as any[];
    const gaps: number[] = []; let inWood = 0, air = 0, trees = 0;
    for (const t of [...townTrees(plan), ...townZooTrees(zooLayout(OPEN, plan), plan)]) {
        if (t.low) continue;
        const c = list.filter((k) => k.id === `town:tree-${t.seed}`).sort((a, b) => Math.hypot(a.cx - t.x, a.cz - t.z) - Math.hypot(b.cx - t.x, b.cz - t.z))[0]; const tr = placedTrunk(t.asset, {root: {x: t.x, y: t.y, z: t.z}, rotation: t.rotation, scale: t.scale});
        if (!c || !tr) continue; trees++;
        for (const h of [0.1, 0.5, 1.0, 1.5]) {
            const ax = tr.x + tr.lx * h, az = tr.z + tr.lz * h, r = tr.r0 + tr.taper * h;
            for (let k = 0; k < 16; k++) {
                const a = (k / 16) * Math.PI * 2, ux = Math.cos(a), uz = Math.sin(a);
                // Walk in along -u from 2 m out to where the collider stops a point (over a 1 cm span at this height).
                // (The drawn bark's point along u, against the collider: outside it by v, a body stops v in the wood; inside, v short of it.)
                const span = {lo: tr.y + h, hi: tr.y + h + 0.01};
                const g = -colliderDistance(c, ax + ux * r, az + uz * r, span); gaps.push(Math.abs(g)); if (g < -0.02) inWood++; if (g > 0.02) air++;
            }
        }
    }
    console.log(`town trunks ${trees}: |gap| median ${cm(q(gaps, .5))} p95 ${cm(q(gaps, .95))} max ${cm(q(gaps, 1))} cm; in the wood >2cm ${inWood}, air >2cm ${air} of ${gaps.length}`);
});

/**
 * Lane SURFACES (coordinator 70 for the owner, 2026-12-04: "town scenery solids drawn with no collider: add colliders"):
 * on world v3 the town's walkers have the drawn scenery that had no solid (`scenery-solids.ts`), and stand on the canal
 * walls' coping as drawn (`walk-sources.ts`), not on the bank's ground sloping into the bed under it.
 */
import "@/lib/ark-world-v3-first";
import assert from "node:assert/strict";
import test from "node:test";
import {LazyTerrain} from "@/ark-control/terrain";
import {islandSource} from "@/ark-control/islands";
import {launchEnclosures} from "@/ark-scene/islands/town/areas";
import {townWorldSampler} from "@/ark-scene/islands/town/sampler";
import {townColliderSet} from "@/ark-scene/islands/town/colliders";
import {townPlan} from "@/ark-scene/islands/town/plan";
import {bandstandAt} from "@/ark-scene/islands/town/scenery-solids";
import {canalCopingTris} from "@/ark-scene/islands/town/render/scenery";

test("the drawn scenery is solid to the walkers, and they stand on the canal's coping", async () => {
    const open = launchEnclosures();
    const source = await islandSource("town", townWorldSampler(open, {x: 0, z: 0}, townColliderSet(open, {x: 0, z: 0})), {open, code: "test"});
    const t = new LazyTerrain(source, 1 << 21);
    const ids = source.solids!.map((s) => s.id).filter((id) => id.startsWith("town:scenery:"));
    for (const want of ["xmas-ring", "bandstand", "zoo-gate-0:kiosk", "allotments", "rural-feeder-0", "show-jump-0", "safari-deck-0"]) assert.ok(ids.some((id) => id.includes(want)), `${want} is solid (${ids.length} scenery solids)`);
    // A fox at the bandstand's middle and at the Christmas tree's ring meets a solid.
    const body = {radius: 0.15, height: 0.4};
    for (const p of [bandstandAt(), townPlan().downtown!.tree]) assert.ok(t.solids!.touching(p.x, p.z, t.height(p.x, p.z), body).length > 0, `solid at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`);
    // The coping: in the middle of every 20th of its triangles, the walkers' ground is its top (or a bridge's deck over it).
    const tris = canalCopingTris();
    let n = 0;
    for (let i = 0; i < tris.length; i += 9 * 20) {
        const x = (tris[i] + tris[i + 3] + tris[i + 6]) / 3;
        const z = (tris[i + 2] + tris[i + 5] + tris[i + 8]) / 3;
        // (Its middle's height: the outfall's wing walls' coping slopes down the bank, lane SURFACES 12-05.)
        const y = (tris[i + 1] + tris[i + 4] + tris[i + 7]) / 3;
        assert.ok(t.height(x, z) > y - 0.01, `on the coping (or a bridge over it), never under it, at ${x.toFixed(1)}, ${z.toFixed(1)}: ${t.height(x, z).toFixed(2)} vs ${y.toFixed(2)}`);
        n++;
    }
    assert.ok(n > 20, `${n} coping points`);
});

/**
 * Lane SURFACES (coordinator 70, 2026-12-04: "town building collider tops off the drawn tops: match the drawn
 * roofs/tops"): on v3 the lighthouse is its Tripo mesh (`landmark-meshes.ts`), and the walkers read its top as drawn: a
 * flyer's floor 0.3 m over its lantern and its gallery (not the plan's 19 m box over all of it), a bird stands on them,
 * and inside the box where the slimmer tower is not drawn, nothing is over the deck or the water.
 */
import "@/lib/ark-world-v3-first";
import assert from "node:assert/strict";
import test from "node:test";
import {LazyTerrain, standingCell} from "@/ark-control/terrain";
import {islandSource} from "@/ark-control/islands";
import {townPlan} from "@/ark-scene/islands/town/plan";
import {launchEnclosures} from "@/ark-scene/islands/town/areas";
import {townWorldSampler} from "@/ark-scene/islands/town/sampler";
import {townColliderSet} from "@/ark-scene/islands/town/colliders";
import {townLandmarkTriangles} from "@/ark-scene/islands/town/landmark-meshes";

test("the lighthouse's top is its drawn lantern and gallery, for the walkers and the flyers", async () => {
    const open = launchEnclosures();
    const source = await islandSource("town", townWorldSampler(open, {x: 0, z: 0}, townColliderSet(open, {x: 0, z: 0})), {open, code: "test"});
    const t = new LazyTerrain(source, 1 << 21);
    const b = townPlan().buildings.find((q) => q.id === "lighthouse")!;
    const tris = townLandmarkTriangles(townPlan()).get("lighthouse")!;
    let drawnTop = -Infinity;
    for (let k = 1; k < tris.length; k += 3) drawnTop = Math.max(drawnTop, tris[k]);
    const box = source.solids!.find((s) => s.id === "town:lighthouse")!;
    const at = (dx: number) => ({x: b.at.x + dx, z: b.at.z});
    // The lantern's dome, the gallery, the box's corner where nothing is drawn over the deck.
    for (const [dx, what] of [[0, "lantern"], [1.5, "gallery"]] as const) {
        const {x, z} = at(dx);
        const roof = t.roofs!.top(x, z)!;
        assert.ok(roof !== null && roof < box.y1 - (dx ? 4 : 0.2) && roof <= drawnTop + 1e-3, `${what}: drawn roof ${roof} under the plan's ${box.y1}`);
        assert.ok(Math.abs(standingCell(t, x, z, "fly").cell!.floor! - (roof + 0.3)) < 1e-3, `${what}: a flyer's floor 0.3 m over it`);
        const stand = standingCell(t, x, z, "ground", roof);
        assert.ok(stand.cell?.onRoof && stand.ground === roof, `${what}: a bird stands on it`);
        assert.equal(t.solids!.topAt!(box, x, z), roof, `${what}: its collider's top there`);
    }
    const corner = standingCell(t, b.at.x + 2.4, b.at.z + 2.4, "fly").cell!;
    assert.ok(corner.floor! < 4, `the box's corner, nothing drawn over it: floor ${corner.floor}`);
});

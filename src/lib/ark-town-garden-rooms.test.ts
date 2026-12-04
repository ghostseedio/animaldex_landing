/**
 * Lane SURFACES (coordinator 70 for the owner, 2026-12-04: "invisible back-garden walls: colliders only where a
 * fence/wall/hedge is drawn"): a household's garden room and raised garden pond are drawn only when it keeps pets in
 * them, so on world v3 the town's walkers (server and page) have none of them, nor a blocked cell at their sites, and
 * the page adds the ones it draws (`drawn-homes.ts`).
 */
import "@/lib/ark-world-v3-first";
import assert from "node:assert/strict";
import test from "node:test";
import {CELL, LazyTerrain} from "@/ark-control/terrain";
import {islandSource} from "@/ark-control/islands";
import {homeSiteFootprints} from "@/ark-scene/islands/town/tanks";
import {launchEnclosures, townHouseholds} from "@/ark-scene/islands/town/areas";
import {townPlan} from "@/ark-scene/islands/town/plan";
import {townWorldSampler} from "@/ark-scene/islands/town/sampler";
import {townColliderSet} from "@/ark-scene/islands/town/colliders";
import {attachDrawnHomes, setDrawnHomes} from "@/ark-scene/islands/town/drawn-homes";

test("the walkers have no garden room but the ones the page draws", async () => {
    const open = launchEnclosures();
    const set = townColliderSet(open, {x: 0, z: 0});
    const source = await islandSource("town", townWorldSampler(open, {x: 0, z: 0}, set), {open, code: "test"});
    const t = new LazyTerrain(source, 1 << 21);
    const sites = homeSiteFootprints(townHouseholds(), townPlan());
    assert.ok(sites.length > 100, `${sites.length} sites`);
    assert.ok(set.list.some((c) => c.id.startsWith("town:garden-room:")), "the scene's colliders keep them (its acts)");
    assert.deepEqual(source.solids!.filter((s) => s.id.startsWith("town:garden-room:")).map((s) => s.id), [], "the island's walkers have none");
    const blocked = sites.filter((b) => (t.cell(b.x, b.z)!.flags & CELL.BLOCKED) !== 0).length;
    assert.equal(blocked, 0, `no site's middle is a blocked cell (${blocked} of ${sites.length})`);
    const body = {radius: 0.15, height: 0.3};
    const b = sites[0];
    const meets = () => t.solids!.touching(b.x, b.z, t.height(b.x, b.z), body).some((s) => s.id.startsWith("town:garden-room:"));
    attachDrawnHomes(t.solids);
    assert.equal(meets(), false, "nothing drawn: open");
    setDrawnHomes([b]);
    assert.equal(meets(), true, "drawn: solid");
    setDrawnHomes([]);
    assert.equal(meets(), false, "no longer drawn: open again");
    attachDrawnHomes(null);
});

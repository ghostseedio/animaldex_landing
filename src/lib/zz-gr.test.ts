import "@/lib/ark-world-v3-first";
import test from "node:test";
import {LazyTerrain, CELL} from "@/ark-control/terrain";
import {islandSource} from "@/ark-control/islands";
import {homeSiteFootprints} from "@/ark-scene/islands/town/tanks";
import {townHouseholds} from "@/ark-scene/islands/town/areas";
import {townPlan} from "@/ark-scene/islands/town/plan";
import {inBox} from "@/ark-scene/islands/town/geom";
test("gr", async () => {
    const {townWorldSampler} = await import("@/ark-scene/islands/town/sampler"); const {townColliderSet} = await import("@/ark-scene/islands/town/colliders"); const OPEN: string[] = (await import("@/ark-scene/islands/town/areas")).launchEnclosures();
    const set = townColliderSet(OPEN, {x: 0, z: 0});
    const source: any = await islandSource("town", townWorldSampler(OPEN, {x: 0, z: 0}, set), {open: OPEN, code: "probe"});
    const t: any = new LazyTerrain(source, 1 << 22);
    const sites = homeSiteFootprints(townHouseholds(), townPlan());
    let cells = 0, blocked = 0;
    for (const b of sites) for (let dx = -b.w / 2 + 0.25; dx < b.w / 2; dx += 0.5) for (let dz = -b.d / 2 + 0.25; dz < b.d / 2; dz += 0.5) {
        const c = Math.cos(b.rot), s = Math.sin(b.rot); const x = b.x + dx * c - dz * s, z = b.z + dx * s + dz * c;
        if (!inBox(b, x, z)) continue; cells++; const cell = t.cell(x, z); if (cell && cell.flags & CELL.BLOCKED) blocked++;
    }
    console.log(`sites ${sites.length}; scene colliders garden-room ${set.list.filter((c: any) => c.id.startsWith("town:garden-room:")).length}; walkers' solids garden-room ${source.solids.filter((s: any) => s.id.startsWith("town:garden-room:")).length}; points in sites ${cells}, in a blocked cell ${(100 * blocked / cells).toFixed(1)}%`);
});

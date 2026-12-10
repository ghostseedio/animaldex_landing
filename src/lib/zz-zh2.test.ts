import "@/lib/ark-world-v3-first";
import test from "node:test";
import {readFileSync} from "node:fs";
import {LazyTerrain} from "@/ark-control/terrain";
import {islandSource} from "@/ark-control/islands";
import {townHeight} from "@/ark-scene/islands/town/ground";
test("zh", async () => {
    const {townWorldSampler} = await import("@/ark-scene/islands/town/sampler"); const {townColliderSet} = await import("@/ark-scene/islands/town/colliders"); const OPEN: string[] = process.env.ALL ? (await import("@/ark-scene/islands/town/plan")).townPlan().zoo.slots.map((s: any) => s.id) : (await import("@/ark-scene/islands/town/areas")).launchEnclosures(); console.log("open", OPEN.slice(0, 4));
    const source: any = await islandSource("town", townWorldSampler(OPEN, {x: 0, z: 0}, townColliderSet(OPEN, {x: 0, z: 0})), {open: OPEN, code: "probe"});
    const t: any = new LazyTerrain(source, 1 << 22);
    const d = JSON.parse(readFileSync("/Users/lennybeadle/AnimalDex-work/surfaces/probe/sweep/town-dec4-sweep.json", "utf8"));
    for (const c of d.cases.filter((c: any) => c.label.includes("zoo-houses") && c.what === "drawn-no-collider")) {
        const x = c.x - 898, z = c.z + 372; const cell = t.cell(x, z); const g = t.height(x, z); const tile = townHeight(x, z);
        const sol = (t.solids.touching(x, z, g, {radius: 0.05, height: 0.5}) as any[]).map((s) => s.id).slice(0, 2);
        const rock = t.rocks?.top(x, z);
        console.log(`${c.x},${c.z} area ${c.area} h ${c.height}: walkers' ground ${g.toFixed(2)} tile ${tile.toFixed(2)} (raised ${(g - tile).toFixed(2)}) flags ${cell?.flags} pen ${cell?.pen ?? 0} depth ${cell?.depth?.toFixed(2)} rock ${rock ? rock.y.toFixed(2) : "-"} solids ${sol.join(",")}`);
    }
});

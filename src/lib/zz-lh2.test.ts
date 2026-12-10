import "@/lib/ark-world-v3-first";
import test from "node:test";
import {LazyTerrain, standingCell} from "@/ark-control/terrain";
import {islandSource} from "@/ark-control/islands";
import {townPlan} from "@/ark-scene/islands/town/plan";
test("lh", async () => {
    const {townWorldSampler} = await import("@/ark-scene/islands/town/sampler"); const {townColliderSet} = await import("@/ark-scene/islands/town/colliders"); const OPEN: string[] = (await import("@/ark-scene/islands/town/areas")).launchEnclosures();
    const source: any = await islandSource("town", townWorldSampler(OPEN, {x: 0, z: 0}, townColliderSet(OPEN, {x: 0, z: 0})), {open: OPEN, code: "probe"});
    const t: any = new LazyTerrain(source, 1 << 21);
    const b = townPlan().buildings.find((q) => q.id === "lighthouse")!;
    console.log("solids lighthouse:", source.solids.filter((s: any) => s.id.startsWith("town:lighthouse")).map((s: any) => s.id));
    console.log("places:", source.rocks.places.filter((p: any) => p.id.startsWith("landmark")).map((p: any) => p.id));
    for (const [dx, dz] of [[0, 0], [1.5, 0], [2.5, 0], [3.2, 0], [3.8, 0], [4.5, 0]]) {
        const x = b.at.x + dx, z = b.at.z + dz;
        const top = {y: t.roofs?.top(x, z) ?? NaN}; const c = t.cell(x, z);
        const g = t.height(x, z);
        const st = Number.isFinite(top.y) ? standingCell(t, x, z, "ground", top.y) : null; const fl = standingCell(t, x, z, "fly");
        console.log(dx, "ground", g.toFixed(2), "drawnTop", top?.y.toFixed(2), "cell flags", c?.flags, "floor", c?.floor?.toFixed(2), "stand", st?.cell?.onRoof, st?.ground?.toFixed(2), "flyFloor", fl.cell?.floor?.toFixed(2), "solidTop", t.solids.topAt(source.solids.find((s: any) => s.id === "town:lighthouse"), x, z)?.toFixed(2));
    }
});

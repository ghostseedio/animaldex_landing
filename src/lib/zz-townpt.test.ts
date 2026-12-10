import "@/lib/ark-world-v3-first";
import test from "node:test";
import {LazyTerrain, standingCell} from "@/ark-control/terrain";
import {islandSource} from "@/ark-control/islands";
import {launchEnclosures} from "@/ark-scene/islands/town/areas";
import {townWorldSampler} from "@/ark-scene/islands/town/sampler";
import {townColliderSet} from "@/ark-scene/islands/town/colliders";
test("pt", async () => {
    const OPEN = launchEnclosures();
    const source = await islandSource("town", townWorldSampler(OPEN, {x: 0, z: 0}, townColliderSet(OPEN, {x: 0, z: 0})), {open: OPEN, code: "test"});
    const t = new LazyTerrain(source, 1 << 20);
    const [x, z] = [7.45, -12.73];
    const c = t.cell(x, z)!;
    console.log(JSON.stringify({h: t.height(x, z), cell: {height: c.height, depth: c.depth, flags: c.flags, deck: c.deck, surface: c.surface, water: c.water}, st: standingCell(t, x, z, "ground", 2.96).ground, water: source.sampler.isWater?.(x, z), pool: source.poolAt?.(x, z), deckAt: source.deckAt?.(x, z)}));
});

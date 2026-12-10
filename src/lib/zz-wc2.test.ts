import "@/lib/ark-world-v3-first";
import test from "node:test";
test("p", async () => {
    const {LazyTerrain, standingCell} = await import("@/ark-control/terrain");
    const {islandSource} = await import("@/ark-control/islands");
    const {launchEnclosures} = await import("@/ark-scene/islands/town/areas");
    const {townWorldSampler} = await import("@/ark-scene/islands/town/sampler");
    const {townColliderSet} = await import("@/ark-scene/islands/town/colliders");
    const open = launchEnclosures();
    const source = await islandSource("town", townWorldSampler(open, {x: 0, z: 0}, townColliderSet(open, {x: 0, z: 0})), {open, code: "test"});
    const t = new LazyTerrain(source, 1 << 21);
    for (let x = 73.5; x <= 76.6; x += 0.1) console.log(x.toFixed(2), t.height(x, -120.83).toFixed(3), t.bedHeight!(x, -120.83).toFixed(3), standingCell(t, x, -120.83, "ground", 2.76).ground.toFixed(3));
});

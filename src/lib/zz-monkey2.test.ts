import "@/lib/ark-world-v3-first";
import test from "node:test";
test("m", async () => {
    const {LazyTerrain, standingCell} = await import("@/ark-control/terrain");
    const {islandSource} = await import("@/ark-control/islands");
    const {launchEnclosures, zooLayout} = await import("@/ark-scene/islands/town/areas");
    const {zooHouseFrame} = await import("@/ark-scene/islands/town/tanks");
    const {townWorldSampler} = await import("@/ark-scene/islands/town/sampler");
    const {townColliderSet} = await import("@/ark-scene/islands/town/colliders");
    const {sampleTownGround} = await import("@/ark-scene/islands/town/ground");
    const {townWaterSurface} = await import("@/ark-scene/islands/town/drawn-ground");
    const {local} = await import("@/ark-scene/islands/town/geom");
    const open = [...launchEnclosures()].sort();
    const t = new LazyTerrain(await islandSource("town", townWorldSampler(open, {x: 0, z: 0}, townColliderSet(open, {x: 0, z: 0})), {open, code: "test"}), 1 << 21);
    const e = zooLayout(open).enclosures.find((q) => q.id === "primate_house-2")!;
    const f = zooHouseFrame(e);
    const lines: string[] = [];
    for (let v = -0.5; v <= 0.5001; v += 0.05) {
        let row = "";
        for (let u = -0.5; u <= 0.5001; u += 0.05) {
            const p = local(f.inner, u * f.inner.w, v * f.inner.d);
            const st = standingCell(t, p.x, p.z, "ground", 99);
            const c = st.cell!;
            row += c.depth > 0 ? "~" : Math.abs(st.ground - f.floor) < 0.02 ? "." : st.ground < f.floor ? "v" : "^";
        }
        lines.push(row);
    }
    console.log("\n" + lines.join("\n"));
    const p = local(f.inner, 0.3 * f.inner.w, 0.3 * f.inner.d);
    const st = standingCell(t, p.x, p.z, "ground", 99);
    console.log("pt", p, "cell", JSON.stringify(st.cell).slice(0, 400), "sample", JSON.stringify(sampleTownGround(p.x, p.z)), "ws", townWaterSurface(p.x, p.z), "pools", JSON.stringify((t as any).source?.pools?.at?.(p.x, p.z) ?? null));
});

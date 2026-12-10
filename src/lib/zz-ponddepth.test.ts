import test from "node:test";
test("p", async () => {
    const {townPlan, CANAL_LEVEL} = await import("@/ark-scene/islands/town/plan");
    const {townHeight} = await import("@/ark-scene/islands/town/ground");
    const {outfallWater} = await import("@/ark-scene/islands/town/render/scenery");
    const {centroid} = await import("@/ark-scene/islands/town/geom");
    const w = townPlan().waters.find((q) => q.kind === "millpond")!;
    const c = centroid(w.poly);
    console.log("centre", c, "depth", (CANAL_LEVEL - townHeight(c.x, c.z)).toFixed(2));
    const m = outfallWater(w.poly)!;
    console.log("mouth", m.map((p) => `${p.x.toFixed(1)},${p.z.toFixed(1)}:${(CANAL_LEVEL - townHeight(p.x, p.z)).toFixed(2)}`).join(" "));
    for (let t = 0; t <= 1.0001; t += 0.1) { const x = m[0].x + (c.x - m[0].x) * t, z = m[0].z + (c.z - m[0].z) * t; console.log(t.toFixed(1), (CANAL_LEVEL - townHeight(x, z)).toFixed(2)); }
});

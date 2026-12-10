import "@/lib/ark-world-v3-first";
import test from "node:test";
test("pt3", async () => {
    const {townPlan} = await import("@/ark-scene/islands/town/plan");
    const {buildingSolid} = await import("@/ark-scene/islands/town/roof-perch");
    for (const [id, x, z] of JSON.parse(process.env.PTS!)) {
        const b = townPlan().buildings.find((q) => q.id === id)!;
        const c = Math.cos(b.at.rot), s = Math.sin(b.at.rot); const dx = x - b.at.x, dz = z - b.at.z;
        const pos = buildingSolid(b); let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
        for (let k = 0; k < pos.length; k += 3) { const lx = (pos[k] - b.at.x) * c + (pos[k + 2] - b.at.z) * s, lz = -(pos[k] - b.at.x) * s + (pos[k + 2] - b.at.z) * c; x0 = Math.min(x0, lx); x1 = Math.max(x1, lx); z0 = Math.min(z0, lz); z1 = Math.max(z1, lz); }
        console.log(id, "local", (dx * c + dz * s).toFixed(2), (-dx * s + dz * c).toFixed(2), "half", (b.at.w / 2).toFixed(2), (b.at.d / 2).toFixed(2), "drawn extent", x0.toFixed(2), x1.toFixed(2), z0.toFixed(2), z1.toFixed(2));
    }
});

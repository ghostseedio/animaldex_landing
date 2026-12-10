import "@/lib/ark-world-v3-first";
import test from "node:test";
test("pt", async () => {
    const {townPlan} = await import("@/ark-scene/islands/town/plan");
    const {buildingSolid} = await import("@/ark-scene/islands/town/roof-perch");
    const {roofMesh, meshTop} = await import("@/ark-control/roofs");
    const pts = JSON.parse(process.env.PTS!);
    for (const [x, z] of pts) {
        for (const b of townPlan().buildings) {
            if (Math.hypot(b.at.x - x, b.at.z - z) > 25) continue;
            const m = roofMesh({id: b.id, x: b.at.x, z: b.at.z, w: b.at.w, d: b.at.d, rot: b.at.rot}, buildingSolid(b));
            const h = meshTop(m, x, z);
            if (h !== null) console.log(x, z, b.id, b.kind, b.roof, h.toFixed(3), "box", b.at.x.toFixed(1), b.at.z.toFixed(1), b.at.w, b.at.d);
        }
    }
});

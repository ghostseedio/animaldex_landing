import "@/lib/ark-world-v3-first";
import test from "node:test";
test("count", async () => {
    const {townPlan} = await import("@/ark-scene/islands/town/plan");
    const {buildingSolid} = await import("@/ark-scene/islands/town/roof-perch");
    const {rasterRoof} = await import("@/ark-control/roofs");
    let all = 0, up = 0, high = 0, gridCells = 0, n = 0; const t0 = Date.now();
    for (const b of townPlan().buildings) {
        n++;
        const pos = buildingSolid(b);
        gridCells += rasterRoof({id: b.id, x: b.at.x, z: b.at.z, w: b.at.w, d: b.at.d, rot: b.at.rot}, pos).cm.length;
        let minY = Infinity; for (let i = 1; i < pos.length; i += 3) minY = Math.min(minY, pos[i]);
        for (let i = 0; i + 8 < pos.length; i += 9) {
            all++;
            const ux = pos[i + 3] - pos[i], uz = pos[i + 5] - pos[i + 2], vx = pos[i + 6] - pos[i], vz = pos[i + 8] - pos[i + 2];
            const ny = uz * vx - ux * vz;
            if (Math.abs(ny) < 1e-9) continue; up++;
            if (Math.max(pos[i + 1], pos[i + 4], pos[i + 7]) > minY + 1) high++;
        }
    }
    console.log({n, all, projected: up, projectedHigh: high, gridCells, ms: Date.now() - t0});
});

import "@/lib/ark-world-v3-first";
import test from "node:test";
test("pt4", async () => {
    const {townPlan} = await import("@/ark-scene/islands/town/plan");
    const {buildingSolid} = await import("@/ark-scene/islands/town/roof-perch");
    const {roofMesh, meshTop} = await import("@/ark-control/roofs");
    const [x, z] = JSON.parse(process.env.PT!);
    for (const b of townPlan().buildings) {
        if (Math.hypot(b.at.x - x, b.at.z - z) > 30) continue;
        const pos = buildingSolid(b);
        for (let i = 0; i + 8 < pos.length; i += 9) {
            const ax = pos[i], az = pos[i + 2], bx = pos[i + 3], bz = pos[i + 5], cx = pos[i + 6], cz = pos[i + 8];
            const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (Math.abs(d) < 1e-9) continue;
            const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d, v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d, w = 1 - u - v;
            if (u < -1e-6 || v < -1e-6 || w < -1e-6) continue;
            console.log(b.id, "tri", i / 9, "y", (u * pos[i + 1] + v * pos[i + 4] + w * pos[i + 7]).toFixed(3), "uvw", u.toFixed(4), v.toFixed(4), w.toFixed(4), "ys", pos[i + 1].toFixed(2), pos[i + 4].toFixed(2), pos[i + 7].toFixed(2));
        }
        const m = roofMesh({id: b.id, x: b.at.x, z: b.at.z, w: b.at.w, d: b.at.d, rot: b.at.rot}, pos);
        console.log(b.id, "meshTop", meshTop(m, x, z), "rot", b.at.rot, "box", b.at.x, b.at.z, b.at.w, b.at.d);
    }
});

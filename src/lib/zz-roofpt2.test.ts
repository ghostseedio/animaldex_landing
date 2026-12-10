import "@/lib/ark-world-v3-first";
import test from "node:test";
test("pt2", async () => {
    const {townPlan} = await import("@/ark-scene/islands/town/plan");
    const {buildingSolid} = await import("@/ark-scene/islands/town/roof-perch");
    const b = townPlan().buildings.find((q) => q.id === "house-1")!;
    const pos = buildingSolid(b);
    const x = 87.12, z = -125.42;
    let foot = Infinity; for (let k = 1; k < pos.length; k += 3) foot = Math.min(foot, pos[k]);
    for (let i = 0; i + 8 < pos.length; i += 9) {
        const ax = pos[i], az = pos[i + 2], bx = pos[i + 3], bz = pos[i + 5], cx = pos[i + 6], cz = pos[i + 8];
        const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (Math.abs(d) < 1e-9) continue;
        const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d, v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d, w = 1 - u - v;
        if (u < -1e-6 || v < -1e-6 || w < -1e-6) continue;
        console.log("tri", i / 9, "y", (u * pos[i + 1] + v * pos[i + 4] + w * pos[i + 7]).toFixed(3), "ys", pos[i + 1].toFixed(2), pos[i + 4].toFixed(2), pos[i + 7].toFixed(2), "d", d.toExponential(2), "foot", foot.toFixed(2), [ax, az, bx, bz, cx, cz].map((q) => q.toFixed(2)).join(","));
    }
});

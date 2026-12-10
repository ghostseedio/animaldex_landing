import "@/lib/ark-world-v3-first";
import test from "node:test";
test("tm", async () => {
    const {termiteMoundFootprints} = await import("@/ark-scene/props/areas");
    const m = termiteMoundFootprints();
    const pts = [[146.04, 96.45], [220.76, 57.62], [67.17, 78.1], [72.7, 149.15], [82.08, 61.92]];
    for (const [x, z] of pts) {
        const near = m.map((f) => ({...f, d: Math.hypot(f.x - x, f.z - z)})).sort((a, b) => a.d - b.d).slice(0, 2);
        console.log(x, z, near.map((f) => `d ${f.d.toFixed(2)} r ${f.radius.toFixed(2)} top ${f.top.toFixed(2)} always ${f.always} at ${f.x.toFixed(1)},${f.z.toFixed(1)}`).join(" | "));
    }
    console.log("count", m.length, "max r", Math.max(...m.map((f) => f.radius)).toFixed(2));
});

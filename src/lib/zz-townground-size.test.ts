import "@/lib/ark-world-v3-first";
import test from "node:test";
test("size", async () => {
    const {launchEnclosures} = await import("@/ark-scene/islands/town/areas");
    const {townSurfacesFor} = await import("@/ark-scene/islands/town/validate-animals");
    const {TOWN_HALF, TOWN_SEGMENTS} = await import("@/ark-scene/islands/town/plan");
    const t0 = performance.now();
    const s = townSurfacesFor(launchEnclosures(), []);
    console.log("walk tris", s.count, "floats", s.tris.length, "bytes", s.tris.byteLength, "items", s.items.length, "ms", Math.round(performance.now() - t0), "TOWN_HALF", TOWN_HALF, "SEG", TOWN_SEGMENTS);
    let minY = Infinity, maxY = -Infinity; for (let i = 1; i < s.tris.length; i += 3) { minY = Math.min(minY, s.tris[i]); maxY = Math.max(maxY, s.tris[i]); }
    console.log("y range", minY, maxY);
});

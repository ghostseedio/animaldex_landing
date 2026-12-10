import test from "node:test";
test("probe", async () => {
    const {buildScenery} = await import("@/ark-scene/islands/town/render/scenery");
    const {townChunkOf} = await import("@/ark-scene/islands/town/chunks");
    const {spreadPt} = await import("@/ark-scene/islands/town/spread");
    const stones = buildScenery().stones!;
    const spot = spreadPt({x: -38.1, z: -73.47});
    console.log("spot", spot, townChunkOf(spot.x, spot.z));
    // all stones' tris near the spot across chunks
    const out: string[] = [];
    for (const [c, g] of stones) {
        const p = g.pos;
        for (let i = 0; i < p.length; i += 9) {
            const cx = (p[i] + p[i + 3] + p[i + 6]) / 3, cz = (p[i + 2] + p[i + 5] + p[i + 8]) / 3;
            const d = Math.hypot(cx - spot.x, cz - spot.z);
            if (d < 2.5) out.push(`${c} ${cx.toFixed(2)},${cz.toFixed(2)} y${Math.max(p[i + 1], p[i + 4], p[i + 7]).toFixed(2)} d${d.toFixed(2)}`);
        }
    }
    console.log(out.slice(0, 60).join("\n"), out.length);
});

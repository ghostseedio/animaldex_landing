import test from "node:test";
test("tm3", async () => {
    const {moundMesh, MOUND_MEASURES} = await import("@/ark-scene/mound-shapes");
    for (const kind of ["old", "slumped", "cathedral", "dome", "blade"] as const) for (const level of [1] as const) {
        const t0 = performance.now(); const m = moundMesh(kind, 0, level); console.log(kind, level, "variants", MOUND_MEASURES[kind].variants, "tris", m.triangles, (performance.now() - t0).toFixed(0), "ms", "h", MOUND_MEASURES[kind].height, "foot", MOUND_MEASURES[kind].foot);
    }
});

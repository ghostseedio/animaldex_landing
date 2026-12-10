import "@/lib/ark-world-v3-first";
(async () => {
    const {LazyTerrain, standingCell, rockStandAt, rockTopAt} = await import("@/ark-control/terrain") as any;
    const {openIsland} = await import("@/ark-control/islands");
    const {drawnColumnPlaces} = await import("@/ark-scene/collide/rock-surfaces");
    const server = new LazyTerrain(await openIsland("wild", {code: "test"}), 1 << 21);
    const cols = drawnColumnPlaces().filter((p: any) => !p.shape.startsWith("talus:"));
    for (const p of cols.slice(2, 4)) {
        const x = p.m[12], z = p.m[14];
        for (const d of [0, 0.5, 1.5, 3]) {
            const top = server.rocks.top(x, z + d);
            const g = server.height(x, z + d);
            const flat = rockTopAt?.(server, x, z + d, g, Infinity);
            const st = standingCell(server, x, z + d, "ground", top.y + 0.1);
            const st2 = standingCell(server, x, z + d, "ground", top.y + 3);
            console.log(p.id, d, "drawn", top.y.toFixed(3), "flat", flat?.y1?.toFixed?.(3), "stand@+0.1", st.ground.toFixed(3), "stand@+3", st2.ground.toFixed(3));
        }
    }
})();

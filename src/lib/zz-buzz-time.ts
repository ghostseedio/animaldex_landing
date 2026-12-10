import "@/lib/ark-world-v3-first";
(async () => {
    const t0 = Date.now();
    const {LazyTerrain} = await import("@/ark-control/terrain");
    const {openIsland} = await import("@/ark-control/islands");
    const {abilitiesOf} = await import("@/ark-control/species");
    const {NO_INPUT, startMover, stepMover} = await import("@/ark-control/movement");
    const {drawnColumnPlaces} = await import("@/ark-scene/collide/rock-surfaces");
    const server = new LazyTerrain(await openIsland("wild", {code: "test"}), 1 << 21);
    console.log("open", Date.now() - t0);
    const a = abilitiesOf("common-buzzard");
    const facts = {id: "a", slug: "common-buzzard", zone: "desert" as const, area: null, enclosure: null};
    const cols = drawnColumnPlaces().filter((p) => !p.shape.startsWith("talus:"));
    console.log("columns", cols.length);
    for (const smooth of [true, false]) for (const p of cols.slice(0, 6)) {
        const t1 = Date.now();
        const x = p.m[12], z = p.m[14];
        const top = server.rocks!.top(x, z);
        if (!top) { console.log(p.id, "no top"); continue; }
        const ctx = {a, facts, terrain: server, sig: null, smooth};
        let s = startMover({x, y: top.y + 6, z, yaw: 0, mode: "air"}, ctx);
        let i = 0;
        for (; i < 900 && s.mode === "air"; i++) s = stepMover(s, {...NO_INPUT, land: true}, 1 / 60, ctx);
        console.log(p.id, smooth, s.mode, s.y.toFixed(2), top.y.toFixed(2), "steps", i, "ms", Date.now() - t1);
    }
})();

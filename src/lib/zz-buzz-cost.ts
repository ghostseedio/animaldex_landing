import "@/lib/ark-world-v3-first";
(async () => {
    const {LazyTerrain} = await import("@/ark-control/terrain");
    const {openIsland} = await import("@/ark-control/islands");
    const {abilitiesOf} = await import("@/ark-control/species");
    const {NO_INPUT, startMover, stepMover} = await import("@/ark-control/movement");
    const server = new LazyTerrain(await openIsland("wild", {code: "test"}), 1 << 21);
    const a = abilitiesOf("common-buzzard");
    const facts = {id: "a", slug: "common-buzzard", zone: "desert" as const, area: null, enclosure: null};
    for (const [name, x, z, y] of [["open", 60, 60, 25], ["butte", 120, 110, 60], ["sea", 300, 200, 20]] as const) {
        const ctx = {a, facts, terrain: server, sig: null, smooth: true};
        let s = startMover({x, y, z, yaw: 0.3, mode: "air"}, ctx);
        for (let i = 0; i < 60; i++) s = stepMover(s, {...NO_INPUT, dirX: 0.3, dirZ: 1, amount: 1}, 1 / 60, ctx);
        const t = performance.now();
        for (let i = 0; i < 600; i++) s = stepMover(s, {...NO_INPUT, dirX: 0.3, dirZ: 1, amount: 1}, 1 / 60, ctx);
        console.log(name, ((performance.now() - t) / 600).toFixed(3), "ms/step", s.mode, s.y.toFixed(1));
    }
})();

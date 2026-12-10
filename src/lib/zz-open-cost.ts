// Probe (never commit): the town control-open path's main-thread time, as the page's ControlWorld.open runs it.
import "@/lib/ark-world-v3-first";
(async () => {
    const {launchEnclosures} = await import("@/ark-scene/islands/town/areas");
    const {townWorldSampler} = await import("@/ark-scene/islands/town/sampler");
    const {townColliderSet} = await import("@/ark-scene/islands/town/colliders");
    const OPEN = launchEnclosures();
    const centre = {x: 686.4, z: -284.3};
    // (The page has these already: the scene's sampler and colliders, and, with the worker, its build.)
    const sampler = townWorldSampler(OPEN, centre, townColliderSet(OPEN, centre));
    const {townBuildData} = await import("@/ark-scene/islands/town/render/index");
    const built = townBuildData(OPEN);
    if (process.env.PRIME === "1") {
        const w = await import("@/ark-scene/islands/town/walk-sources");
        w.primeTownControlWalk(OPEN, w.townControlWalkTris(built, OPEN));
    }
    const {islandSource} = await import("@/ark-control/islands");
    const {LazyTerrain} = await import("@/ark-control/terrain");
    const t0 = performance.now();
    const source = await islandSource("town", sampler, {open: OPEN, code: "probe"});
    const t1 = performance.now();
    const t = new LazyTerrain(source, 1 << 20);
    t.cell(10, 10); t.height(10, 10);
    const t2 = performance.now();
    console.log(`open ${(t1 - t0).toFixed(0)} ms, terrain + first cell ${(t2 - t1).toFixed(0)} ms, total ${(t2 - t0).toFixed(0)} ms`);
})();

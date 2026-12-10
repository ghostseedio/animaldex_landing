// Probe (never commit): the town control-open path in a browser, as the page's ControlWorld.open runs it.
(globalThis as {__ARK_WORLD__?: string}).__ARK_WORLD__ = "v3";
const out = globalThis as unknown as {__done?: boolean; __result?: string};
(async () => {
    const prime = new URLSearchParams(location.search).get("prime") === "1";
    const {launchEnclosures} = await import("@/ark-scene/islands/town/areas");
    const {townWorldSampler} = await import("@/ark-scene/islands/town/sampler");
    const {townColliderSet} = await import("@/ark-scene/islands/town/colliders");
    const OPEN = launchEnclosures();
    const centre = {x: 686.4, z: -284.3};
    const sampler = townWorldSampler(OPEN, centre, townColliderSet(OPEN, centre));
    const {townBuildData} = await import("@/ark-scene/islands/town/render/index");
    const built = townBuildData(OPEN);
    if (prime) {
        // @ts-ignore (absent before the fix)
        const w = await import("@/ark-scene/islands/town/walk-sources");
        w.primeTownControlWalk(OPEN, w.townControlWalkTris(built, OPEN));
    }
    const {islandSource} = await import("@/ark-control/islands");
    const {LazyTerrain} = await import("@/ark-control/terrain");
    const t0 = performance.now();
    const source = await islandSource("town", sampler, {open: OPEN, code: "probe"});
    const t = new LazyTerrain(source, 1 << 20);
    t.cell(10, 10);
    t.height(10, 10);
    const t1 = performance.now();
    out.__result = `${(t1 - t0).toFixed(0)}`;
    out.__done = true;
})().catch((e) => {
    out.__result = "error " + String(e && (e as Error).stack || e);
    out.__done = true;
});

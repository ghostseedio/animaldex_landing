// Probe (never commit): the town prebuild worker hands the walkers' triangles over and the page primes them.
(globalThis as {__ARK_WORLD__?: string}).__ARK_WORLD__ = "v3";
const out = globalThis as unknown as {__done?: boolean; __result?: string};
(async () => {
    const {launchEnclosures} = await import("@/ark-scene/islands/town/areas");
    const {startTown} = await import("@/ark-scene/islands/town/prebuild");
    const {primedTownControlWalk} = await import("@/ark-scene/islands/town/walk-sources");
    const OPEN = launchEnclosures();
    const p = await startTown({animals: [], origin: {x: 686.4, z: -284.3}, open: OPEN}, {workerUrl: "./worker-after.js"}).collect();
    const tris = primedTownControlWalk(OPEN);
    out.__result = `where ${p.where}, worker ${p.worker?.ms} ms, walkTops step ${p.worker?.steps.walkTops} ms, scenery ${p.worker?.steps.scenery} ms, primed ${tris ? tris.length / 9 : "none"} triangles`;
    out.__done = true;
})().catch((e) => { out.__result = "error " + String((e as Error)?.stack ?? e); out.__done = true; });

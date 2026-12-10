import "@/lib/ark-world-v3-first";
(async () => {
    const {launchEnclosures, zooLayout} = await import("@/ark-scene/islands/town/areas");
    const {townPlan} = await import("@/ark-scene/islands/town/plan");
    const {buildScenery, buildZooScenery} = await import("@/ark-scene/islands/town/render/scenery");
    const {townWalkSurfaces} = await import("@/ark-scene/islands/town/drawn-ground");
    const {zooHouseFloors} = await import("@/ark-scene/islands/town/tanks");
    const {WalkTops} = await import("@/ark-control/walk-tops");
    const {TOWN_HALF} = await import("@/ark-scene/islands/town/plan");
    const OPEN = launchEnclosures();
    for (let run = 0; run < 2; run++) {
        let t = performance.now(); const lap = (k: string) => { const n = performance.now(); console.log(run, k, (n - t).toFixed(0), "ms"); t = n; };
        const plan = townPlan(); lap("plan");
        const sc = buildScenery(plan); lap("buildScenery");
        const layout = zooLayout(OPEN, plan); const zoo = buildZooScenery(layout); lap("zoo scenery");
        const sources: ArrayLike<number>[] = []; sc.chunks.forEach((c: any) => sources.push(c.decal.pos)); zoo.chunks.forEach((c: any) => sources.push(c.decal.pos)); if (zoo.cover) sources.push(zoo.cover.pos); sources.push(zooHouseFloors(layout.enclosures)); lap("floors");
        const w = townWalkSurfaces(sources as never); lap("townWalkSurfaces");
        const tops = new WalkTops(w.tris, TOWN_HALF); lap("WalkTops " + tops.count);
    }
})();

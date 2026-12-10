(async () => {
    const {townTrees, townZooTrees} = await import("@/ark-scene/islands/town/trees");
    const {townPlan} = await import("@/ark-scene/islands/town/plan");
    const {zooLayout} = await import("@/ark-scene/islands/town/areas");
    const {placedTrunk} = await import("@/ark-scene/tree-climb");
    const OPEN = ["aviaries-1", "aviaries-2", "bears_wolves-1", "childrens_farm-1", "hoofstock_paddocks-1", "hoofstock_paddocks-2", "safari_plains-1", "small_mammals-1", "zoo_waders-1", "zoo_wetland-1", "zoo_walkabout-1", "big_cats-3"];
    const plan = townPlan(); const all = [...townTrees(plan).map((t) => ({t, z: false})), ...townZooTrees(zooLayout(OPEN, plan), plan).map((t) => ({t, z: true}))];
    const seen = new Map<number, number>(); for (const {t} of all) seen.set(t.seed, (seen.get(t.seed) ?? 0) + 1);
    console.log("trees", all.length, "dup seeds", [...seen.values()].filter((n) => n > 1).length);
    let far = 0; const ex: string[] = [];
    for (const {t, z} of all) { if (t.low) continue; const tr = placedTrunk(t.asset, {root: {x: t.x, y: t.y, z: t.z}, rotation: t.rotation, scale: t.scale}); if (!tr) continue; const d = Math.hypot(tr.x - t.x, tr.z - t.z); if (d > 1) { far++; if (ex.length < 5) ex.push(`${t.id} zoo=${z} asset=${t.asset} d=${d.toFixed(2)} r0=${tr.r0.toFixed(2)} lean=${Math.hypot(tr.lx, tr.lz).toFixed(2)} trunk=${t.trunk}`); } }
    console.log("trunk foot >1 m from the tree", far); console.log(ex.join("\n"));
})();

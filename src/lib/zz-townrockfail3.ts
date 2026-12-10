import "@/lib/ark-world-v3-first";
(async () => {
    const {launchEnclosures, zooLayout} = await import("@/ark-scene/islands/town/areas");
    const {townPlan} = await import("@/ark-scene/islands/town/plan");
    const {buildScenery} = await import("@/ark-scene/islands/town/render/scenery");
    const {buildZooScenery} = await import("@/ark-scene/islands/town/render/scenery");
    
    const OPEN = launchEnclosures();
    const plan = townPlan(); const layout = zooLayout(OPEN, plan);
    const named: Array<[string, ArrayLike<number>]> = [];
    buildScenery(plan).chunks.forEach((c: any, i: number) => named.push([`scenery decal ${i}`, c.decal.pos]));
    const zoo = buildZooScenery(layout);
    zoo.chunks.forEach((c: any, i: number) => named.push([`zoo decal ${i}`, c.decal.pos]));
    if (zoo.cover) named.push(["zoo cover", zoo.cover.pos]);
    named.push(["zoo house floors", (await import("@/ark-scene/islands/town/tanks")).zooHouseFloors(layout.enclosures)]);
    const [X, Z] = [-103.09, -175.66];
    for (const [name, pos] of named) {
        for (let o = 0; o + 8 < pos.length; o += 9) {
            const ax = pos[o], az = pos[o + 2], bx = pos[o + 3], bz = pos[o + 5], cx = pos[o + 6], cz = pos[o + 8];
            const det = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (Math.abs(det) < 1e-12) continue;
            const w0 = ((bz - cz) * (X - cx) + (cx - bx) * (Z - cz)) / det, w1 = ((cz - az) * (X - cx) + (ax - cx) * (Z - cz)) / det, w2 = 1 - w0 - w1;
            if (w0 < -1e-6 || w1 < -1e-6 || w2 < -1e-6) continue;
            console.log(name, (w0 * pos[o + 1] + w1 * pos[o + 4] + w2 * pos[o + 7]).toFixed(3), Array.from({length: 9}, (_, k) => (+pos[o + k]).toFixed(2)).join(","));
        }
    }
    for (const e of layout.enclosures as any[]) { const b = e.box ?? e; if (Math.hypot((b.x ?? b.cx ?? 0) + 103, (b.z ?? b.cz ?? 0) + 175) < 25) console.log("enclosure", e.id, e.type, b.x, b.z, b.w, b.d); }
})();

(globalThis as {__ARK_WORLD__?: string}).__ARK_WORLD__ = "v2";
(async () => {
    const {worldDecor} = await import("@/ark-scene/decor");
    const ra = await import("@/ark-scene/rock-assets");
    const {sampleGround} = await import("@/ark-scene/world");
    const [px, py, pz] = process.argv.slice(2).map(Number);
    const decor = worldDecor();
    const near = decor.map((d, i) => ({d, i, dist: Math.hypot(d.x - px, d.z - pz)})).filter((r) => r.d.kind === "rock" && r.dist < 6).sort((a, b) => a.dist - b.dist).slice(0, 4);
    for (const {d, i, dist} of near) {
        const placed = ra.rockAssetFor(d);
        if (!placed) { console.log(i, "no asset"); continue; }
        const {drawn, foot} = ra.drawnDecorRock(placed);
        const info = ra.rockAssetInfo(placed.id);
        console.log(JSON.stringify({i, dist: +dist.toFixed(2), item: {x: d.x, y: d.y, z: d.z, scale: d.scale}, placed, drawnY: drawn.y, foot, bounds: info.bounds, ground: sampleGround(d.x, d.z).height}));
        const pts = ra.rockAttachPoints(placed);
        const best = pts.map((p) => ({p, e: Math.hypot(p.position.x - px, p.position.y - py, p.position.z - pz)})).sort((a, b) => a.e - b.e)[0];
        console.log("  nearest attach", JSON.stringify(best));
    }
})();

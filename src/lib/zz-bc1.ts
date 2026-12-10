(async () => {
    const {zooEnclosures, zooSpotsOf} = await import("@/ark-scene/islands/town/areas");
    const {dressPaddock, POND_SPOKES} = await import("@/ark-scene/islands/town/render/zoo-habitat");
    const {Geo} = await import("@/ark-scene/islands/town/render/kit");
    const {townHeight} = await import("@/ark-scene/islands/town/ground");
    const e = zooEnclosures().find((q) => q.id === "big_cats-1")!;
    const solid = new Geo(), water = new Geo(), cover = new Geo(), decal = new Geo();
    const plot: any = dressPaddock(e, zooSpotsOf(e), solid, water, townHeight, cover, decal);
    const w = plot.waters[0]; const i = 14, f = 0.8; const a = (i / POND_SPOKES) * Math.PI * 2;
    const [x, floor, z] = plot.p(w.lx + Math.cos(a) * w.edges[i] * f, w.lz + Math.sin(a) * w.edges[i] * f, 0);
    console.log("footprints near", plot.footprints.filter((q: any) => Math.hypot(q.x - w.lx, q.z - w.lz) < 5).map((q: any) => `${q.what} r${q.r.toFixed(1)} d${Math.hypot(q.x - w.lx, q.z - w.lz).toFixed(1)}`).join("; "));
    for (const [name, g] of [["solid", solid], ["decal", decal], ["cover", cover]] as const) for (let t = 0; t < g.pos.length; t += 9) {
        const p = g.pos.slice(t, t + 9); const [ax, ay, az, bx, by, bz, cx, cy, cz] = p;
        const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (Math.abs(d) < 1e-12) continue;
        const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d, v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d;
        if (u < 0 || v < 0 || 1 - u - v < 0) continue; const y = u * ay + v * by + (1 - u - v) * cy;
        if (y - floor > 0.105 && y - floor < 0.15) console.log(name, "tri", t / 9, "lift", (y - floor).toFixed(3), "ny", g.nor[t + 1].toFixed(2), "sheets?", (g as any).sheets?.length, "col", g.col.slice(t, t + 3).map((c: number) => c.toFixed(2)).join(","));
    }
})();

(async () => {
    const {zooEnclosures, zooSpotsOf, zooLayout} = await import("@/ark-scene/islands/town/areas");
    const {townPlan} = await import("@/ark-scene/islands/town/plan");
    const OPEN = ["aviaries-1", "aviaries-2", "bears_wolves-1", "childrens_farm-1", "hoofstock_paddocks-1", "hoofstock_paddocks-2", "safari_plains-1", "small_mammals-1", "zoo_waders-1", "zoo_wetland-1", "zoo_walkabout-1", "big_cats-3"];
    const zh: any = await import("@/ark-scene/islands/town/render/zoo-habitat");
    const {Geo} = await import("@/ark-scene/islands/town/render/kit");
    const {townHeight} = await import("@/ark-scene/islands/town/ground");
    const {toLocal} = await import("@/ark-scene/islands/town/geom");
    let low = 0, tall = 0; const per: Record<string, number> = {};
    for (const e of (process.env.OPENSET ? zooLayout(OPEN, townPlan()).enclosures : zooEnclosures()) as any[]) {
        if (e.shared || e.indoor) continue;
        const solid = new Geo(), water = new Geo(), cover = new Geo(), decal = new Geo();
        const plot = zh.dressPaddock(e, zooSpotsOf(e), solid, water, townHeight, cover, decal);
        if (!plot?.waters?.length) continue;
        const n = zh.POND_SPOKES;
        const inWater = (x: number, z: number) => { const q = toLocal(plot.box, x, z); return plot.waters.some((w: any) => { const dx = q.x - w.lx, dz = q.z - w.lz; const f = ((((Math.atan2(dz, dx) / (Math.PI * 2)) % 1) + 1) % 1) * n; const i = Math.floor(f) % n; const edge = w.edges[i] + (w.edges[(i + 1) % n] - w.edges[i]) * (f - Math.floor(f)); return Math.hypot(dx, dz) < edge; }); };
        for (let t = 0; t < solid.pos.length; t += 9) {
            if (Math.abs(solid.nor[t + 1]) > 0.5) continue;
            const ys = [solid.pos[t + 1], solid.pos[t + 4], solid.pos[t + 7]];
            const lo = Math.min(...ys), hi = Math.max(...ys); const k = ys.indexOf(lo);
            const bx = solid.pos[t + k * 3], bz = solid.pos[t + k * 3 + 2];
            if (!inWater(bx, bz)) continue; if (process.env.LIFTS && e.id.startsWith(process.env.LIFTS)) { (globalThis as any).L = ((globalThis as any).L ?? []); (globalThis as any).L.push(`${(lo - townHeight(bx, bz)).toFixed(2)}/${(hi - lo).toFixed(2)}`); } if (lo - townHeight(bx, bz) > 0.03 || hi - lo < 0.15) continue;
            if (hi - lo < 0.9) { low++; per[e.id] = (per[e.id] ?? 0) + 1; } else tall++;
        }
    }
    if (process.env.LIFTS) console.log("lift/height", ((globalThis as any).L ?? []).slice(0, 60).join(" "), ((globalThis as any).L ?? []).length);
    console.log(`blade triangles rooted in drawn water: under 0.9 m (grass) ${low}, 0.9 m and taller (reeds) ${tall}`, JSON.stringify(per));
})();

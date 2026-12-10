const OPEN = ["aviaries-1", "aviaries-2", "bears_wolves-1", "childrens_farm-1", "hoofstock_paddocks-1", "hoofstock_paddocks-2", "safari_plains-1", "small_mammals-1", "zoo_waders-1", "zoo_wetland-1", "zoo_walkabout-1", "big_cats-3"];
(async () => {
    const {zooLayout, zooSpotsOf} = await import("@/ark-scene/islands/town/areas");
    const {townPlan} = await import("@/ark-scene/islands/town/plan");
    const {dressPaddock} = await import("@/ark-scene/islands/town/render/zoo-habitat");
    const {Geo} = await import("@/ark-scene/islands/town/render/kit");
    const {townHeight} = await import("@/ark-scene/islands/town/ground");
    for (const e of zooLayout(OPEN, townPlan()).enclosures) {
        if (e.shared) continue;
        const water = new Geo(), solid = new Geo(), decal = new Geo(), cover = new Geo();
        const plot: any = dressPaddock(e as never, zooSpotsOf(e), solid, water, townHeight, cover, decal);
        if (!plot || !plot.waters.length) continue;
        let hi = 0; for (let i = 0; i < solid.pos.length; i += 3) { const h = solid.pos[i + 1] - townHeight(solid.pos[i], solid.pos[i + 2]); if (h > 0.11 && h < 0.15) hi++; }
        console.log(e.id, e.type, "patches", plot.patches?.length, "waters", plot.waters.map((w: any) => `${w.lx.toFixed(1)},${w.lz.toFixed(1)} e${Math.max(...w.edges).toFixed(2)}`).join(" "), "verts 11-15cm", hi, "decal tris", decal.triangles);
    }
})();

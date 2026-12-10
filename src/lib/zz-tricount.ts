(async () => {
    const {zooLayout, zooSpotsOf} = await import("@/ark-scene/islands/town/areas");
    const {townPlan} = await import("@/ark-scene/islands/town/plan");
    const {dressPaddock} = await import("@/ark-scene/islands/town/render/zoo-habitat");
    const {Geo} = await import("@/ark-scene/islands/town/render/kit");
    const {townHeight} = await import("@/ark-scene/islands/town/ground");
    const {ZOO_TYPES} = await import("@/ark-scene/islands/town/zoo-types").catch(() => ({ZOO_TYPES: null})) as any;
    const all = zooLayout(["aviaries-1", "aviaries-2", "bears_wolves-1", "childrens_farm-1", "hoofstock_paddocks-1", "hoofstock_paddocks-2", "safari_plains-1", "small_mammals-1", "zoo_waders-1", "zoo_wetland-1", "zoo_walkabout-1", "big_cats-3", "savanna_paddocks-1", "big_cats-1", "big_cats-2"], townPlan()).enclosures;
    let s = 0, d = 0, c = 0;
    for (const e of all) { const solid = new Geo(), water = new Geo(), cover = new Geo(), decal = new Geo(); dressPaddock(e as never, zooSpotsOf(e), solid, water, townHeight, cover, decal); s += solid.triangles; d += decal.triangles; c += cover.triangles; }
    console.log("enclosures", all.length, "solid", s, "decal", d, "cover", c);
})();

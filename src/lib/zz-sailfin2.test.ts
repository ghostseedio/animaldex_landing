import "@/lib/ark-world-v3-first";
import test from "node:test";
test("p", async () => {
    const {zooLayout, launchEnclosures} = await import("@/ark-scene/islands/town/areas");
    const {zooHouseFrame, ZOO_HOUSE_TYPES} = await import("@/ark-scene/islands/town/tanks");
    const {townHeight} = await import("@/ark-scene/islands/town/ground");
    const {townTileHeight} = await import("@/ark-scene/islands/town/drawn-ground");
    const {local} = await import("@/ark-scene/islands/town/geom");
    const layout = zooLayout(launchEnclosures());
    for (const e of layout.enclosures) {
        if (!ZOO_HOUSE_TYPES.has(e.type) || e.shared) continue;
        const f = zooHouseFrame(e);
        const s = e.slot.at;
        let hi = -Infinity, hiT = -Infinity, lo = Infinity, at = "";
        for (let u = -0.5; u <= 0.5001; u += 0.05) for (let v = -0.5; v <= 0.5001; v += 0.05) {
            const p = local(s, u * s.w, v * s.d);
            const h = townHeight(p.x, p.z); const ht = townTileHeight(p.x, p.z);
            if (h > hi) { hi = h; at = `${u.toFixed(2)},${v.toFixed(2)}`; }
            hiT = Math.max(hiT, ht); lo = Math.min(lo, h);
        }
        console.log(e.id, "floor", f.floor.toFixed(2), "ground max", hi.toFixed(2), "@", at, "tile max", hiT.toFixed(2), "min", lo.toFixed(2), hi > f.floor || hiT > f.floor ? "SUNK" : "");
    }
});

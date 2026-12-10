import "@/lib/ark-world-v3-first";
import test from "node:test";
import {readFileSync} from "node:fs";
test("h", async () => {
    const {LazyTerrain, standingCell} = await import("@/ark-control/terrain");
    const {islandSource} = await import("@/ark-control/islands");
    const {zooLayout, enclosuresIn} = await import("@/ark-scene/islands/town/areas");
    const {zooHouseFrame, ZOO_HOUSE_TYPES} = await import("@/ark-scene/islands/town/tanks");
    const {townWorldSampler} = await import("@/ark-scene/islands/town/sampler");
    const {townColliderSet} = await import("@/ark-scene/islands/town/colliders");
    const {local} = await import("@/ark-scene/islands/town/geom");
    const snap = JSON.parse(readFileSync("public/ark-local/census.json", "utf8"));
    const all: any[] = []; const walk = (o: any) => { if (Array.isArray(o)) o.forEach(walk); else if (o && typeof o === "object") { if (o.model_slug && o.id) all.push(o); else Object.values(o).forEach(walk); } }; walk(snap);
    const open = [...enclosuresIn(all.filter((a) => a.island === "town"))].sort();
    console.log("open", open.length);
    const t = new LazyTerrain(await islandSource("town", townWorldSampler(open, {x: 0, z: 0}, townColliderSet(open, {x: 0, z: 0})), {open, code: "test"}), 1 << 21);
    for (const e of zooLayout(open).enclosures) {
        if (e.shared || !ZOO_HOUSE_TYPES.has(e.type)) continue;
        const f = zooHouseFrame(e);
        let n = 0, off = 0, water = 0, worst = 0;
        for (let u = -0.48; u <= 0.48; u += 0.04) for (let v = -0.48; v <= 0.48; v += 0.04) {
            const p = local(f.inner, u * f.inner.w, v * f.inner.d);
            const st = standingCell(t, p.x, p.z, "ground", 99);
            n++;
            if (st.cell!.depth > 0) water++;
            const d = st.ground - f.floor;
            if (Math.abs(d) > 0.03) { off++; if (Math.abs(d) > Math.abs(worst)) worst = d; }
        }
        console.log(e.id, "floor", f.floor.toFixed(2), "n", n, "off>3cm", off, "water", water, "worst", worst.toFixed(2));
    }
});

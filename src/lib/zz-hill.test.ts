import "@/lib/ark-world-v3-first";
import test from "node:test";
import {readFileSync} from "node:fs";
test("h", async () => {
    const {zooLayout, enclosuresIn} = await import("@/ark-scene/islands/town/areas");
    const {zooHouseFrame, ZOO_HOUSE_TYPES} = await import("@/ark-scene/islands/town/tanks");
    const {townHeight} = await import("@/ark-scene/islands/town/ground");
    const {local} = await import("@/ark-scene/islands/town/geom");
    const snap = JSON.parse(readFileSync("public/ark-local/census.json", "utf8"));
    const all: any[] = []; const walk = (o: any) => { if (Array.isArray(o)) o.forEach(walk); else if (o && typeof o === "object") { if (o.model_slug && o.id) all.push(o); else Object.values(o).forEach(walk); } }; walk(snap);
    const open = [...enclosuresIn(all.filter((a) => a.island === "town"))].sort();
    for (const e of zooLayout(open).enclosures) {
        if (e.shared || !ZOO_HOUSE_TYPES.has(e.type)) continue;
        const f = zooHouseFrame(e);
        const b = f.box;
        // Ground along the walls' outer faces (0.1 m out) and 1-3 m out.
        let wallMax = -Infinity, wallMin = Infinity, outMax = -Infinity;
        for (let k = 0; k <= 200; k++) {
            const t = k / 200;
            const per = 2 * (b.w + b.d);
            let s = t * per; let u: number, v: number, nu: number, nv: number;
            if (s < b.w) { u = -b.w / 2 + s; v = -b.d / 2; nu = 0; nv = -1; } else if ((s -= b.w) < b.d) { u = b.w / 2; v = -b.d / 2 + s; nu = 1; nv = 0; } else if ((s -= b.d) < b.w) { u = b.w / 2 - s; v = b.d / 2; nu = 0; nv = 1; } else { s -= b.w; u = -b.w / 2; v = b.d / 2 - s; nu = -1; nv = 0; }
            const p = local(b, u + nu * 0.1, v + nv * 0.1);
            const h = townHeight(p.x, p.z);
            wallMax = Math.max(wallMax, h); wallMin = Math.min(wallMin, h);
            for (const o of [1, 2, 3]) { const q = local(b, u + nu * o, v + nv * o); outMax = Math.max(outMax, townHeight(q.x, q.z)); }
        }
        console.log(e.id, "floor", f.floor.toFixed(2), "ground at walls", wallMin.toFixed(2), "..", wallMax.toFixed(2), "buried by", Math.max(0, wallMax - f.floor).toFixed(2), "1-3 m out max", outMax.toFixed(2), "drop under floor", (f.floor - wallMin).toFixed(2));
    }
    const {PLINTH} = await import("@/ark-scene/islands/town/render/zoo-houses").catch(() => ({PLINTH: undefined})) as any;
    console.log("PLINTH", PLINTH);
});

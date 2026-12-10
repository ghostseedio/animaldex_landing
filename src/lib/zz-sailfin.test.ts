import "@/lib/ark-world-v3-first";
import test from "node:test";
import {readFileSync} from "node:fs";
test("p", async () => {
    const snap = JSON.parse(readFileSync("public/ark-local/seat.json", "utf8"));
    const all: any[] = [];
    const walk = (o: any) => { if (Array.isArray(o)) o.forEach(walk); else if (o && typeof o === "object") { if (o.model_slug && o.id) all.push(o); else Object.values(o).forEach(walk); } };
    walk(snap);
    const town = all.filter((a) => a.island === "town");
    const {placeTownAnimals} = await import("@/ark-scene/islands/town/placement");
    const {zooHouseFrame} = await import("@/ark-scene/islands/town/tanks");
    const {townHeight} = await import("@/ark-scene/islands/town/ground");
    const {corners} = await import("@/ark-scene/islands/town/geom");
    const r = placeTownAnimals(town);
    const seen = new Set<string>();
    for (const a of town) {
        const t = r.town.get(a.id); const p = r.places.get(a.id);
        if (!t || !p || !t.enclosure) continue;
        const e = t.enclosure;
        if (!/reptile|insect|nocturnal|tortoise|snakes|walkabout/.test(e.id)) continue;
        if (!seen.has(e.id)) {
            seen.add(e.id);
            const s = e.slot.at;
            const cs = corners(s).map((c) => townHeight(c.x, c.z).toFixed(2));
            let fr = ""; try { const f = zooHouseFrame(e); fr = `floor ${f.floor.toFixed(2)}`; } catch {}
            console.log("ENC", e.id, e.type, `at ${s.x.toFixed(1)},${s.z.toFixed(1)} ${s.w.toFixed(1)}x${s.d.toFixed(1)} rot ${s.rot.toFixed(2)}`, "ground corners", cs.join(" "), "mid", townHeight(s.x, s.z).toFixed(2), fr);
        }
        console.log("  ", a.model_slug, e.id, t.where, `p ${p.x.toFixed(2)},${p.z.toFixed(2)} ground ${p.ground.toFixed(2)}`, t.still ? "still" : "");
    }
});

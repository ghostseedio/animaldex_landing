// Probe (never commit): the solids' outline lengths by kind (wild v3, town) to turn the sweep's areas into strip widths.
import "@/lib/ark-world-v3-first";
import test from "node:test";
import {openIsland, islandSource} from "@/ark-control/islands";
test("perimeters", async () => {
    const w: any = await openIsland("wild", {code: "probe"});
    const {launchEnclosures} = await import("@/ark-scene/islands/town/areas");
    const OPEN = launchEnclosures();
    const {townWorldSampler} = await import("@/ark-scene/islands/town/sampler"); const {townColliderSet} = await import("@/ark-scene/islands/town/colliders");
    const t: any = await islandSource("town", townWorldSampler(OPEN, {x: 0, z: 0}, townColliderSet(OPEN, {x: 0, z: 0})), {open: OPEN, code: "probe"});
    for (const [name, src] of [["wild", w], ["town", t]] as const) {
        const per: Record<string, {n: number; perim: number; area: number}> = {};
        for (const s of src.solids as any[]) {
            const id = String(s.id); const key = s.kind + ":" + (/landform/.test(id) ? "landform" : /rock:decor/.test(id) ? "rock:decor" : /garden-room/.test(id) ? "garden-room" : /fence|rail|wall|hedge/.test(id) ? "fence/wall" : id.split(":")[0]);
            let p = 0, a = 0;
            if (s.shape === "circle") { p = 2 * Math.PI * s.r; a = Math.PI * s.r * s.r; }
            else if (s.shape === "segment") { const L = Math.hypot(s.bx - s.ax, s.bz - s.az); p = 2 * L + 2 * Math.PI * s.r; a = 2 * s.r * L + Math.PI * s.r * s.r; }
            else if (s.shape === "box") { const W = s.hx1 - s.hx0, D = s.hz1 - s.hz0; p = 2 * (W + D); a = W * D; }
            else if (s.shape === "poly" || s.points) { const pts = s.points ?? []; for (let i = 0; i < pts.length; i++) { const q = pts[i], r = pts[(i + 1) % pts.length]; p += Math.hypot(r.x - q.x, r.z - q.z); a += (q.x * r.z - r.x * q.z) / 2; } a = Math.abs(a); }
            const e = (per[key] ??= {n: 0, perim: 0, area: 0}); e.n++; e.perim += p; e.area += a;
        }
        console.log(name, "shapes", [...new Set((src.solids as any[]).map((s) => s.shape))].join(","));
        for (const [k, v] of Object.entries(per).sort((a, b) => b[1].perim - a[1].perim).slice(0, 25)) console.log(`  ${k}: n ${v.n} perim ${v.perim.toFixed(0)} m area ${v.area.toFixed(0)} m2`);
    }
});

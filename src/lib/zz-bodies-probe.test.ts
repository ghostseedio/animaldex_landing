import "@/lib/ark-world-v3-first";
import test from "node:test";
import {LazyTerrain, CELL} from "@/ark-control/terrain";
import {openIsland} from "@/ark-control/islands";
import {abilitiesOf} from "@/ark-control/species";
import {NO_INPUT, startMover, stepMover} from "@/ark-control/movement";
import {solidDistance, type Solid} from "@/ark-control/solids";
import {bodyShape} from "@/ark-scene/collide/bodies";
const q = (xs: number[], p: number) => { const a = xs.slice().sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.floor(p * a.length))]; };
test("bodies", async () => {
    const source = await openIsland("wild", {code: "probe"});
    const t = new LazyTerrain(source, 1 << 20);
    const ON = process.env.BODIES !== "0";
    const ele = abilitiesOf("african-bush-elephant");
    const shape = bodyShape("african-bush-elephant", ele.D);
    // Open flat spots.
    const spots: Array<{x: number; z: number}> = [];
    for (let i = 0; spots.length < 12 && i < 20000; i++) {
        const x = Math.sin(i * 12.9898) * 300, z = Math.cos(i * 78.233) * 300;
        let ok = true;
        for (let dx = -10; dx <= 10 && ok; dx += 2) for (let dz = -10; dz <= 10 && ok; dz += 2) { const c = t.cell(x + dx, z + dz); ok = !!c && (c.flags & CELL.WALK) > 0 && c.depth <= 0 && c.slope < 0.25 && (t.solids?.clearance(x + dx, z + dz, c.height, {radius: 0.5, height: 5}, 1) ?? 1) > 0.5; }
        if (ok) spots.push({x, z});
    }
    for (const who of [{slug: "red-fox", mode: "ground", up: 0}, {slug: "house-mouse", mode: "ground", up: 0}, {slug: "house-sparrow", mode: "air", up: 1}, {slug: "house-sparrow", mode: "air", up: shape.height + 1}].filter((w) => !process.env.WHO || w.slug + w.up === process.env.WHO)) {
        const a = abilitiesOf(who.slug);
        const gaps: number[] = [];
        let through = 0;
        for (const p of spots) {
            const yaw = (spots.indexOf(p) * 0.7) % (Math.PI * 2);
            const g = t.height(p.x, p.z);
            const body: Solid = {kind: "log", id: "animal:ele", y0: g, y1: g + shape.height, gap: 0, shape: "segment", ax: p.x - Math.sin(yaw) * shape.half, az: p.z - Math.cos(yaw) * shape.half, bx: p.x + Math.sin(yaw) * shape.half, bz: p.z + Math.cos(yaw) * shape.half, r: shape.radius};
            for (let k = 0; k < 8; k++) {
                const th = (k / 8) * Math.PI * 2;
                const sx = p.x + Math.sin(th) * 7, sz = p.z + Math.cos(th) * 7;
                const ctx = {a, facts: {id: "00000000-0000-4000-8000-00000000c001", slug: who.slug, zone: t.cell(sx, sz)!.zone, area: null, enclosure: null}, terrain: t, sig: null, bodies: ON ? (x: number, z: number, r: number) => (Math.hypot(x - p.x, z - p.z) < r + 6 ? [body] : []) : null};
                const y0 = who.mode === "air" ? t.height(sx, sz) + who.up : t.height(sx, sz);
                let s = startMover({x: sx, y: y0, z: sz, yaw: th + Math.PI, mode: who.mode} as never, ctx);
                let minD = Infinity;
                for (let i = 0; i < 60 * 25; i++) {
                    const dx = p.x - s.x, dz = p.z - s.z, d = Math.hypot(dx, dz);
                    if (d < 0.05) break;
                    s = stepMover(s, {...NO_INPUT, dirX: dx / d, dirZ: dz / d, amount: 1, flap: true, vertical: who.mode === "air" ? (t.height(s.x, s.z) + who.up - s.y) * 2 : 0}, 1 / 60, ctx);
                    minD = Math.min(minD, solidDistance(body, s.x, s.z) - a.radius);
                }
                if (minD < -0.05) through++;
                else gaps.push(solidDistance(body, s.x, s.z) - a.radius);
            }
        }
        console.log(`${who.slug} ${who.mode}${who.up ? " at " + who.up.toFixed(1) + " m" : ""} (bodies ${ON ? "on" : "off"}): ${spots.length * 8} runs, through the elephant ${through}; stopped gap median ${Math.round(q(gaps, 0.5) * 100)} cm p95 ${Math.round(q(gaps, 0.95) * 100)} cm`);
    }
});

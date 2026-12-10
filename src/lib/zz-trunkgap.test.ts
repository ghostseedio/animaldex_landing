import "@/lib/ark-world-v3-first";
import test from "node:test";
import {buildColliders, colliderDistance, drawnTrunks} from "@/ark-scene/collide/colliders";
const q = (xs: number[], p: number) => { const a = xs.slice().sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.floor(p * a.length))]; };
const cm = (v: number) => (v * 100).toFixed(1);
test("static trunk gaps", () => {
    const trunks = drawnTrunks();
    const cols = new Map(buildColliders(null).filter((c) => c.kind === "trunk").map((c) => [c.id.replace(/^trunk:/, ""), c as any]));
    console.log("drawn trunks", trunks.size, "trunk colliders", cols.size);
    const gaps: number[] = [], inWood: number[] = [], air: number[] = [], off: number[] = [], rdiff: number[] = [], lean: number[] = [], taper: number[] = [], top: number[] = [];
    for (const [host, t] of trunks) {
        const c = cols.get(host); if (!c) continue;
        lean.push(Math.hypot(t.lx, t.lz)); taper.push(t.taper); top.push(c.y1 - t.y);
        for (const h of [0.1, 0.5, 1.0, 1.5]) {
            if (h > t.height) continue;
            const ax = t.x + t.lx * h, az = t.z + t.lz * h, r = t.r0 + t.taper * h;
            off.push(Math.hypot(ax - c.cx, az - c.cz)); rdiff.push(c.r - r);
            for (let k = 0; k < 16; k++) {
                const a = (k / 16) * Math.PI * 2, ux = Math.cos(a), uz = Math.sin(a);
                // (Where the collider stops a body's surface coming in along -u: its rim point; the bark's distance from there along u's line.)
                // (The collider's surface along u at height h: from its axis there, `colliderDistance` over a 1 cm span.)
                const span = {lo: t.y + h, hi: t.y + h + 0.01};
                const cx0 = c.cone ? c.cx + c.cone.lx * Math.max(t.y + h - c.cone.y, 0) : c.cx, cz0 = c.cone ? c.cz + c.cone.lz * Math.max(t.y + h - c.cone.y, 0) : c.cz;
                const rr = -colliderDistance(c, cx0, cz0, span);
                const px = cx0 + ux * rr, pz = cz0 + uz * rr;
                const g = Math.hypot(px - ax, pz - az) - r; // + air between body and bark, - body in the wood
                gaps.push(Math.abs(g)); if (g < -0.02) inWood.push(-g); if (g > 0.02) air.push(g);
            }
        }
    }
    console.log(`trees ${lean.length}; lean per m median ${cm(q(lean, .5))} p95 ${cm(q(lean, .95))} cm; taper per m median ${cm(q(taper, .5))} p95 ${cm(q(taper, .05))} cm; collider top over foot median ${q(top, .5).toFixed(2)} m`);
    console.log(`axis offset collider vs drawn: median ${cm(q(off, .5))} p95 ${cm(q(off, .95))} max ${cm(q(off, 1))} cm; collider r - drawn r: median ${cm(q(rdiff, .5))} p95 ${cm(q(rdiff, .95))} p5 ${cm(q(rdiff, .05))} cm`);
    console.log(`body-to-bark gap |g|: n ${gaps.length} median ${cm(q(gaps, .5))} p95 ${cm(q(gaps, .95))} max ${cm(q(gaps, 1))} cm; in the wood >2cm ${inWood.length} (p95 ${inWood.length ? cm(q(inWood, .95)) : 0}); air >2cm ${air.length} (p95 ${air.length ? cm(q(air, .95)) : 0})`);
});

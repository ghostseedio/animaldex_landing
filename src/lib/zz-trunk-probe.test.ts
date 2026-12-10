import "@/lib/ark-world-v3-first";
import test from "node:test";
import {LazyTerrain, CELL} from "@/ark-control/terrain";
import {openIsland} from "@/ark-control/islands";
import {abilitiesOf} from "@/ark-control/species";
import {NO_INPUT, startMover, stepMover, type MoveContext} from "@/ark-control/movement";
const q = (xs: number[], p: number) => { if (!xs.length) return NaN; const a = xs.slice().sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.floor(p * a.length))]; };
const cm = (v: number) => Math.round(v * 100);
test("trunks", async () => {
    const source = await openIsland("wild", {code: "probe"});
    const t = new LazyTerrain(source, 1 << 20);
    const trunks = source.solids!.filter((s) => s.kind === "trunk" && s.shape === "circle" && s.y1 - t.height((s as any).x, (s as any).z) > 3) as any[];
    console.log("trunks", trunks.length, "r median", q(trunks.map((s) => s.r), 0.5).toFixed(2));
    let seed = 7; const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    for (const slug of (process.env.SLUGS ?? "red-squirrel,pine-marten,koala,american-black-bear").split(",")) {
        const a = abilitiesOf(slug);
        let runs = 0, refused = 0, notStarted = 0;
        const bark: number[] = [], topGap: number[] = [], reached: number[] = [];
        for (let k = 0; k < 400 && runs < Number(process.env.N ?? 40); k++) {
            const tr = trunks[Math.floor(rand() * trunks.length)];
            const th = rand() * Math.PI * 2;
            const sx = tr.x + Math.sin(th) * (tr.r + a.radius + 1.2), sz = tr.z + Math.cos(th) * (tr.r + a.radius + 1.2);
            const c = t.cell(sx, sz);
            if (!c || !(c.flags & CELL.WALK) || c.depth > 0) continue;
            if ((t.solids!.clearance(sx, sz, t.height(sx, sz), {radius: a.radius, height: a.height}, 2) ?? 2) < 0.3) continue;
            const ctx: MoveContext = {a, facts: {id: "00000000-0000-4000-8000-00000000d001", slug, zone: c.zone, area: null, enclosure: null}, terrain: t, sig: null};
            let s = startMover({x: sx, y: t.height(sx, sz), z: sz, yaw: th + Math.PI, mode: "ground"} as never, ctx);
            for (let i = 0; i < 60 * 8; i++) { const dx = tr.x - s.x, dz = tr.z - s.z, d = Math.hypot(dx, dz); s = stepMover(s, {...NO_INPUT, dirX: dx / d, dirZ: dz / d, amount: 1}, 1 / 60, ctx); }
            const stopGap = Math.hypot(s.x - tr.x, s.z - tr.z) - tr.r - a.radius;
            if (stopGap > 0.1) continue; // something else in the way
            runs++;
            const g = s.y;
            s = stepMover(s, {...NO_INPUT, climb: true}, 1 / 60, ctx);
            for (let i = 0; i < 20 && s.mode !== "climb"; i++) s = stepMover(s, NO_INPUT, 1 / 60, ctx);
            if (s.mode !== "climb") { notStarted++; continue; }
            let top = s.y;
            for (let i = 0; i < 60 * Number(process.env.SECS ?? 40); i++) { s = stepMover(s, {...NO_INPUT, vertical: 1}, 1 / 60, ctx); top = Math.max(top, s.y); bark.push(Math.hypot(s.x - tr.x, s.z - tr.z) - tr.r); }
            reached.push(top - g);
            topGap.push((tr.y1 - g) - (top - g));
        }
        console.log(`${slug} r ${cm(a.radius)} cm: ${runs} trunks reached, climb refused ${notStarted}; centre off the bark median ${cm(q(bark, 0.5))} cm p95 ${cm(q(bark, 0.95))}; climbed ${q(reached, 0.5).toFixed(1)} m median; drawn top − reached median ${q(topGap, 0.5).toFixed(2)} m p95 ${q(topGap, 0.95).toFixed(2)} m min ${q(topGap, 0).toFixed(2)}`);
    }
});

import "@/lib/ark-world-v3-first";
import test from "node:test";
import {LazyTerrain, CELL, standingCell} from "@/ark-control/terrain";
import {openIsland} from "@/ark-control/islands";
import {abilitiesOf} from "@/ark-control/species";
import {surfaceY, stepLimits, waterModeFor} from "@/ark-control/rules";
import {NO_INPUT, startMover, stepMover, type MoveContext} from "@/ark-control/movement";
test("diag", async () => {
    const source = await openIsland("wild", {code: "probe"});
    const t = new LazyTerrain(source, 1 << 21);
    const s = source.sampler as any;
    const depthAt = (x: number, z: number) => Math.max(s.waterDepth(x, z), 0);
    let seed = 9; const r = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    const water: Array<{x: number; z: number}> = [];
    for (let i = 0; i < 4000000 && water.length < 1500; i++) { const x = (r() * 2 - 1) * source.half * 0.98, z = (r() * 2 - 1) * source.half * 0.98; if (depthAt(x, z) > 0.02) water.push({x, z}); }
    const shoreOf = (w: {x: number; z: number}) => { let best: any = null; for (let k = 0; k < 48; k++) { const th = (k / 48) * Math.PI * 2; for (let d = 0.25; d < 10; d += 0.1) { const x = w.x + Math.sin(th) * d, z = w.z + Math.cos(th) * d; if (depthAt(x, z) <= 0) { if (!best || d < best.d) best = {x, z, d}; break; } } } return best; };
    const slug = "adelie-penguin", a = abilitiesOf(slug); let runs = 0;
    for (const w of water) {
        if (runs >= 25) break;
        const sh = shoreOf(w); if (!sh || sh.d < 3) continue;
        const land = t.cell(sh.x + (sh.x - w.x) / sh.d * 1.5, sh.z + (sh.z - w.z) / sh.d * 1.5); if (!land || !(land.flags & CELL.WALK) || land.depth > 0) continue;
        runs++;
        const ctx: MoveContext = {a, facts: {id: "00000000-0000-4000-8000-00000000f0a1", slug, zone: t.cell(w.x, w.z)!.zone, area: null, enclosure: null}, terrain: t, sig: null};
        const yaw = Math.atan2(sh.x - w.x, sh.z - w.z);
        const c0 = standingCell(t, w.x, w.z, "swim").cell!;
        let st = startMover({x: w.x, y: surfaceY(c0) - a.floatSink, z: w.z, yaw, mode: "paddle"} as never, ctx);
        const tx = sh.x + Math.sin(yaw) * 3, tz = sh.z + Math.cos(yaw) * 3; let why = "";
        for (let i = 0; i < 60 * 25; i++) { const dx = tx - st.x, dz = tz - st.z, d = Math.hypot(dx, dz) || 1; st = stepMover(st, {...NO_INPUT, dirX: dx / d, dirZ: dz / d, amount: 1}, 1 / 60, ctx); if (st.blocked) why = st.blocked; if (st.mode === "ground" || st.mode === "wade") break; }
        if (st.mode === "ground" || st.mode === "wade") continue;
        const wc = standingCell(t, st.x, st.z, "swim").cell!; const level = surfaceY(wc);
        const hy = Math.atan2(tx - st.x, tz - st.z);
        const prof = [0.1, 0.3, 0.5, 0.8, 1.2, 1.6, 2.0, 2.5, 3.0].map((d) => { const g = standingCell(t, st.x + Math.sin(hy) * d, st.z + Math.cos(hy) * d, "ground", level + 2); return `${d}:${(g.ground - level).toFixed(2)}${g.cell && waterModeFor(a, g.cell) === "ground" ? "" : "w"}${g.cell?.onRock ? "R" : ""}`; }).join(" ");
        console.log(`stopped ${why} mode ${st.mode} y-level ${(st.y - level).toFixed(2)} up ${stepLimits(a, ctx.facts.zone).up} leapReady ${st.leapReady} t ${st.t.toFixed(1)} | ${prof}`);
    }
});

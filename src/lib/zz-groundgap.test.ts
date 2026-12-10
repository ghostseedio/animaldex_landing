// Probe (never commit): drawn ground vs the control's standing ground where steered walkers stand (ISLAND=wild|town).
import "@/lib/ark-world-v3-first";
import test from "node:test";
import {LazyTerrain, standingCell} from "@/ark-control/terrain";
import {openIsland, islandSource} from "@/ark-control/islands";
import {NO_INPUT} from "@/ark-control/movement";
import {ControlMover, ControlWorld} from "@/ark-scene/control/mover";
const ISLAND = (process.env.ISLAND ?? "wild") as "wild" | "town";
const q = (a: number[], p: number) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : NaN; };
test("ground gap", async () => {
    let source: any; let drawn: (x: number, z: number) => number;
    let kindOf: (x: number, z: number) => string = () => "ground";
    if (ISLAND === "wild") {
        source = await openIsland("wild", {code: "probe"});
        const {drawnGroundHeight} = await import("@/ark-scene/grounding/drawn-ground");
        drawn = (x, z) => drawnGroundHeight(x, z, 1);
    } else {
        const {launchEnclosures} = await import("@/ark-scene/islands/town/areas");
        const OPEN = process.env.OPEN === "none" ? [] : launchEnclosures();
        const {townWorldSampler} = await import("@/ark-scene/islands/town/sampler"); const {townColliderSet} = await import("@/ark-scene/islands/town/colliders");
        source = await islandSource("town", townWorldSampler(OPEN, {x: 0, z: 0}, townColliderSet(OPEN, {x: 0, z: 0})), {open: OPEN, code: "probe"});
        const {townSurfacesFor} = await import("@/ark-scene/islands/town/validate-animals");
        const dg = await import("@/ark-scene/islands/town/drawn-ground");
        dg.setTownWalkSurfaces(townSurfacesFor(OPEN, []));
        drawn = (x, z) => dg.townDrawnHeight(x, z);
        kindOf = (x, z) => { const t = dg.townTileHeight(x, z); const d = dg.townDrawnHeight(x, z); return d > t + 0.1 ? "walk surface >10cm" : d > t + 0.02 ? "walk surface 2-10cm" : "tile"; };
    }
    const t = new LazyTerrain(source, 1 << 21);
    const world = ControlWorld.of({[ISLAND]: {terrain: t}} as never);
    let seed = 7; const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    const half = (source.half ?? 300) * 0.8;
    const gaps: Record<string, number[]> = {}; const signed: Record<string, number[]> = {};
    const add = (k: string, g: number) => { (gaps[k] ??= []).push(Math.abs(g)); (signed[k] ??= []).push(g); };
    let n = 0;
    for (const slug of (process.env.SLUGS ?? "red-fox,red-deer,wild-boar,domestic-cat,red-squirrel").split(",")) {
        for (let w = 0; w < Number(process.env.WALKERS ?? 12); w++) {
            let x = 0, z = 0, ok = false;
            for (let k = 0; k < 400 && !ok; k++) { x = (rand() * 2 - 1) * half; z = (rand() * 2 - 1) * half; const c = t.cell(x, z); ok = Boolean(c && c.depth <= 0 && !(c.flags & 2) && !c.pen); }
            if (!ok) continue;
            let clock = 0; let yaw = rand() * 6.28;
            let m: ControlMover; try { m = new ControlMover(world, {id: `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`, slug, zone: t.cell(x, z)!.zone, area: null} as never, {x, z, yaw} as never, {selfCheck: false, now: () => clock}); } catch { continue; }
            for (let i = 0; i < 60 * Number(process.env.SECS ?? 30); i++) {
                if (i % 120 === 0) yaw = rand() * 6.28;
                clock += 1000 / 60;
                const p: any = m.step({...NO_INPUT, dirX: Math.sin(yaw), dirZ: Math.cos(yaw), amount: 0.8}, 1 / 60);
                if (i % 6 || p.mode !== "ground") continue;
                const st = standingCell(t as never, p.x, p.z, "ground", p.y);
                if (st.cell?.onRock || st.cell?.onRoof || (st.cell?.flags ?? 0) & 32) continue;
                const d = drawn(p.x, p.z);
                const k = kindOf(p.x, p.z);
                if (ISLAND === "wild") { const H = t.half; const fx = (p.x + H) - 0.5, fz = (p.z + H) - 0.5; const i0 = Math.floor(fx), j0 = Math.floor(fz); const tx = fx - i0, tz = fz - j0; const m = (i: number, j: number) => drawn(-H + i + 0.5, -H + j + 0.5); const b = (m(i0, j0) * (1 - tx) + m(i0 + 1, j0) * tx) * (1 - tz) + (m(i0, j0 + 1) * (1 - tx) + m(i0 + 1, j0 + 1) * tx) * tz; add("optionA bilinear-of-drawn - drawn", b - d); const e2 = 0.5; const s2 = Math.max(Math.abs(t.height(p.x + e2, p.z) - t.height(p.x - e2, p.z)), Math.abs(t.height(p.x, p.z + e2) - t.height(p.x, p.z - e2))) / (2 * e2); if (s2 > Math.tan((20 * Math.PI) / 180)) add("optionA on slope>20", b - d); }
                add("all", p.y - d); add(k, p.y - d); add("terrain.height-drawn " + k, t.height(p.x, p.z) - d);
                const e = 0.5; const s = Math.max(Math.abs(t.height(p.x + e, p.z) - t.height(p.x - e, p.z)), Math.abs(t.height(p.x, p.z + e) - t.height(p.x, p.z - e))) / (2 * e);
                add(s > Math.tan((20 * Math.PI) / 180) ? "slope >20" : "slope <=20", p.y - d);
            }
        }
    }
    console.log(`${ISLAND}: body y minus drawn ground (cm), + = floating, - = sunk`);
    for (const k of Object.keys(gaps)) console.log(`  ${k}: n ${gaps[k].length}  |gap| median ${(100 * q(gaps[k], 0.5)).toFixed(1)} p95 ${(100 * q(gaps[k], 0.95)).toFixed(1)} max ${(100 * q(gaps[k], 1)).toFixed(1)}  over 2cm ${gaps[k].filter((g) => g > 0.02).length} p99 ${(100 * q(gaps[k], 0.99)).toFixed(1)} signed p5 ${(100 * q(signed[k], 0.05)).toFixed(1)} p95 ${(100 * q(signed[k], 0.95)).toFixed(1)}`);
});

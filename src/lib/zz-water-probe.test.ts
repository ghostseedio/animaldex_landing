import "@/lib/ark-world-v3-first";
import test from "node:test";
import {LazyTerrain, CELL, standingCell} from "@/ark-control/terrain";
import {openIsland} from "@/ark-control/islands";
import {abilitiesOf} from "@/ark-control/species";
import {NO_INPUT, type ControlInput} from "@/ark-control/movement";
import {surfaceY} from "@/ark-control/rules";
import {ControlMover, ControlWorld} from "@/ark-scene/control/mover";
import {PracticeRoom} from "@/ark-practice/room";
import {behaviourProfile} from "@/ark-scene/behaviour-profile";
import {floatLine} from "@/ark-scene/sea-depth";
import {wadeDepth as sceneWade} from "@/ark-scene/grounding/contact";
const q = (xs: number[], p: number) => { if (!xs.length) return NaN; const a = xs.slice().sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.floor(p * a.length))]; };
const cm = (v: number) => Number.isFinite(v) ? (v * 100).toFixed(1) : String(v);
const rep = (name: string, xs: number[], extra = "") => console.log(`${name}: n=${xs.length} median ${cm(q(xs, 0.5))} p95 ${cm(q(xs, 0.95))} max ${cm(q(xs, 1))} cm ${extra}`);
type Pose = {x: number; y: number; z: number; mode: string};
test("water", async () => {
    const source = await openIsland("wild", {code: "probe"});
    const t = new LazyTerrain(source, 1 << 21);
    const s = source.sampler as any;
    const depthAt = (x: number, z: number) => Math.max(s.waterDepth(x, z), 0);
    const bed = (x: number, z: number) => s.heightAt(x, z);
    const levelAt = (x: number, z: number) => bed(x, z) + depthAt(x, z);
    const world = ControlWorld.of({wild: {terrain: t}});
    let seed = 9; const r = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    const water: Array<{x: number; z: number; fresh: boolean}> = [];
    for (let i = 0; i < 4000000 && (water.filter((w) => w.fresh).length < 400 || water.length < 1500); i++) {
        const x = (r() * 2 - 1) * source.half * 0.98, z = (r() * 2 - 1) * source.half * 0.98;
        const d = depthAt(x, z);
        if (d > 0.02) { const fresh = levelAt(x, z) > 0.01; if (fresh || water.length < 1100) water.push({x, z, fresh}); }
    }
    const fresh = water.filter((w) => w.fresh), sea = water.filter((w) => !w.fresh);
    console.log("water points", water.length, "fresh", fresh.length);
    {
        const e = (ws: typeof water) => ws.map((w) => { const c = standingCell(t, w.x, w.z, "swim").cell!; return Math.abs((c.depth > 0 ? surfaceY(c) : c.height) - levelAt(w.x, w.z)); });
        rep("surface line vs drawn (sea)", e(sea)); rep("surface line vs drawn (river/lake)", e(fresh));
        const d = (ws: typeof water) => ws.map((w) => Math.abs(standingCell(t, w.x, w.z, "swim").cell!.depth - depthAt(w.x, w.z)));
        rep("depth vs drawn (river/lake)", d(fresh));
    }
    // Drivers: live (the page's ControlMover, every pose through the server's own check) and practice.
    let n = 0;
    const live = (slug: string, x: number, z: number, yaw: number, start?: {y: number; mode: string}) => {
        let clock = 0;
        const m = new ControlMover(world, {id: `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`, slug, zone: t.cell(x, z)!.zone, area: null}, {x, z, yaw, ...(start ?? {})} as never, {selfCheck: true, now: () => clock});
        return {step: (i: ControlInput): Pose => { clock += 1000 / 60; const p = m.step(i, 1 / 60); return {x: p.x, y: p.y, z: p.z, mode: p.mode}; }, corrections: () => (m as any).corrections as number};
    };
    const practice = (slug: string, x: number, z: number, yaw: number, start?: {y: number; mode: string}) => {
        let now = 0;
        const room = new PracticeRoom({animal: {id: `p-${++n}`, slug, zone: t.cell(x, z)!.zone, area: null}, start: {x, z, yaw, ...(start ? {y: start.y} : {})}, terrain: t, now: 0, colliders: (s.colliders ?? null), waterSurface: s.waterSurfaceSmooth ? (a: number, b: number) => s.waterSurfaceSmooth(a, b) : null});
        return {step: (i: ControlInput): Pose => { now += 1000 / 60; const f = room.step(i, 1 / 60, now); return {x: f.x, y: f.y, z: f.z, mode: f.mode}; }, corrections: () => 0};
    };
    const drivers = {live, practice};
    const shoreOf = (w: {x: number; z: number}) => {
        let best: {x: number; z: number; d: number} | null = null;
        for (let k = 0; k < 48; k++) { const th = (k / 48) * Math.PI * 2; for (let d = 0.25; d < 10; d += 0.1) { const x = w.x + Math.sin(th) * d, z = w.z + Math.cos(th) * d; if (depthAt(x, z) <= 0) { if (!best || d < best.d) best = {x, z, d}; break; } } }
        return best;
    };
    const sink = (slug: string) => { const a = abilitiesOf(slug); return floatLine(behaviourProfile(slug).water ?? (a.body === "b" ? "bird" : "mammal")) * a.height; };
    for (const [dn, make] of Object.entries(drivers)) {
        console.log(`---- ${dn}`);
        // Paddlers: where they ride vs the scene's float line under the drawn surface.
        for (const slug of ["mallard", "mute-swan", "european-otter", "red-fox"]) {
            const off: number[] = []; let corr = 0;
            for (const w of water.filter((w) => depthAt(w.x, w.z) > 1).slice(0, 25)) {
                let d; try { d = make(slug, w.x, w.z, r() * 6.28); } catch { continue; }
                for (let i = 0; i < 90; i++) { const p = d.step({...NO_INPUT, dirX: Math.sin(i / 30), dirZ: Math.cos(i / 30), amount: 0.6}); if (p.mode === "paddle" && i > 10) off.push(Math.abs((levelAt(p.x, p.z) - p.y) - Math.min(sink(slug), depthAt(p.x, p.z) - 0.05))); }
                corr += d.corrections();
            }
            rep(`${slug} afloat: |its depth under the drawn surface − the scene's float line| (${cm(sink(slug))} cm)`, off, `corrections ${corr}`);
        }
        // Divers: down to the drawn bed.
        for (const slug of ["gentoo-penguin", "european-otter", "atlantic-salmon"]) {
            const gap: number[] = []; let through = 0, poses = 0, corr = 0;
            for (const w of water.filter((w) => depthAt(w.x, w.z) > 1.5 && depthAt(w.x, w.z) < 6).slice(0, 25)) {
                const a = abilitiesOf(slug);
                let d; try { d = make(slug, w.x, w.z, 0, {y: levelAt(w.x, w.z) - Math.max(0.3, a.height + 0.1), mode: "swim"}); } catch { continue; }
                let p: Pose = {x: w.x, y: 0, z: w.z, mode: "swim"};
                for (let i = 0; i < 60 * 20; i++) { p = d.step({...NO_INPUT, vertical: -1, dirX: 0.3, dirZ: 0, amount: 0.2}); if (p.mode === "swim") { poses++; if (p.y < bed(p.x, p.z) - 0.005) through++; } }
                if (p.mode === "swim") gap.push(p.y - bed(p.x, p.z));
                corr += d.corrections();
            }
            rep(`${slug} dived 20 s: its base over the drawn bed`, gap, `poses under the drawn bed ${through}/${poses}, corrections ${corr}`);
        }
        // Fish rising: its back vs the drawn surface.
        {
            const slug = "atlantic-salmon", a = abilitiesOf(slug); const over: number[] = []; let corr = 0;
            for (const w of water.filter((w) => depthAt(w.x, w.z) > 1).slice(0, 25)) {
                let d; try { d = make(slug, w.x, w.z, 0, {y: levelAt(w.x, w.z) - 0.6, mode: "swim"}); } catch { continue; }
                let top = -Infinity;
                for (let i = 0; i < 300; i++) { const p = d.step({...NO_INPUT, vertical: 1, dirX: 1, dirZ: 0, amount: 0.3}); top = Math.max(top, p.y + a.height - levelAt(p.x, p.z)); }
                over.push(top); corr += d.corrections();
            }
            rep(`salmon swimming up: its back − the drawn surface (scene keeps it −8)`, over, `corrections ${corr}`);
        }
        // Ashore, straight at the nearest drawn shore from 3–9 m out.
        for (const slug of ["mallard", "european-otter", "gentoo-penguin", "red-fox", "atlantic-salmon"]) {
            const a = abilitiesOf(slug);
            let runs = 0, out = 0, stopped = 0, corr = 0; const whys: Record<string, number> = {}; const exitDepth: number[] = []; const stopGap: number[] = [];
            for (const w of water) {
                if (runs >= 25) break;
                const sh = shoreOf(w); if (!sh || sh.d < 3) continue;
                const lx = sh.x + (sh.x - w.x) / sh.d * 1.5, lz = sh.z + (sh.z - w.z) / sh.d * 1.5;
                const land = t.cell(lx, lz); if (!land || !(land.flags & CELL.WALK) || land.depth > 0) continue;
                let d; try { d = make(slug, w.x, w.z, Math.atan2(sh.x - w.x, sh.z - w.z), a.gills ? {y: levelAt(w.x, w.z) - a.height - 0.1, mode: "swim"} : undefined); } catch { continue; }
                runs++;
                const tx = sh.x + (sh.x - w.x) / sh.d * 3, tz = sh.z + (sh.z - w.z) / sh.d * 3;
                let p: Pose = {x: w.x, y: 0, z: w.z, mode: "?"}; let wasWet = true; let first: number | null = null;
                for (let i = 0; i < 60 * 25; i++) {
                    const dx = tx - p.x, dz = tz - p.z, dd = Math.hypot(dx, dz) || 1;
                    p = d.step({...NO_INPUT, dirX: (tx - (i ? p.x : w.x)) / dd, dirZ: (tz - (i ? p.z : w.z)) / dd, amount: 1});
                    const wet = p.mode === "swim" || p.mode === "paddle";
                    if (wasWet && !wet && first === null) first = depthAt(p.x, p.z);
                    wasWet = wet;
                    if (p.mode === "ground") break;
                }
                corr += d.corrections();
                if (first !== null) { out++; exitDepth.push(first); }
                else { stopped++; stopGap.push(Math.hypot(p.x - sh.x, p.z - sh.z)); if (a.gills) whys[`depth ${cm(depthAt(p.x, p.z))}`] = 0; }
            }
            const target = a.gills ? `its water ${cm(a.height + 0.05)}` : `scene wade ${cm(sceneWade(a.height, behaviourProfile(slug).water))}`;
            rep(`${slug} ashore: ${runs} runs, out ${out}, stopped in the water ${stopped}; drawn depth where it found its feet (${target})`, exitDepth, `corrections ${corr}`);
            rep(`   ${slug} stopped: its distance to the drawn shore`, stopGap, a.gills ? `drawn depth there: ${Object.keys(whys).slice(0, 8).join(", ")}` : "");
        }
        // Waders out into the water till they stop.
        for (const slug of ["grey-heron", "red-fox"]) {
            const a = abilitiesOf(slug); const depth: number[] = []; let runs = 0, corr = 0; const modes: Record<string, number> = {};
            for (const w of water.filter((w) => depthAt(w.x, w.z) > 1.2)) {
                if (runs >= 25) break;
                const sh = shoreOf(w); if (!sh || sh.d < 3) continue;
                const sx = sh.x + (sh.x - w.x) / sh.d * 1.0, sz = sh.z + (sh.z - w.z) / sh.d * 1.0;
                const land = t.cell(sx, sz); if (!land || !(land.flags & CELL.WALK) || land.depth > 0) continue;
                let d; try { d = make(slug, sx, sz, Math.atan2(w.x - sx, w.z - sz)); } catch { continue; }
                runs++;
                let p: Pose = {x: sx, y: 0, z: sz, mode: "ground"}; let deepest = 0;
                for (let i = 0; i < 60 * 25; i++) { const dx = w.x - p.x, dz = w.z - p.z, dd = Math.hypot(dx, dz) || 1; if (dd < 0.1) break; p = d.step({...NO_INPUT, dirX: (w.x - (i ? p.x : sx)) / dd, dirZ: (w.z - (i ? p.z : sz)) / dd, amount: 0.5}); if (p.mode === "wade" || p.mode === "ground") deepest = Math.max(deepest, depthAt(p.x, p.z)); if (p.mode === "paddle") break; }
                modes[p.mode] = (modes[p.mode] ?? 0) + 1; depth.push(deepest); corr += d.corrections();
            }
            rep(`${slug} wading out: the deepest drawn water it stood in (scene wade ${cm(sceneWade(a.height, behaviourProfile(slug).water))})`, depth, `${JSON.stringify(modes)} corrections ${corr}`);
        }
    }
});

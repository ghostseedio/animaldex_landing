import test from "node:test";
import {LazyTerrain, CELL, standingCell, type Terrain} from "@/ark-control/terrain";
import {islandSource} from "@/ark-control/islands";
import {abilitiesOf} from "@/ark-control/species";
import {NO_INPUT, type ControlInput} from "@/ark-control/movement";
import {surfaceY} from "@/ark-control/rules";
import {ControlMover, ControlWorld} from "@/ark-scene/control/mover";
import {PracticeRoom} from "@/ark-practice/room";
import {CentredTerrain} from "@/ark-practice/terrain";
import {behaviourProfile} from "@/ark-scene/behaviour-profile";
import {floatLine} from "@/ark-scene/sea-depth";
import {wadeDepth as sceneWade} from "@/ark-scene/grounding/contact";

const OPEN = ["aquarium-1", "aquarium-2", "aviaries-1", "aviaries-2", "aviaries-3", "aviaries-4", "aviaries-5", "bears_wolves-1", "bears_wolves-3", "bears_wolves-4", "big_cats-3", "childrens_farm-1", "childrens_farm-2", "hoofstock_paddocks-1", "hoofstock_paddocks-2", "insect_house-1", "nocturnal_house-1", "nocturnal_house-2", "penguin_seal_pools-1", "primate_house-1", "primate_house-2", "reptile_house-1", "reptile_house-2", "reptile_house-3", "safari_desert-1", "safari_forest-1", "safari_plains-1", "safari_river-1", "safari_tigers-1", "small_mammals-1", "small_mammals-2", "small_mammals-3", "small_mammals-4", "zoo_carnivores-3", "zoo_dome-1", "zoo_owls-1", "zoo_owls-2", "zoo_owls-3", "zoo_raptors-2", "zoo_raptors-3", "zoo_river-1", "zoo_snakes-1", "zoo_tortoises-1", "zoo_waders-1", "zoo_walkabout-1", "zoo_wetland-1"];
const CENTRE = {x: 601.2, z: -249};
const q = (xs: number[], p: number) => { if (!xs.length) return NaN; const a = xs.slice().sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.floor(p * a.length))]; };
const cm = (v: number) => Number.isFinite(v) ? (v * 100).toFixed(1) : String(v);
const rep = (name: string, xs: number[], extra = "") => console.log(`${name}: n=${xs.length} median ${cm(q(xs, 0.5))} p95 ${cm(q(xs, 0.95))} max ${cm(q(xs, 1))} cm ${extra}`);
type Pose = {x: number; y: number; z: number; mode: string};
type Drawn = {wet: boolean; level: number; bed: number; kind: string};

test("town water", async () => {
    const {townWorldSampler} = await import("@/ark-scene/islands/town/sampler");
    const {townColliderSet} = await import("@/ark-scene/islands/town/colliders");
    const {zooLayout} = await import("@/ark-scene/islands/town/areas");
    const {townPlan} = await import("@/ark-scene/islands/town/plan");
    const {raisedPool, raisedPoolLevel} = await import("@/ark-scene/islands/town/raised-pool");
    const {isPenguinPool, penguinPool, penguinFloorAt} = await import("@/ark-scene/islands/town/penguin-pool");
    const {townHeight} = await import("@/ark-scene/islands/town/ground");
    const {townWaterSurface} = await import("@/ark-scene/islands/town/drawn-ground");
    const {inPoly, toLocal} = await import("@/ark-scene/islands/town/geom");
    const {setIslandWater} = await import("@/ark-scene/water-level");
    const {townWaterLevel} = await import("@/ark-scene/islands/town/drawn-ground");
    setIslandWater({level: townWaterLevel, surface: townWaterSurface});
    // Live: the server's own town (frame at 0, 0).
    const liveSampler = townWorldSampler(OPEN, {x: 0, z: 0}, townColliderSet(OPEN, {x: 0, z: 0}));
    const source = await islandSource("town", liveSampler, {open: OPEN, code: "probe"});
    const live = new LazyTerrain(source, 1 << 21);
    // Practice: the page's (world frame round CENTRE), as practice-panel builds it.
    const pColliders = townColliderSet(OPEN, CENTRE);
    const pSampler = townWorldSampler(OPEN, CENTRE, pColliders);
    const {practiceTownPens} = await import("@/ark-practice/terrain");
    const pPens = await practiceTownPens(pSampler, OPEN, CENTRE).catch(async () => { const src = await islandSource("town", pSampler, {open: OPEN}); return src as never; });
    const practice = new CentredTerrain("town", pSampler.half ?? 300, pSampler, CENTRE, pPens as never);
    // The drawn water at a town-frame point.
    const pools = zooLayout(OPEN, townPlan()).enclosures.filter((e) => raisedPool(e) && e.pool);
    const homeOf = (x: number, z: number): string | null => { for (const e of zooLayout(OPEN, townPlan()).enclosures) if (e.mask && inPoly(e.mask, x, z)) return e.id; return null; };
    const drawn = (x: number, z: number): Drawn => {
        for (const e of pools) {
            if (isPenguinPool(e)) {
                const p = penguinPool(e); const l = toLocal(p.box, x, z);
                if (l.x >= p.pool.x0 && l.x <= p.pool.x1 && l.z >= p.pool.z0 && l.z <= p.pool.z1) return {wet: true, level: p.level, bed: penguinFloorAt(p, l.x, l.z), kind: "penguin"};
            } else if (inPoly(e.pool!, x, z)) {
                let g = -Infinity; for (const c of e.pool!) g = Math.max(g, townHeight(c.x, c.z));
                return {wet: true, level: raisedPoolLevel(e)!, bed: g + 0.1, kind: "raised"};
            }
        }
        const s = townWaterSurface(x, z); const g = townHeight(x, z);
        if (s !== null && s - g > 0.005) return {wet: true, level: s, bed: g, kind: "fresh"};
        return {wet: false, level: g, bed: g, kind: "dry"};
    };
    let seed = 7; const r = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    // Points: in and round every pool, and along the town's fresh water.
    const pts: Array<{x: number; z: number; d: Drawn}> = [];
    for (const e of pools) {
        const xs = e.pool!.map((c) => c.x), zs = e.pool!.map((c) => c.z);
        for (let i = 0; i < 1500; i++) { const x = Math.min(...xs) - 1.5 + r() * (Math.max(...xs) - Math.min(...xs) + 3), z = Math.min(...zs) - 1.5 + r() * (Math.max(...zs) - Math.min(...zs) + 3); pts.push({x, z, d: drawn(x, z)}); }
    }
    let fresh = 0;
    for (let i = 0; i < 3e6 && fresh < 3000; i++) {
        const x = (r() * 2 - 1) * 295, z = (r() * 2 - 1) * 295;
        const s = townWaterSurface(x, z); if (s === null) continue;
        // near the edge: within 1.5 m of dry
        const d = drawn(x, z); if (d.kind !== "fresh" && d.kind !== "dry") continue;
        pts.push({x, z, d}); fresh++;
    }
    console.log("pools", pools.map((e) => `${e.id}${isPenguinPool(e) ? "(penguin)" : ""}`).join(" "), "points", pts.length);
    const terrains: Record<string, {t: Terrain; off: {x: number; z: number}}> = {live: {t: live, off: {x: 0, z: 0}}, practice: {t: practice as unknown as Terrain, off: CENTRE}};
    for (const [name, {t, off}] of Object.entries(terrains)) {
        console.log(`---- ${name} (static)`);
        for (const kind of ["penguin", "raised", "fresh"]) {
            const wet = pts.filter((p) => p.d.kind === kind);
            const surf: number[] = [], depth: number[] = []; let dryThere = 0;
            for (const p of wet) {
                const c = standingCell(t, p.x + off.x, p.z + off.z, "swim").cell; if (!c) continue;
                if (!(c.depth > 0)) { dryThere++; continue; }
                surf.push(Math.abs(surfaceY(c) - p.d.level)); depth.push(Math.abs(c.depth - (p.d.level - p.d.bed)));
            }
            rep(`${kind}: surface vs drawn`, surf, `(dry in the control at ${dryThere} of ${wet.length} drawn-wet points)`);
            rep(`${kind}: depth vs drawn`, depth);
        }
        let wetOnDry = 0, dryN = 0;
        for (const p of pts.filter((p) => p.d.kind === "dry")) { const c = standingCell(t, p.x + off.x, p.z + off.z, "ground").cell; if (!c) continue; dryN++; if (c.depth > 0) wetOnDry++; }
        console.log(`drawn-dry points near water read wet: ${wetOnDry}/${dryN}`);
    }
    // Animals.
    const world = ControlWorld.of({town: {terrain: live}});
    let n = 0;
    const mk = {
        live: (slug: string, x: number, z: number, yaw: number, start?: {y: number; mode: string}) => {
            let clock = 0;
            const m = new ControlMover(world, {id: `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`, slug, zone: live.cell(x, z)!.zone, area: homeOf(x, z) ? "zoo" : null, enclosure: homeOf(x, z)} as never, {x, z, yaw, ...(start ?? {})} as never, {selfCheck: true, now: () => clock});
            return {step: (i: ControlInput): Pose => { clock += 1000 / 60; const p = m.step(i, 1 / 60); return {x: p.x, y: p.y, z: p.z, mode: p.mode}; }, corrections: () => (m as any).corrections as number};
        },
        practice: (slug: string, x: number, z: number, yaw: number, start?: {y: number; mode: string}) => {
            let now = 0;
            const room = new PracticeRoom({animal: {id: `p-${++n}`, slug, zone: practice.cell(x + CENTRE.x, z + CENTRE.z)!.zone, area: homeOf(x, z) ? "zoo" : null, enclosure: homeOf(x, z)} as never, start: {x: x + CENTRE.x, z: z + CENTRE.z, yaw, ...(start ? {y: start.y} : {})}, terrain: practice as never, now: 0, colliders: ((practice as any).colliders ?? pColliders) as never, waterSurface: (a: number, b: number) => pSampler.waterSurface!(a, b)});
            return {step: (i: ControlInput): Pose => { now += 1000 / 60; if (process.env.FRESH !== "0") (room as any).meters = {...(room as any).meters, stamina: 1, lyingUntil: 0}; const f = room.step(i, 1 / 60, now); return {x: f.x - CENTRE.x, y: f.y, z: f.z - CENTRE.z, mode: f.mode}; }, corrections: () => 0};
        }
    };
    const sink = (slug: string) => { const a = abilitiesOf(slug); return floatLine(behaviourProfile(slug).water ?? (a.body === "b" ? "bird" : "mammal")) * a.height; };
    const deepPen = pts.filter((p) => p.d.kind === "penguin" && p.d.level - p.d.bed > 1.2);
    const raisedPts = pts.filter((p) => p.d.kind === "raised");
    const freshDeep = pts.filter((p) => p.d.kind === "fresh" && p.d.level - p.d.bed > 0.8);
    for (const [dn, make] of Object.entries(mk)) {
        console.log(`---- ${dn} (animals)`);
        for (const [slug, where, label] of [["gentoo-penguin", deepPen, "penguin pool"], ["california-sea-lion", deepPen, "penguin pool"], ["asian-small-clawed-otter", raisedPts, "raised pool"], ["mallard", freshDeep, "canal/ponds"], ["mallard", raisedPts, "raised pool"]] as const) {
            const off: number[] = []; let corr = 0, runs = 0; const modes: Record<string, number> = {}; const moved: number[] = [];
            for (const w of (where as typeof pts).slice(0, 12)) {
                let d; try { d = make(slug, w.x, w.z, r() * 6.28, {y: w.d.level - 0.05, mode: "paddle"}); } catch (e) { modes[`throw ${String(e).slice(0, 40)}`] = 1; continue; }
                runs++;
                for (let i = 0; i < 90; i++) { const p = d.step({...NO_INPUT, dirX: Math.sin(i / 30), dirZ: Math.cos(i / 30), amount: 0.3}); if (i === 89) { modes[p.mode] = (modes[p.mode] ?? 0) + 1; moved.push(Math.hypot(p.x - w.x, p.z - w.z)); } const dw = drawn(p.x, p.z); if ((p.mode === "paddle") && i > 10 && dw.wet) off.push(Math.abs((dw.level - p.y) - Math.min(sink(slug), dw.level - dw.bed - 0.05))); }
                corr += d.corrections();
            }
            rep(`${slug} in the ${label} afloat: |depth under drawn surface − float line ${cm(sink(slug))}|`, off, `runs ${runs} end modes ${JSON.stringify(modes)} corrections ${corr} moved median ${q(moved, 0.5)?.toFixed(2)} m`);
        }
        // Out of the pools: from the middle straight at the nearest side, 12 s.
        for (const [slug, kind] of [["gentoo-penguin", "penguin"], ["african-penguin", "penguin"], ["california-sea-lion", "penguin"], ["harbor-seal", "penguin"], ["asian-small-clawed-otter", "raised"], ["european-otter", "raised"], ["brown-bear", "raised"], ["polar-bear", "raised"], ["chimpanzee", "raised"], ["ring-tailed-lemur", "raised"], ["mallard", "raised"]] as const) {
            let runs = 0, out = 0, corr = 0; const ends: Record<string, number> = {}; const rimOver: number[] = [];
            for (const e of pools.filter((e) => (kind === "penguin") === isPenguinPool(e))) {
                const fr = isPenguinPool(e) ? penguinPool(e).box : e.slot.at;
                const box = isPenguinPool(e) ? penguinPool(e).pool : (() => { const l = e.pool!.map((c) => toLocal(e.slot.at, c.x, c.z)); return {x0: Math.min(...l.map((c) => c.x)), x1: Math.max(...l.map((c) => c.x)), z0: Math.min(...l.map((c) => c.z)), z1: Math.max(...l.map((c) => c.z))}; })();
                const beach = isPenguinPool(e) ? penguinPool(e).beach : null;
                const dirs: number[][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
                if (beach) { const bx = box.x1 + 1.2 - (box.x0 + box.x1) / 2, bz = (beach.z0 + beach.z1) / 2 - (box.z0 + box.z1) / 2, l = Math.hypot(bx, bz); dirs.push([bx / l, bz / l]); }
                for (const [ux, uz] of dirs) {
                    const lx = (box.x0 + box.x1) / 2, lz = (box.z0 + box.z1) / 2;
                    const c = Math.cos(fr.rot), sn = Math.sin(fr.rot);
                    const x = fr.x + lx * c - lz * sn, z = fr.z + lx * sn + lz * c;
                    const dx = ux * c - uz * sn, dz = ux * sn + uz * c;
                    const dw0 = drawn(x, z); if (!dw0.wet) continue;
                    let d; try { d = make(slug, x, z, Math.atan2(dx, dz), {y: dw0.level - 0.05, mode: "paddle"}); } catch { continue; }
                    runs++;
                    let p: Pose = {x, y: 0, z, mode: "paddle"}; let top = -Infinity;
                    for (let i = 0; i < 60 * (kind === "penguin" ? 40 : 12); i++) { p = d.step({...NO_INPUT, dirX: dx, dirZ: dz, amount: 1}); const dw = drawn(p.x, p.z); if (!dw.wet) top = Math.max(top, p.y - dw0.level); }
                    const dw = drawn(p.x, p.z);
                    if (!dw.wet && (p.mode === "ground" || p.mode === "wade")) { out++; rimOver.push(top); }
                    if (ux !== 0 && uz !== 0) ends[`beach:${!dw.wet && (p.mode === "ground" || p.mode === "wade") ? "out" : "in"}`] = (ends[`beach:${!dw.wet && (p.mode === "ground" || p.mode === "wade") ? "out" : "in"}`] ?? 0) + 1;
                    ends[`${p.mode}${dw.wet ? "@water" : "@land"}`] = (ends[`${p.mode}${dw.wet ? "@water" : "@land"}`] ?? 0) + 1;
                    if (process.env.FAILS === slug && !(!dw.wet && (p.mode === "ground" || p.mode === "wade"))) console.log("   FAIL", e.id, ux.toFixed(2), uz.toFixed(2), p.mode, "y-level", (p.y - dw0.level).toFixed(2));
                    corr += d.corrections();
                }
            }
            rep(`${slug} out of the ${kind} pool: ${out} of ${runs} out; highest over the water outside it`, rimOver, `${JSON.stringify(ends)} corrections ${corr}`);
        }
        // Divers to the drawn bed in the penguin pool.
        for (const slug of ["gentoo-penguin", "california-sea-lion"]) {
            const gap: number[] = []; let through = 0, poses = 0, corr = 0;
            for (const w of deepPen.slice(0, 12)) {
                let d; try { d = make(slug, w.x, w.z, 0, {y: w.d.level - 0.4, mode: "swim"}); } catch (e) { if (gap.length === 0 && poses === 0) console.log(`   ${dn} ${slug} start refused: ${String(e).slice(0, 120)}`); continue; }
                let p: Pose = {x: w.x, y: 0, z: w.z, mode: "swim"};
                for (let i = 0; i < 60 * 10; i++) { p = d.step({...NO_INPUT, vertical: -1, dirX: 0.2, dirZ: 0, amount: 0.15}); const dw = drawn(p.x, p.z); if (p.mode === "swim" && dw.wet) { poses++; if (p.y < dw.bed - 0.005) through++; } }
                const dw = drawn(p.x, p.z); if (p.mode === "swim" && dw.wet) gap.push(p.y - dw.bed); else if (gap.length === 0) console.log(`   ${dn} ${slug} ended ${p.mode} y-level ${(p.y - w.d.level).toFixed(2)} drawn ${dw.kind}`);
                corr += d.corrections();
            }
            rep(`${slug} dived 10 s in the penguin pool: base over the drawn bed`, gap, `under the drawn bed ${through}/${poses} corrections ${corr}`);
        }
    }
});

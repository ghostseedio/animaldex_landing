import test from "node:test";
import {LazyTerrain, standingCell, type Terrain} from "@/ark-control/terrain";
import {islandSource} from "@/ark-control/islands";
import {surfaceY} from "@/ark-control/rules";
import {NO_INPUT} from "@/ark-control/movement";
import {ControlMover, ControlWorld} from "@/ark-scene/control/mover";
import {PracticeRoom} from "@/ark-practice/room";
import {CentredTerrain} from "@/ark-practice/terrain";
const OPEN = ["aviaries-1", "aviaries-2", "bears_wolves-1", "childrens_farm-1", "hoofstock_paddocks-1", "hoofstock_paddocks-2", "safari_plains-1", "small_mammals-1", "zoo_waders-1", "zoo_wetland-1", "zoo_walkabout-1", "big_cats-3"];
const CENTRE = {x: 601.2, z: -249};
const q = (xs: number[], p: number) => { if (!xs.length) return NaN; const a = xs.slice().sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.floor(p * a.length))]; };
const cm = (v: number) => (Number.isFinite(v) ? (v * 100).toFixed(1) : String(v));
const rep = (name: string, xs: number[], extra = "") => console.log(`${name}: n=${xs.length} median ${cm(q(xs, 0.5))} p95 ${cm(q(xs, 0.95))} max ${cm(q(xs, 1))} cm ${extra}`);
type Tri = number[];
const triY = (t: Tri, x: number, z: number): number | null => {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = t;
    const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    if (Math.abs(d) < 1e-12) return null;
    const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d;
    const v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d;
    const w = 1 - u - v;
    if (u < -1e-9 || v < -1e-9 || w < -1e-9) return null;
    return u * ay + v * by + w * cy;
};
test("waterholes", async () => {
    const {townWorldSampler} = await import("@/ark-scene/islands/town/sampler");
    const {townColliderSet} = await import("@/ark-scene/islands/town/colliders");
    const {zooLayout, zooSpotsOf} = await import("@/ark-scene/islands/town/areas");
    const {townPlan} = await import("@/ark-scene/islands/town/plan");
    const {ZOO_TYPES} = await import("@/ark-scene/islands/town/zoo-types").catch(async () => await import("@/ark-scene/islands/town/areas") as any);
    const {dressPaddock} = await import("@/ark-scene/islands/town/render/zoo-habitat");
    const {Geo} = await import("@/ark-scene/islands/town/render/kit");
    const {townHeight} = await import("@/ark-scene/islands/town/ground");
    const {inPoly} = await import("@/ark-scene/islands/town/geom");
    const live = new LazyTerrain(await islandSource("town", townWorldSampler(OPEN, {x: 0, z: 0}, townColliderSet(OPEN, {x: 0, z: 0})), {open: OPEN, code: "probe"}), 1 << 21);
    const pC = townColliderSet(OPEN, CENTRE);
    const pS = townWorldSampler(OPEN, CENTRE, pC);
    const mod: any = await import("@/ark-practice/terrain");
    const pens = typeof mod.practiceTownPens === "function" ? await mod.practiceTownPens(pS, OPEN, CENTRE) : await (async () => { const s: any = await islandSource("town", pS, {open: OPEN}); return {penAt: s.penAt, pens: s.pens, pools: s.pools ?? null}; })();
    const practice = new CentredTerrain("town", pS.half ?? 300, pS, CENTRE, pens);
    const holes: Array<{e: string; type: string; water: Tri[]; cover: Tri[]; x0: number; x1: number; z0: number; z1: number}> = [];
    for (const e of zooLayout(OPEN, townPlan()).enclosures) {
        if (e.shared) continue;
        const water = new Geo(), cover = new Geo(), solid = new Geo();
        const plot = dressPaddock(e as never, zooSpotsOf(e), solid, water, townHeight, cover);
        if (!plot) continue;
        const tris: Tri[] = []; for (let i = 0; i < water.pos.length; i += 9) tris.push(water.pos.slice(i, i + 9));
        const ctris: Tri[] = []; for (let i = 0; i < solid.pos.length; i += 9) ctris.push(solid.pos.slice(i, i + 9));
        // group water tris into fans by proximity of their first vertex (the fan middle)
        const groups = new Map<string, Tri[]>();
        for (const t of tris) { const k = `${t[0].toFixed(2)},${t[2].toFixed(2)}`; (groups.get(k) ?? groups.set(k, []).get(k)!).push(t); }
        for (const g of groups.values()) {
            if (g.length < 12) continue;
            const xs = g.flatMap((t) => [t[0], t[3], t[6]]), zs = g.flatMap((t) => [t[2], t[5], t[8]]);
            holes.push({e: e.id, type: e.type, water: g, cover: ctris, x0: Math.min(...xs) - 0.8, x1: Math.max(...xs) + 0.8, z0: Math.min(...zs) - 0.8, z1: Math.max(...zs) + 0.8});
        }
    }
    console.log("waterholes", holes.map((h) => `${h.e}:${h.type}`).join(" "));
    let seed = 3; const r = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    const drawn = (h: typeof holes[number], x: number, z: number) => {
        let wy: number | null = null; for (const t of h.water) { const y = triY(t, x, z); if (y !== null) { wy = y; break; } }
        // (The visible bottom: the highest drawn surface under the water there, else the highest over it.)
        let under = -Infinity, over = Infinity; for (const t of h.cover) { const y = triY(t, x, z); if (y === null) continue; if (wy !== null && y < wy - 0.002) under = Math.max(under, y); else over = Math.min(over, y); }
        const wet = wy !== null && under > -Infinity && over === Infinity;
        const by = wet ? under : over;
        return {wet, level: wy ?? NaN, bed: by};
    };
    const pts: Array<{x: number; z: number; d: ReturnType<typeof drawn>; type: string}> = [];
    for (const h of holes) for (let i = 0; i < 600; i++) { const x = h.x0 + r() * (h.x1 - h.x0), z = h.z0 + r() * (h.z1 - h.z0); pts.push({x, z, d: drawn(h, x, z), type: h.type}); }
    for (const [name, t, o] of [["live", live, {x: 0, z: 0}], ["practice", practice, CENTRE]] as const) {
        let wetDry = 0, dryWet = 0, wetN = 0, dryN = 0; const surf: number[] = [], depth: number[] = [];
        for (const p of pts) {
            const c = standingCell(t as unknown as Terrain, p.x + o.x, p.z + o.z, "wade").cell; if (!c) continue;
            if (p.d.wet) { wetN++; if (!(c.depth > 0)) { wetDry++; continue; } surf.push(Math.abs(surfaceY(c) - p.d.level)); depth.push(Math.abs(c.depth - (p.d.level - p.d.bed))); }
            else { dryN++; if (c.depth > 0) { dryWet++; if (process.env.DRYWET && name === "live") { const h = holes.find((h) => p.x >= h.x0 && p.x <= h.x1 && p.z >= h.z0 && p.z <= h.z1)!; let wy: number | null = null; for (const t2 of h.water) { const y = triY(t2, p.x, p.z); if (y !== null) { wy = y; break; } } const tops = h.cover.map((tr) => triY(tr, p.x, p.z)).filter((y) => y !== null) as number[]; console.log("   drywet depth", c.depth.toFixed(3), "water", wy === null ? "none" : (wy - townHeight(p.x, p.z)).toFixed(3), "tops", tops.map((y) => (y - townHeight(p.x, p.z)).toFixed(3)).join(",")); } } }
        }
        if (process.env.SAMPLE && name === "live") { let k = 0; for (const p of pts) { if (!p.d.wet || k++ > 12) continue; const c = standingCell(t as unknown as Terrain, p.x, p.z, "wade").cell!; const h = holes.find((h) => p.x >= h.x0 && p.x <= h.x1 && p.z >= h.z0 && p.z <= h.z1)!; console.log("   covers", h.cover.map((tr) => triY(tr, p.x, p.z)).filter((y) => y !== null).map((y) => (y! - townHeight(p.x, p.z)).toFixed(3)).join(",")); console.log("   pt", p.x.toFixed(2), p.z.toFixed(2), "drawn lvl", p.d.level.toFixed(3), "bed", p.d.bed.toFixed(3), "| ctl surf", c.surface?.toFixed(3), "bed", c.height.toFixed(3), "depth", c.depth.toFixed(3), "| townH", townHeight(p.x, p.z).toFixed(3)); } }
        console.log(`---- ${name}: drawn-wet read dry ${wetDry}/${wetN}; drawn-dry read wet ${dryWet}/${dryN}`);
        console.log(`${name} OFF2 wet points whose depth is off by over 2 cm: ${depth.filter((d) => d > 0.02).length}, over 5 cm: ${depth.filter((d) => d > 0.05).length}`);
        rep(`${name} surface vs drawn`, surf); rep(`${name} depth vs drawn`, depth);
        { const own: number[] = []; for (const p of pts) { if (!p.d.wet || p.d.bed - townHeight(p.x, p.z) > 0.115) continue; const c = standingCell(t as unknown as Terrain, p.x + o.x, p.z + o.z, "wade").cell; if (c && c.depth > 0) own.push(Math.abs(c.depth - (p.d.level - p.d.bed))); } rep(`${name} depth vs drawn where the pond's own bed shows`, own); }
        const patchy = pts.filter((p) => p.d.wet && p.d.bed - townHeight(p.x, p.z) > 0.115).length;
        console.log(`${name} drawn-wet points whose visible bottom is a ground patch (12+ cm over the floor): ${patchy}/${pts.filter((p) => p.d.wet).length}`);
        // blocked: a body (fox-sized) on its feet refused at drawn-dry points within 0.5 m of the water? count cells blocked by the solid
        let blocked = 0, near = 0;
        let shown = 0;
        for (const p of pts) { if (p.d.wet) continue; const c = standingCell(t as unknown as Terrain, p.x + o.x, p.z + o.z, "ground").cell; if (!c) continue; near++; if (c.flags & 2) { blocked++; if (process.env.BLK && name === "practice" && shown++ < 6) { const lc = live.cell(p.x, p.z)!; console.log("   blk", p.x.toFixed(2), p.z.toFixed(2), "practice cell h", c.height.toFixed(2), "d", c.depth, "fl", c.flags, "| live fl", lc.flags, "h", lc.height.toFixed(2), "| pS.blocked", pS.blocked(p.x + o.x, p.z + o.z, 0), "colliders", pC.list.filter((k: any) => Math.hypot(k.cx - p.x - o.x, k.cz - p.z - o.z) < (k.reach ?? 1) + 0.5).map((k: any) => k.id + (k.soft ? "(soft)" : "")).join(" ")); } } }
        console.log(`${name} drawn-dry points round the water BLOCKED: ${blocked}/${near}`);
    }
    if (process.env.NOANIM) return;
    // Animals: straight at each waterhole's middle from 3 m out, 10 s, 4 sides; how many get into the drawn water; corrections.
    const world = ControlWorld.of({town: {terrain: live}});
    let n = 0;
    for (const [slug, types] of [["white-stork", ["zoo_waders"]], ["grey-heron", ["zoo_waders", "zoo_wetland"]], ["mallard", ["zoo_wetland", "zoo_waders"]], ["plains-zebra", ["hoofstock_paddocks"]], ["capybara", ["zoo_wetland", "hoofstock_paddocks"]]] as const) {
        for (const side of ["live", "practice"] as const) {
            let runs = 0, inWater = 0, corr = 0; const ends: Record<string, number> = {};
            for (const h of holes.filter((h) => types.some((ty) => h.e.startsWith(ty)))) {
                const mx = (h.x0 + h.x1) / 2, mz = (h.z0 + h.z1) / 2;
                for (const k of [0, 1, 2, 3]) {
                    const a = (k * Math.PI) / 2 + 0.3; const rad = Math.max(h.x1 - h.x0, h.z1 - h.z0) / 2 + 1.2;
                    const sx = mx + Math.cos(a) * rad, sz = mz + Math.sin(a) * rad; const yaw = Math.atan2(mx - sx, mz - sz);
                    const enc = zooLayout(OPEN, townPlan()).enclosures.find((e) => e.id === h.e)!;
                    if (enc.mask && !inPoly(enc.mask, sx, sz)) continue;
                    let step: () => any; let corrections: () => number;
                    try {
                        if (side === "live") { let clock = 0; const m = new ControlMover(world, {id: `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`, slug, zone: live.cell(sx, sz)!.zone, area: "zoo", enclosure: h.e} as never, {x: sx, z: sz, yaw} as never, {selfCheck: true, now: () => clock}); step = () => { clock += 1000 / 60; const out = m.step({...NO_INPUT, dirX: Math.sin(yaw), dirZ: Math.cos(yaw), amount: 0.6}, 1 / 60); const st = (m as any).s; (globalThis as any).__lastBlocked = st.blocked; if (st.blocked && process.env.ANIM2) { const lx = st.x + Math.sin(yaw) * 0.1, lz = st.z + Math.cos(yaw) * 0.1; const c2 = standingCell(live as any, lx, lz, "wade").cell!; (globalThis as any).__lastBlocked = [st.blocked, "ahead depth", c2.depth, "flags", c2.flags, "pen", c2.pen, "here pen", live.cell(st.x, st.z)!.pen, "mode", st.mode]; } return out; }; corrections = () => (m as any).corrections; }
                        else { let now = 0, last = 0; const room = new PracticeRoom({...(process.env.PLOG ? {log: (m: string) => console.log("   PLOG", slug, h.e, k, m)} : {}), animal: {id: `p-${++n}`, slug, zone: practice.cell(sx + CENTRE.x, sz + CENTRE.z)!.zone, area: "zoo", enclosure: h.e} as never, start: {x: sx + CENTRE.x, z: sz + CENTRE.z, yaw}, terrain: practice as never, now: 0, colliders: ((practice as any).colliders ?? pC) as never, waterSurface: (a: number, b: number) => pS.waterSurface!(a, b)}); step = () => { now += 1000 / 60; (room as any).meters = {...(room as any).meters, stamina: 1, lyingUntil: 0}; const f = room.step({...NO_INPUT, dirX: Math.sin(yaw), dirZ: Math.cos(yaw), amount: 0.6}, 1 / 60, now); last = f.corrections; (globalThis as any).__room = room; return {...f, x: f.x - CENTRE.x, z: f.z - CENTRE.z}; }; corrections = () => last; }
                    } catch (e) { ends[`throw`] = (ends.throw ?? 0) + 1; continue; }
                    runs++; let got = false; let p: any;
                    for (let i = 0; i < 600; i++) { p = step(); if (drawn(h, p.x, p.z).wet) got = true; }
                    if (got) inWater++;
                    if (process.env.PLOG && side === "practice") { const st = (globalThis as any).__room?.mover; }
                    if (process.env.PEND && side === "practice") { const c3 = standingCell(practice as any, p.x + CENTRE.x + Math.sin(yaw) * 0.3, p.z + CENTRE.z + Math.cos(yaw) * 0.3, "wade").cell!; { const room: any = (globalThis as any).__room; const mv = room.mover; const T = room.terrain; const ctx = room.ctx(); const {pathVerdict} = await import("@/ark-control/rules") as any; const ax = mv.x + Math.sin(yaw) * 0.05, az = mv.z + Math.cos(yaw) * 0.05; const h0 = standingCell(T, mv.x, mv.z, "ground", mv.y), h1 = standingCell(T, ax, az, "ground", mv.y); console.log("   core here", h0.ground.toFixed(3), "fl", h0.cell?.flags, "ahead", h1.ground.toFixed(3), "fl", h1.cell?.flags, "d", h1.cell?.depth, "path", pathVerdict(ctx.a, ctx.facts, T, {x: mv.x, y: mv.y, z: mv.z, mode: "ground"}, {x: ax, y: h1.ground, z: az, mode: "ground"}), "mv.blocked", mv.blocked, "T.pools", Boolean(T.pools)); for (const tp of mv.trail ?? []) console.log("     trail", tp.x.toFixed(2), tp.z.toFixed(2), tp.y.toFixed(3), tp.mode, pathVerdict(ctx.a, ctx.facts, T, tp, {x: ax, y: h1.ground, z: az, mode: "ground"}, 0.02)); }
                    console.log("   solids P:", ((practice as any).solids?.near(p.x + CENTRE.x, p.z + CENTRE.z, 1.5) ?? []).map((q: any) => q.id).join(" "), "| L:", ((live as any).solids?.near(p.x, p.z, 1.5) ?? []).map((q: any) => q.id).join(" ")); console.log("   prun", slug, h.e, k, "end", p.mode, "dist", Math.hypot(p.x - mx, p.z - mz).toFixed(2), "ahead depth", c3.depth, "fl", c3.flags); }
                    if (process.env.ANIM3 && side === "live" && !got) console.log("   LSTOP", slug, h.e, k, "solids", ((live as any).solids?.near(p.x, p.z, 1.5) ?? []).map((q: any) => `${q.id}[${q.kind}]`).join(" "), "pen here", live.cell(p.x, p.z)!.pen, "ahead pen", live.cell(p.x + Math.sin(yaw), p.z + Math.cos(yaw))!.pen, "ahead flags", live.cell(p.x + Math.sin(yaw), p.z + Math.cos(yaw))!.flags);
                    if (process.env.ANIM && side === "live") console.log("   run", slug, h.e, k, "blocked", JSON.stringify((globalThis as any).__lastBlocked), "end", p.mode, "dist to mid", Math.hypot(p.x - mx, p.z - mz).toFixed(2), "start", rad.toFixed(2));
                    ends[p.mode] = (ends[p.mode] ?? 0) + 1; corr += corrections();
                }
            }
            console.log(`${side} ${slug}: into the drawn water ${inWater}/${runs}, end modes ${JSON.stringify(ends)}, corrections ${corr}`);
        }
    }
});

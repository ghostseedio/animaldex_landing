#!/usr/bin/env -S npx tsx
/**
 * The wild island's flood sites (lane FLOOD-SITES, 2026-12-18; ~/AnimalDex-work/ark-env/DESIGN.md section 7): the Roblox
 * game's FloodPlan.best ported onto the v3 scene's own ground. Every 2 m cell of the positions atlas (atlas-v3.json's wild
 * mask: the engine's grid) is sampled for its ground height and fresh water surface (islands/wild/ground.ts
 * sampleWildGround, what the page draws); for each reach of fresh water (the lake, the upper river, the lower river, the
 * wetland's pools, the crater lake) the bake tries a disc round every 8 m block of its water, finds each cell's least
 * flooding rise (src/ark-scene/positions/flood-sites.ts: the minimax over paths from the reach, tapered over the rim),
 * and keeps the disc and rise FloodPlan.best would: enough ground goes under, the reach is gentle across it, it never runs
 * into the sea, and a refuge is left (the highest rise whose biggest refuge keeps ISLAND_KEEP). Then the aftermath's pools
 * (hollows the water cannot run out of: a priority flood from the reach and the outlets).
 *
 * Writes src/ark-scene/positions/flood-sites-v3.json. AnimalDex keeps a byte-identical copy (and of flood-sites.ts) in
 * supabase/functions/_shared/ark-positions/, pinned by sha256 in both repos (src/lib/ark-flood-sites.test.ts here).
 *
 *   npx tsx scripts/ark-flood-sites.mts [--out src/ark-scene/positions/flood-sites-v3.json] [--report /path/report.json]
 */
import {readFileSync, writeFileSync} from "node:fs";

const {setArkWorld} = await import("../src/ark-scene/world.ts");
setArkWorld("v3");
const G = await import("../src/ark-scene/islands/wild/ground.ts");
const F = await import("../src/ark-scene/islands/wild/fields.ts");
const C = await import("../src/ark-scene/islands/wild/crater.ts");
const P = await import("../src/ark-scene/positions/positions.ts");
const FS = await import("../src/ark-scene/positions/flood-sites.ts");

const arg = (name: string, def: string) => {
    const i = process.argv.indexOf(name);
    return i > 0 ? process.argv[i + 1] : def;
};
const OUT = arg("--out", "src/ark-scene/positions/flood-sites-v3.json");
const REPORT = arg("--report", "");
const t0 = performance.now();

// ------------------------------------------------------------------------------------------------- the ground, per cell
const atlas = P.decodeAtlas(JSON.parse(readFileSync("src/ark-scene/positions/atlas-v3.json", "utf8")));
const mask = atlas.islands.wild.mask;
if (mask.cell !== FS.FLOOD_CELL) throw new Error(`atlas cell ${mask.cell} != FLOOD_CELL ${FS.FLOOD_CELL}`);
const NX = mask.nx, NZ = mask.nz, N = NX * NZ;
const height = new Float64Array(N);
const water = new Float64Array(N).fill(NaN); // fresh water's surface
const sea = new Uint8Array(N);
const body = new Int8Array(N).fill(-1);
const BODIES = ["lake", "river_upper", "river_lower", "wetland", "crater"];
let freshNoLevel = 0;
for (let j = 0; j < NZ; j++) {
    for (let i = 0; i < NX; i++) {
        const k = j * NX + i;
        const x = mask.x0 + (i + 0.5) * mask.cell, z = mask.z0 + (j + 0.5) * mask.cell;
        const s = G.sampleWildGround(x, z);
        height[k] = s.height;
        const m = mask.data[k] & 3;
        if (m >= 2) sea[k] = 1;
        else if (m === 1) {
            if (s.freshLevel === null) {
                freshNoLevel++;
                continue;
            }
            water[k] = s.freshLevel;
            const lv = s.freshLevel;
            const lakeD = Math.hypot(x - F.LAKE.x, z - F.LAKE.z);
            body[k] = lv === C.CRATER.level || (s.outlet && lv === s.outlet.level) ? 4
                : lv === C.PLUNGE_POOL.level ? 1
                : lv === F.LAKE.level && lakeD < F.lakeEdge(x, z) + 0.6 ? 0
                : lv === F.WETLAND.level ? 3
                : s.riverHit.upper ? 1 : 2;
        } else if (s.height < 0) sea[k] = 1;
    }
}
const tSample = performance.now() - t0;

// ------------------------------------------------------------------------------------------------- the plan of a disc
type Disc = {site: ReturnType<typeof makeSite>; span: number; seaRise: number; river: number};

function makeSite(id: string, bodyName: string, cx: number, cz: number, radius: number) {
    const i0 = Math.max(0, Math.floor((cx - radius - mask.x0) / mask.cell));
    const j0 = Math.max(0, Math.floor((cz - radius - mask.z0) / mask.cell));
    const i1 = Math.min(NX - 1, Math.floor((cx + radius - mask.x0) / mask.cell));
    const j1 = Math.min(NZ - 1, Math.floor((cz + radius - mask.z0) / mask.cell));
    const w = i1 - i0 + 1, h = j1 - j0 + 1;
    return {
        id, body: bodyName, zone: "", x: cx, z: cz, radius, rise: 0, low: 0, high: 0, still: bodyName === "lake" || bodyName === "crater" || bodyName === "wetland",
        flowX: 1, flowZ: 0, x0: mask.x0, z0: mask.z0, cell: mask.cell, i0, j0, w, h,
        code: new Array<number>(w * h).fill(FS.CODE_OUT), base: new Array<number>(w * h).fill(255)
    };
}

/** A min-heap of [rise, k, surface] (ties by k: deterministic). */
class Heap {
    a: number[][] = [];
    push(v: number[]) {
        const a = this.a;
        a.push(v);
        let i = a.length - 1;
        while (i > 0) {
            const p = (i - 1) >> 1;
            if (a[p][0] < v[0] || (a[p][0] === v[0] && a[p][1] <= v[1])) break;
            a[i] = a[p];
            a[p] = v;
            i = p;
        }
    }
    pop(): number[] | undefined {
        const a = this.a;
        if (!a.length) return undefined;
        const top = a[0], last = a.pop()!;
        if (a.length) {
            a[0] = last;
            let i = 0;
            for (;;) {
                const l = 2 * i + 1, r = l + 1;
                let m = i;
                const less = (x: number, y: number) => a[x][0] < a[y][0] || (a[x][0] === a[y][0] && a[x][1] < a[y][1]);
                if (l < a.length && less(l, m)) m = l;
                if (r < a.length && less(r, m)) m = r;
                if (m === i) break;
                [a[i], a[m]] = [a[m], a[i]];
                i = m;
            }
        }
        return top;
    }
}

const smooth = (t: number) => {
    const u = Math.min(1, Math.max(0, t));
    return u * u * (3 - 2 * u);
};

/** The disc round (cx, cz): each cell's least flooding rise from the reach (code), its source surface (base), and the reach. */
function discOf(bodyName: string, cx: number, cz: number, radius = FS.FLOOD_RADIUS): Disc | null {
    const site = makeSite(`${bodyName}`, bodyName, cx, cz, radius);
    const n = site.w * site.h;
    const gk = (k: number) => (site.j0 + Math.floor(k / site.w)) * NX + site.i0 + (k % site.w);
    const taper: number[] = [];
    const inDisc: boolean[] = [];
    let ref = NaN, refD = Infinity;
    for (let k = 0; k < n; k++) {
        const p = FS.floodCellCentre(site, k);
        const d = Math.hypot(p.x - cx, p.z - cz);
        inDisc.push(d <= radius);
        taper.push(d >= radius ? 0 : smooth((radius - d) / FS.FLOOD_TAPER));
        const g = gk(k);
        if (sea[g]) site.code[k] = FS.CODE_SEA;
        else if (water[g] === water[g]) site.code[k] = FS.CODE_WATER;
        else site.code[k] = inDisc[k] ? FS.CODE_NEVER : FS.CODE_OUT;
        if (inDisc[k] && water[g] === water[g] && d * d < refD) {
            refD = d * d;
            ref = water[g];
        }
    }
    if (!(ref === ref)) return null;
    const best = new Float64Array(n).fill(Infinity);
    const heap = new Heap();
    let low = Infinity, high = -Infinity, nRiver = 0;
    let sx = 0, sz = 0, sw = 0, sxx = 0, szz = 0, sxz = 0, sxw = 0, szw = 0;
    for (let k = 0; k < n; k++) {
        const g = gk(k);
        if (!inDisc[k] || !(water[g] === water[g]) || Math.abs(water[g] - ref) > FS.MAX_SPAN / 2) continue;
        site.code[k] = FS.CODE_RIVER;
        best[k] = 0;
        heap.push([0, k, water[g]]);
        low = Math.min(low, water[g]);
        high = Math.max(high, water[g]);
        nRiver++;
        const p = FS.floodCellCentre(site, k);
        sx += p.x; sz += p.z; sw += water[g]; sxx += p.x * p.x; szz += p.z * p.z; sxz += p.x * p.z; sxw += p.x * water[g]; szw += p.z * water[g];
    }
    const surf = new Float64Array(n).fill(NaN);
    let seaRise = Infinity;
    const nb = [0, 0, 0, 0];
    for (;;) {
        const top = heap.pop();
        if (!top) break;
        const [r, k, s] = top;
        if (r > best[k] || surf[k] === surf[k]) continue;
        surf[k] = s;
        const li = k % site.w, lj = Math.floor(k / site.w);
        let m = 0;
        if (li > 0) nb[m++] = k - 1;
        if (li < site.w - 1) nb[m++] = k + 1;
        if (lj > 0) nb[m++] = k - site.w;
        if (lj < site.h - 1) nb[m++] = k + site.w;
        for (let b = 0; b < m; b++) {
            const q = nb[b];
            if (!inDisc[q]) continue;
            const c = site.code[q];
            if (c === FS.CODE_SEA) {
                seaRise = Math.min(seaRise, r);
                continue;
            }
            if (c === FS.CODE_RIVER || c === FS.CODE_WATER || !(taper[q] > 0)) continue;
            const hq = height[gk(q)];
            if (hq < s - FS.BELOW) continue;
            const need = Math.max(r, (hq - s + FS.MIN_DEPTH) / taper[q]);
            if (need > FS.RISE_CAP || need >= best[q]) continue;
            best[q] = need;
            heap.push([need, q, s]);
        }
    }
    for (let k = 0; k < n; k++) {
        if (site.code[k] === FS.CODE_RIVER) site.base[k] = Math.round((water[gk(k)] - low) / FS.RISE_UNIT);
        else if (site.code[k] === FS.CODE_NEVER && best[k] <= FS.RISE_CAP) {
            site.code[k] = Math.min(FS.RISE_CODES, Math.max(0, Math.ceil(best[k] / FS.RISE_UNIT - 1e-9)));
            site.base[k] = Math.round((surf[k] - low) / FS.RISE_UNIT);
        }
    }
    // The current's way: the reach's surface fitted as a plane, down it; flat water: along its long axis.
    const mx = sx / nRiver, mz = sz / nRiver, mw = sw / nRiver;
    const cxx = sxx / nRiver - mx * mx, czz = szz / nRiver - mz * mz, cxz = sxz / nRiver - mx * mz;
    const cxw = sxw / nRiver - mx * mw, czw = szw / nRiver - mz * mw;
    const det = cxx * czz - cxz * cxz;
    let fx = 0, fz = 0;
    if (Math.abs(det) > 1e-6) {
        fx = -(cxw * czz - czw * cxz) / det;
        fz = -(czw * cxx - cxw * cxz) / det;
    }
    let fl = Math.hypot(fx, fz);
    if (fl < 1e-4) {
        const ang = 0.5 * Math.atan2(2 * cxz, cxx - czz);
        fx = Math.cos(ang);
        fz = Math.sin(ang);
        fl = 1;
    }
    site.flowX = Math.round((fx / fl) * 1e6) / 1e6;
    site.flowZ = Math.round((fz / fl) * 1e6) / 1e6;
    site.low = Math.round(low * 1000) / 1000;
    site.high = Math.round(high * 1000) / 1000;
    return {site, span: high - low, seaRise, river: nRiver};
}

const rises: number[] = [];
for (let r = FS.RISE_MIN; r <= FS.RISE_MAX + 1e-9; r += FS.RISE_STEP) rises.push(Math.round(r * 100) / 100);

/** FloodPlan.score at a rise: 0 when not a flood to run. */
function scoreAt(d: Disc, rise: number) {
    const flooded = FS.floodCount(d.site, rise);
    const refuges = FS.floodRefuges(d.site, rise);
    const ok = flooded >= FS.MIN_FLOODED && d.span <= FS.MAX_SPAN && refuges.length > 0 && rise < d.seaRise;
    return {flooded, refuges, score: ok ? flooded * (1 + Math.min(refuges.length, 4)) : 0};
}

/** FloodPlan.best: the highest rise that scores and whose biggest refuge keeps ISLAND_KEEP, else the highest that scores. */
function bestOf(d: Disc) {
    let keep: {rise: number; flooded: number; refuges: ReturnType<typeof FS.floodRefuges>; score: number} | null = null;
    let any: typeof keep = null;
    for (const rise of rises) {
        const s = scoreAt(d, rise);
        if (!(s.score > 0)) continue;
        any = {rise, ...s};
        if (Math.max(...s.refuges.map((r) => r.area)) >= FS.ISLAND_KEEP) keep = {rise, ...s};
    }
    return keep ?? any;
}

// ------------------------------------------------------------------------------------------------- the sites
const BLOCK = 4; // cells: a candidate centre per 8 m block of a reach's water
const SITES_PER_REACH = 2;
const SITE_APART = 72; // m (FloodSites.luau: 260 studs apart)
const SECOND_SHARE = 0.5;
const sites: Array<Record<string, unknown>> = [];
const report: Record<string, unknown> = {freshNoLevel, sampleMs: Math.round(tSample)};
for (let b = 0; b < BODIES.length; b++) {
    const seen = new Set<number>();
    const cands: Array<[number, number]> = [];
    for (let k = 0; k < N; k++) {
        if (body[k] !== b) continue;
        const i = k % NX, j = Math.floor(k / NX);
        const key = Math.floor(j / BLOCK) * NX + Math.floor(i / BLOCK);
        if (seen.has(key)) continue;
        seen.add(key);
        cands.push([mask.x0 + (i + 0.5) * mask.cell, mask.z0 + (j + 0.5) * mask.cell]);
    }
    const scoredList: Array<{d: Disc; b: NonNullable<ReturnType<typeof bestOf>>}> = [];
    let tried = 0;
    for (const [x, z] of cands) {
        const d = discOf(BODIES[b], x, z);
        tried++;
        if (!d) continue;
        const bb = bestOf(d);
        if (bb) scoredList.push({d, b: bb});
    }
    // The best disc of the reach, then (FloodSites.luau: sites SITE_APART apart) a second one far enough from it that scores
    // SECOND_SHARE of it at least (the long lower river: its reach by the lake and its mouth in the wetland).
    scoredList.sort((p, q) => q.b.score - p.b.score || p.d.site.x - q.d.site.x || p.d.site.z - q.d.site.z);
    const chosen: typeof scoredList = [];
    for (const c of scoredList) {
        if (chosen.length >= SITES_PER_REACH) break;
        if (chosen.length && c.b.score < SECOND_SHARE * chosen[0].b.score) break;
        if (chosen.some((o) => Math.hypot(o.d.site.x - c.d.site.x, o.d.site.z - c.d.site.z) < SITE_APART)) continue;
        chosen.push(c);
    }
    report[BODIES[b]] = {candidates: cands.length, tried, scored: scoredList.length, chosen: chosen.map((top) => ({x: top.d.site.x, z: top.d.site.z, rise: top.b.rise, score: top.b.score, flooded: top.b.flooded, refuges: top.b.refuges.length, span: Math.round(top.d.span * 1000) / 1000}))};
    for (const top of chosen) {
        const s = top.d.site;
        s.rise = top.b.rise;
        s.zone = G.wildZoneAt(G.sampleWildGround(s.x, s.z));
        // (v3 has no wetland pools of its own: the lower river's mouth runs through the wetland, and its site there is the wetland's.)
        let id = s.zone === "wetland" ? "wetland" : BODIES[b];
        while (sites.some((o) => o.id === id)) id = `${id}_2`;
        s.id = id;
        const pools = poolsOf(top.d, s.rise);
        sites.push({
            id, body: BODIES[b], zone: s.zone, x: s.x, z: s.z, radius: s.radius, rise: s.rise, low: s.low, high: s.high, still: s.still,
            flow: [s.flowX, s.flowZ], i0: s.i0, j0: s.j0, w: s.w, h: s.h, code: FS.floodBytes64(s.code), base: FS.floodBytes64(s.base),
            flooded: top.b.flooded, areaM2: top.b.flooded * s.cell * s.cell,
            refuges: top.b.refuges.map((r) => ({kind: r.kind, x: Math.round(r.x * 10) / 10, z: Math.round(r.z * 10) / 10, area: r.area})),
            pools
        });
    }
}

/**
 * The aftermath's pools at the peak (FloodPlan's): a priority flood from the reach and the flood's outlets over the flooded
 * cells; a cell left POOL_MIN under the water that would have to spill out of it is a hollow; components of POOL_CELLS or more,
 * the POOLS_MAX biggest. (Bake only: it needs the ground's heights.)
 */
function poolsOf(d: Disc, rise: number) {
    const POOL_MIN = 0.22, POOL_CELLS = 3, POOLS_MAX = 6;
    const site = d.site;
    const n = site.w * site.h;
    const gk = (k: number) => (site.j0 + Math.floor(k / site.w)) * NX + site.i0 + (k % site.w);
    const fl = (k: number) => FS.floodCovers(site, k, rise);
    const filled = new Float64Array(n).fill(NaN);
    const heap = new Heap();
    const nbOf = (k: number) => {
        const li = k % site.w, lj = Math.floor(k / site.w), out: number[] = [];
        if (li > 0) out.push(k - 1);
        if (li < site.w - 1) out.push(k + 1);
        if (lj > 0) out.push(k - site.w);
        if (lj < site.h - 1) out.push(k + site.w);
        return out;
    };
    for (let k = 0; k < n; k++) {
        if (site.code[k] === FS.CODE_RIVER) {
            filled[k] = water[gk(k)];
            heap.push([filled[k], k]);
        } else if (fl(k)) {
            const nb = nbOf(k);
            let outlet = nb.length < 4;
            const p = FS.floodCellCentre(site, k);
            if (Math.hypot(p.x - site.x, p.z - site.z) > site.radius - site.cell * 1.5) outlet = true;
            for (const q of nb) if (!fl(q) && site.code[q] !== FS.CODE_RIVER && site.code[q] !== FS.CODE_WATER && height[gk(q)] < height[gk(k)]) outlet = true;
            if (outlet) {
                filled[k] = height[gk(k)];
                heap.push([filled[k], k]);
            }
        }
    }
    for (;;) {
        const top = heap.pop();
        if (!top) break;
        for (const q of nbOf(top[1])) {
            if (!fl(q) || filled[q] === filled[q]) continue;
            filled[q] = Math.max(height[gk(q)], filled[top[1]]);
            heap.push([filled[q], q]);
        }
    }
    const pooled = (k: number) => fl(k) && filled[k] === filled[k] && filled[k] - height[gk(k)] >= POOL_MIN;
    const seen = new Uint8Array(n);
    const pools: Array<{x: number; z: number; area: number; surface: number; depth: number}> = [];
    for (let k = 0; k < n; k++) {
        if (seen[k] || !pooled(k)) continue;
        const comp: number[] = [], stack = [k];
        seen[k] = 1;
        let surface = -Infinity, deepest = 0;
        while (stack.length) {
            const c = stack.pop()!;
            comp.push(c);
            surface = Math.max(surface, filled[c]);
            deepest = Math.max(deepest, filled[c] - height[gk(c)]);
            for (const q of nbOf(c)) if (!seen[q] && pooled(q)) {
                seen[q] = 1;
                stack.push(q);
            }
        }
        if (comp.length < POOL_CELLS) continue;
        let ax = 0, az = 0;
        for (const c of comp) {
            const p = FS.floodCellCentre(site, c);
            ax += p.x;
            az += p.z;
        }
        pools.push({x: Math.round((ax / comp.length) * 10) / 10, z: Math.round((az / comp.length) * 10) / 10, area: comp.length * site.cell * site.cell, surface: Math.round(surface * 100) / 100, depth: Math.round(deepest * 100) / 100});
    }
    pools.sort((a, b) => b.area - a.area || a.x - b.x || a.z - b.z);
    return pools.slice(0, POOLS_MAX);
}

const file = {
    v: FS.FLOOD_SITES_VERSION,
    about: "Ark flood sites (lane FLOOD-SITES; scripts/ark-flood-sites.mts, the Roblox FloodPlan.best on the v3 scene's ground): per reach of fresh water a disc and its planned peak rise (m, the highest that leaves a refuge), and per 2 m cell of its window (atlas cells i0..i0+w-1, j0..j0+h-1, row-major, base64 bytes) `code` = the least peak rise that floods it in RISE_UNIT (0.02 m) steps, or 251 its reach, 252 other fresh water, 253 sea, 254 dry outside the disc, 255 never; `base` = the surface its water comes from, in RISE_UNIT over `low` (255 none). Read with flood-sites.ts (byte-identical in AnimalDex _shared/ark-positions). Never edit by hand.",
    world: "v3",
    cell: mask.cell,
    x0: mask.x0,
    z0: mask.z0,
    nx: NX,
    nz: NZ,
    sites
};
writeFileSync(OUT, JSON.stringify(file) + "\n");
const out = {out: OUT, bytes: JSON.stringify(file).length + 1, ms: Math.round(performance.now() - t0), sites: sites.map((s) => ({id: s.id, zone: s.zone, x: s.x, z: s.z, rise: s.rise, low: s.low, high: s.high, flooded: s.flooded, refuges: (s.refuges as unknown[]).length, pools: (s.pools as unknown[]).length}))};
if (REPORT) writeFileSync(REPORT, JSON.stringify({...out, report}, null, 1));
console.log(JSON.stringify(out));
console.log(JSON.stringify(report));

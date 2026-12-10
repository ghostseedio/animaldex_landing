// SURFACES lane probe (never committed): how far from the drawn edge a steered animal stops today, by surface type.
// ISLAND=wild|town. Run: npx tsx --test src/lib/zz-surfaces-probe.test.ts
import "@/lib/ark-world-v3-first";
import test from "node:test";
import {LazyTerrain, CELL, type Terrain} from "@/ark-control/terrain";
import {openIsland} from "@/ark-control/islands";
import {abilitiesOf} from "@/ark-control/species";
import {NO_INPUT, startMover, stepMover, type MoveContext} from "@/ark-control/movement";
import {stepLimits, type AnimalFacts} from "@/ark-control/rules";
import {solidDistance, bodyMeetsSolid, spansSolid, type Solid} from "@/ark-control/solids";

const ISLAND = (process.env.ISLAND ?? "wild") as "wild" | "town";
const N = Number(process.env.N ?? 120);

function rng(seed: number) {
    let s = seed >>> 0;
    return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}
const q = (xs: number[], p: number) => {
    if (!xs.length) return NaN;
    const a = xs.slice().sort((x, y) => x - y);
    return a[Math.min(a.length - 1, Math.floor(p * a.length))];
};
const cm = (v: number) => (Number.isFinite(v) ? Math.round(v * 100) : v);
function report(name: string, gaps: number[], extra = "") {
    console.log(`${ISLAND} ${name}: n=${gaps.length} median ${cm(q(gaps, 0.5))} cm, p95 ${cm(q(gaps, 0.95))} cm, max ${cm(q(gaps, 1))} cm ${extra}`);
}

function facts(slug: string, zone: string): AnimalFacts {
    return {id: "00000000-0000-4000-8000-00000000a001", slug, zone: zone as AnimalFacts["zone"], area: null, enclosure: null};
}

/** Steer at (tx, tz) from (x, z) until it stops; its stop and why. */
function drive(terrain: Terrain, slug: string, x: number, z: number, tx: number, tz: number, secs = 10) {
    const a = abilitiesOf(slug);
    const cell = terrain.cell(x, z)!;
    const ctx: MoveContext = {a, facts: facts(slug, cell.zone), terrain, sig: null};
    let s = startMover({x, y: terrain.height(x, z), z, yaw: Math.atan2(tx - x, tz - z), mode: "ground"} as never, ctx);
    const hist: Array<{x: number; z: number}> = [];
    let why: string | null = null;
    for (let i = 0; i < secs * 60; i++) {
        const dx = tx - s.x;
        const dz = tz - s.z;
        const d = Math.hypot(dx, dz);
        if (d < 0.05) return {s, why: "arrived", a};
        s = stepMover(s, {...NO_INPUT, dirX: dx / d, dirZ: dz / d, amount: 1}, 1 / 60, ctx);
        if (s.blocked) why = s.blocked;
        hist.push({x: s.x, z: s.z});
        const back = hist[hist.length - 61];
        if (back && Math.hypot(s.x - back.x, s.z - back.z) < 0.003) break;
    }
    return {s, why, a};
}

/** The gap from a body at (x, z), feet at base, to the nearest solid it meets (m). */
function gapTo(terrain: Terrain, x: number, z: number, base: number, radius: number, height: number, only?: (s: Solid) => boolean) {
    let best = Infinity;
    for (const s of terrain.solids!.near(x, z, 4)) {
        if (only && !only(s)) continue;
        if (!bodyMeetsSolid(s, radius) || !spansSolid(s, base, height)) continue;
        best = Math.min(best, solidDistance(s, x, z) - radius);
    }
    return best;
}

/** Solids of these kinds, grouped by host (a rock's parts are one rock). */
function hosts(list: readonly Solid[], kinds: string[]) {
    const out = new Map<string, Solid[]>();
    for (const s of list) {
        if (!kinds.includes(s.kind)) continue;
        const host = s.kind === "rock" ? s.id.split(":").slice(0, 2).join(":") : s.id;
        out.set(host, [...(out.get(host) ?? []), s]);
    }
    return [...out.values()];
}
const centre = (s: Solid) => (s.shape === "segment" ? {x: (s.ax + s.bx) / 2, z: (s.az + s.bz) / 2} : {x: s.x, z: s.z});
const dist = (parts: Solid[], x: number, z: number) => Math.min(...parts.map((p) => solidDistance(p, x, z)));

function approachSolids(terrain: Terrain, name: string, kinds: string[], slug: string, rand: () => number, minTall = 0.3) {
    const a = abilitiesOf(slug);
    const all = hosts(terrain.solids!.list, kinds).filter((parts) => Math.max(...parts.map((p) => p.y1)) - terrain.height(centre(parts[0]).x, centre(parts[0]).z) > minTall);
    const gaps: number[] = [];
    const whys: Record<string, number> = {};
    for (let tries = 0; tries < N * 6 && gaps.length < N; tries++) {
        const parts = all[Math.floor(rand() * all.length)];
        const c = centre(parts[0]);
        // A segment: approach its middle square on; else from a random side.
        let ux: number, uz: number;
        const p0 = parts[0];
        if (p0.shape === "segment") {
            const vx = p0.bx - p0.ax, vz = p0.bz - p0.az, L = Math.hypot(vx, vz) || 1;
            const sgn = rand() < 0.5 ? 1 : -1;
            ux = (-vz / L) * sgn;
            uz = (vx / L) * sgn;
        } else {
            const th = rand() * Math.PI * 2;
            ux = Math.sin(th);
            uz = Math.cos(th);
        }
        let r = 0;
        while (r < 30 && dist(parts, c.x + ux * r, c.z + uz * r) < 0) r += 0.02;
        const lead = Math.min(2.5, 0.3 + a.walk * 6);
        const sx = c.x + ux * (r + a.radius + lead);
        const sz = c.z + uz * (r + a.radius + lead);
        const cell = terrain.cell(sx, sz);
        if (!cell || !(cell.flags & CELL.WALK) || cell.depth > 0 || cell.pen) continue;
        const base = terrain.height(sx, sz);
        if (gapTo(terrain, sx, sz, base, a.radius, a.height) < 0.3) continue;
        const {s, why} = drive(terrain, slug, sx, sz, c.x, c.z, 12);
        if (why === null || why === "steep") continue;
        const own = dist(parts, s.x, s.z) - a.radius;
        // (Stopped by something else first: another solid nearer, water, a pen: not this surface's measure.)
        const other = gapTo(terrain, s.x, s.z, s.y, a.radius, a.height, (o) => !parts.includes(o));
        if (other < own - 0.01) continue;
        whys[why] = (whys[why] ?? 0) + 1;
        gaps.push(own);
    }
    report(`${name} (${slug}, r ${a.radius.toFixed(2)} m)`, gaps, JSON.stringify(whys));
}

test(`surfaces probe ${ISLAND}`, async () => {
    const source = await openIsland(ISLAND, {code: "probe"});
    const terrain = new LazyTerrain(source, 1 << 21);
    const sampler = source.sampler;
    const rand = rng(20261202);
    console.log(ISLAND, "half", source.half, "solids", source.solids?.length, "kinds", JSON.stringify(Object.fromEntries([...new Set(source.solids!.map((s) => s.kind))].map((k) => [k, source.solids!.filter((s) => s.kind === k).length]))));
    if (ISLAND === "wild") {
        // Ground: the drawn height against the one the mover follows.
        const err: number[] = [];
        const errSteep: number[] = [];
        for (let i = 0; i < 20000; i++) {
            const x = (rand() * 2 - 1) * source.half * 0.95;
            const z = (rand() * 2 - 1) * source.half * 0.95;
            const c = terrain.cell(x, z);
            if (!c || c.depth > 0 || !(c.flags & CELL.WALK)) continue;
            const e = Math.abs(terrain.height(x, z) - sampler.heightAt(x, z));
            err.push(e);
            if (c.slope > 0.4) errSteep.push(e);
        }
        report("ground height |followed − drawn| (all land)", err);
        report("ground height |followed − drawn| (slope > 0.4)", errSteep);
        // Slopes: walk up banks; where it is refused, how far the drawn slope is from too steep.
        for (const slug of ["red-fox", "stone-centipede"]) {
            const a = abilitiesOf(slug);
            const gaps: number[] = [];
            let falseRefusals = 0;
            let refusals = 0;
            for (let tries = 0; tries < 40000 && refusals < N; tries++) {
                const x = (rand() * 2 - 1) * source.half * 0.9;
                const z = (rand() * 2 - 1) * source.half * 0.9;
                const c = terrain.cell(x, z);
                if (!c || c.depth > 0 || !(c.flags & CELL.WALK) || c.slope < 0.5) continue;
                // Downhill 4 m, then up the fall line.
                const e = 0.5;
                const gx = (sampler.heightAt(x + e, z) - sampler.heightAt(x - e, z)) / (2 * e);
                const gz = (sampler.heightAt(x, z + e) - sampler.heightAt(x, z - e)) / (2 * e);
                const g = Math.hypot(gx, gz);
                if (g < 0.3) continue;
                const sx = x - (gx / g) * 4;
                const sz = z - (gz / g) * 4;
                const sc = terrain.cell(sx, sz);
                if (!sc || sc.depth > 0 || !(sc.flags & CELL.WALK)) continue;
                if (gapTo(terrain, sx, sz, terrain.height(sx, sz), a.radius, a.height) < 0.3) continue;
                const tx = x + (gx / g) * 4;
                const tz = z + (gz / g) * 4;
                const {s, why} = drive(terrain, slug, sx, sz, tx, tz, 20);
                if (why !== "steep" && why !== "terrain") continue;
                if (gapTo(terrain, s.x, s.z, s.y, a.radius, a.height) < 0.05) continue;
                refusals++;
                const limit = stepLimits(a, terrain.cell(s.x, s.z)!.zone).up;
                // The drawn slope ahead, over its own body's length.
                const L = Math.max(a.D, 0.2);
                const ux = (tx - sx) / Math.hypot(tx - sx, tz - sz);
                const uz = (tz - sz) / Math.hypot(tx - sx, tz - sz);
                let where = Infinity;
                for (let d = 0; d < 6; d += 0.02) {
                    const rise = (sampler.heightAt(s.x + ux * (d + L), s.z + uz * (d + L)) - sampler.heightAt(s.x + ux * d, s.z + uz * d)) / L;
                    if (rise > limit) {
                        where = d;
                        break;
                    }
                }
                if (where > 0.25) {
                    falseRefusals++;
                    const inst = (k: number) => (sampler.heightAt(s.x + ux * (k + 0.05), s.z + uz * (k + 0.05)) - sampler.heightAt(s.x + ux * k, s.z + uz * k)) / 0.05;
                    const bil = (terrain.height(s.x + ux * 0.05, s.z + uz * 0.05) - terrain.height(s.x, s.z)) / 0.05;
                    console.log(`  false refusal ${slug}: drawn slope here ${inst(0).toFixed(2)} (max over next 10 cm ${Math.max(inst(0), inst(0.05)).toFixed(2)}), cells' slope ${bil.toFixed(2)}, limit ${limit}, err ${(terrain.height(s.x, s.z) - sampler.heightAt(s.x, s.z)).toFixed(2)} m, why ${why}`);
                }
                gaps.push(where);
            }
            report(`slope refusal → drawn too-steep ahead (${slug}, limit ${stepLimits(a, "grassland").up})`, gaps, `refused ${refusals}, drawn walkable for ≥25 cm more: ${falseRefusals}`);
        }
        approachSolids(terrain, "rock edge", ["rock"], "red-fox", rand, 0.4);
        approachSolids(terrain, "rock edge", ["rock"], "african-bush-elephant", rand, 0.4);
        approachSolids(terrain, "rock edge", ["rock"], "stone-centipede", rand, 0.4);
        approachSolids(terrain, "trunk", ["trunk"], "red-fox", rand);
        approachSolids(terrain, "trunk", ["trunk"], "stone-centipede", rand);
    } else {
        approachSolids(terrain, "house wall", ["building"], "red-fox", rand);
        approachSolids(terrain, "house wall", ["building"], "domestic-cat", rand);
        approachSolids(terrain, "garden wall/fence", ["fence"], "red-fox", rand);
    }
});

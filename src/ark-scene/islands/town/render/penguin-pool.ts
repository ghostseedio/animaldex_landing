/**
 * ZOO-PENGUINS: the penguin and seal exhibit drawn (its layout is `islands/town/penguin-pool.ts`'s, which the colliders
 * and the spots read too). Into the zoo chunk's own meshes (no new draw call): its decal (the land's shingle and sand),
 * its solid (the basin, the beach, the burrows' mouths, nest boxes, pebble nests, tussock, ice, the feeding platform,
 * the shade sail, the misting posts, the visitors' deck and sign), its rocks (instanced, `rock-instances.ts`), its net
 * channel (the acrylic window), the fresh water (the pool's clear water, flagged in its vertex colour: `water.ts`).
 *
 * The basin lies under the ground: the ground tile is cut over the pool (`ZOO_POOLS` holes, `render/surfaces.ts` ground
 * material), and the zoo's rock material darkens the rocks at the waterline and streaks them with guano round the pool.
 */

import {hashText, local, rng, type Pt} from "@/ark-scene/islands/town/geom";
import {townHeight} from "@/ark-scene/islands/town/ground";
import {penguinFloorAt, penguinPool, plotGround} from "@/ark-scene/islands/town/penguin-pool";
import type {ZooEnclosure} from "@/ark-scene/islands/town/areas";
import {Geo, tone, type V3} from "@/ark-scene/islands/town/render/kit";
import {CRAG, SLAB} from "@/ark-scene/islands/town/render/rock-instances";
import {ROCK_VARIANTS} from "@/ark-scene/rock-shapes";
import {ZOO_POOL_SLOTS, ZOO_POOLS} from "@/ark-scene/islands/town/render/zoo-pools";
import {SURF, tagged} from "@/ark-scene/islands/town/render/surface-tags";

type RGB = [number, number, number];
type Chunk = {decal: Geo; solid: Geo; net: Geo; foliage: Geo};

/** Sets the cuts and the weathering for these enclosures (the zoo's build, `render/index.ts`). */
export function setZooPools(enclosures: readonly ZooEnclosure[]): void {
    let k = 0;
    ZOO_POOLS.zooPoolLevel.value = -1e4;
    for (const e of enclosures) {
        if (e.shared || e.type !== "penguin_seal_pools" || !e.pool || e.pool.length !== 4 || e.slot.safari || e.slot.annex || k >= ZOO_POOL_SLOTS) continue;
        const p = penguinPool(e);
        const c = local(p.box, (p.pool.x0 + p.pool.x1) / 2, (p.pool.z0 + p.pool.z1) / 2);
        ZOO_POOLS.zooHoles.value[k].set(c.x, c.z, (p.pool.x1 - p.pool.x0) / 2 - 0.02, (p.pool.z1 - p.pool.z0) / 2 - 0.02);
        ZOO_POOLS.zooHoleTurns.value[k].set(Math.cos(p.box.rot), Math.sin(p.box.rot));
        if (k === 0) ZOO_POOLS.zooPoolLevel.value = p.level;
        k++;
    }
    for (; k < ZOO_POOL_SLOTS; k++) ZOO_POOLS.zooHoles.value[k].set(0, 0, -1, -1);
}

const SAND = tone("#c2b18c");
const WET_SAND = tone("#9c8f72");
const SHINGLE = tone("#8c877c");
const BED = tone("#77725f");
const WEED = tone("#5d6e4c");
const COPING = tone("#a39a88");
const UP: V3 = [0, 1, 0];
const WALL = tone("#6d665c");
const TIMBER = tone("#8a6a4a");
const TIMBER_DARK = tone("#5f4733");
const STEEL = tone("#5d6468");
const DARK = tone("#16130f");
const ICE = tone("#bccfd6");
const ICE_SIDE = tone("#8fb3c1");
const SAIL = tone("#ece6d6");
const TUSSOCK = [tone("#9a9255"), tone("#7f7f45"), tone("#b0a46a")];

const shade = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];

/** The exhibit, drawn (`render/scenery.ts` enclosure: in place of the old raised box pool, ice blobs and scatter). */
export function drawPenguinPool(c: Chunk, fresh: Geo, cover: Geo | null, e: ZooEnclosure) {
    const p = penguinPool(e);
    const s = p.box;
    const r = rng(hashText(`${e.id}:penguin-draw`));
    const P = (lx: number, lz: number, y: number): V3 => {
        const q = local(s, lx, lz);
        return [q.x, y, q.z];
    };
    const G = (lx: number, lz: number) => plotGround(s, lx, lz);
    const {x0, x1, z0, z1} = p.pool;
    const W = s.w / 2;
    const D = s.d / 2;
    const L = p.level;

    // The land's floor: pale shingle round the back and the narrow side, sand on the land side (the beach's side).
    const drape = (ax: number, bx: number, az: number, bz: number, surface: number, colour: RGB) => {
        if (bx - ax < 0.05 || bz - az < 0.05) return;
        const m = local(s, (ax + bx) / 2, (az + bz) / 2);
        tagged(c.decal, surface as never, Math.abs(Math.sin(s.rot)) < 0.5, () =>
            c.decal.drape({x: m.x, y: 0, z: m.z, rot: s.rot}, bx - ax, bz - az, townHeight, 0.06, (lx, lz) => shade(colour, 0.92 + 0.16 * Math.abs(Math.sin(lx * 1.7 + lz * 2.3))), 1.1)
        );
    };
    const e2 = 0.2;
    drape(-W + e2, W - e2, -D + e2, z0 - 0.15, SURF.gravel, SHINGLE);
    drape(-W + e2, x0 - 0.3, z0 - 0.15, D - e2, SURF.gravel, SHINGLE);
    drape(x1 + 0.3, W - e2, z0 - 0.15, D - e2, SURF.sand, SAND);
    drape(x0 - 0.3, x1 + 0.3, z1 + 0.3, D - e2, SURF.gravel, SHINGLE);

    // The basin: its bed (sand and pebbles, darker patches of weed), its walls (rock), the front's lower wall and its
    // acrylic window over the ground, the walls' outsides where the ground lies under the water (the bank's rocks in
    // front of them) and a coping along their tops.
    const step = 0.55;
    const nx = Math.max(2, Math.ceil((x1 - x0) / step));
    const nz = Math.max(2, Math.ceil((z1 - z0) / step));
    const floor = (lx: number, lz: number) => penguinFloorAt(p, lx, lz);
    // (Per corner, so the bed's sand, gravel and weed blend: it was a chequer of cells.)
    const bedColour = (lx: number, lz: number): RGB => {
        const n = 0.5 + 0.5 * Math.sin(lx * 0.9 + Math.sin(lz * 0.7) * 2) * Math.cos(lz * 0.6 - lx * 0.3);
        const fine = 0.5 + 0.5 * Math.sin(lx * 3.7 + lz * 2.9) * Math.sin(lz * 3.1 - lx * 1.7);
        const shoal = Math.min(Math.max(1 - (L - floor(lx, lz) - 0.1) / 0.35, 0), 1);
        const weed = Math.min(Math.max((0.42 - n) / 0.2, 0), 1) * (1 - shoal);
        const bed = shade(BED, 0.8 + 0.25 * fine);
        const mixed: RGB = [bed[0] + (WEED[0] - bed[0]) * weed, bed[1] + (WEED[1] - bed[1]) * weed, bed[2] + (WEED[2] - bed[2]) * weed];
        return [mixed[0] + (WET_SAND[0] - mixed[0]) * shoal, mixed[1] + (WET_SAND[1] - mixed[1]) * shoal, mixed[2] + (WET_SAND[2] - mixed[2]) * shoal];
    };
    for (let k = 0; k < nz; k++) {
        for (let i = 0; i < nx; i++) {
            const ax = x0 + ((x1 - x0) * i) / nx;
            const bx = x0 + ((x1 - x0) * (i + 1)) / nx;
            const az = z0 + ((z1 - z0) * k) / nz;
            const bz = z0 + ((z1 - z0) * (k + 1)) / nz;
            const pa = P(ax, bz, floor(ax, bz));
            const pb = P(bx, bz, floor(bx, bz));
            const pc = P(bx, az, floor(bx, az));
            const pd = P(ax, az, floor(ax, az));
            const ca = bedColour(ax, bz);
            const cb = bedColour(bx, bz);
            const cc = bedColour(bx, az);
            const cd = bedColour(ax, az);
            c.solid.triShaded(pa, pb, pc, UP, UP, UP, ca, cb, cc);
            c.solid.triShaded(pa, pc, pd, UP, UP, UP, ca, cc, cd);
        }
    }
    // A wall face from a to b (local), facing to the left of a→b, from `bottom` to `top` (each a function of the point).
    const face = (geo: Geo, ax: number, az: number, bx: number, bz: number, bottom: (x: number, z: number) => number, top: (x: number, z: number) => number, colour: RGB, pieces: number) => {
        for (let k = 0; k < pieces; k++) {
            const t0 = k / pieces;
            const t1 = (k + 1) / pieces;
            const px = ax + (bx - ax) * t0;
            const pz = az + (bz - az) * t0;
            const qx = ax + (bx - ax) * t1;
            const qz = az + (bz - az) * t1;
            const b0 = bottom(px, pz);
            const b1 = bottom(qx, qz);
            const u0 = top(px, pz);
            const u1 = top(qx, qz);
            if (u0 - b0 < 0.005 && u1 - b1 < 0.005) continue;
            const kk = 0.85 + 0.2 * Math.abs(Math.sin(px * 3.1 + pz * 2.7));
            // (Two triangles, each only if it has an area: a face's end where its top meets its bottom is a point.)
            const a = P(px, pz, b0);
            const b = P(qx, qz, b1);
            const cc = P(qx, qz, Math.max(u1, b1));
            const d = P(px, pz, Math.max(u0, b0));
            if (u1 - b1 > 0.005) geo.tri(a, b, cc, shade(colour, kk));
            if (u0 - b0 > 0.005) geo.tri(a, cc, d, shade(colour, kk));
        }
    };
    // The walls' tops: a hand over the water, or up to the ground where it stands higher (the cut's edge).
    const top = (lx: number, lz: number) => Math.max(L + 0.04, G(lx, lz) + 0.03);
    const beachOpen = (lz: number) => lz > p.beach.z0 - 0.2 && lz < p.beach.z1 + 0.2;
    // Inner faces (facing into the water): back (a→b along +x faces +z), the land side (+x edge, from z1 to z0 faces −x),
    // the narrow side (−x edge, z0 to z1 faces +x), the front (x1 to x0 faces −z). Darker toward the bed.
    const pz = Math.ceil((z1 - z0) / 0.8);
    const px = Math.ceil((x1 - x0) / 0.8);
    face(c.solid, x0, z0, x1, z0, floor, top, WALL, px);
    face(c.solid, x0, z1, x0, z0, floor, top, WALL, pz);
    face(c.solid, x1, z1, x0, z1, floor, top, WALL, px);
    for (let k = 0; k < pz; k++) {
        const a = z1 - ((z1 - z0) * k) / pz;
        const b = z1 - ((z1 - z0) * (k + 1)) / pz;
        // (Along the beach only the earth's own step where the ground stands over the shallows.)
        if (beachOpen((a + b) / 2)) face(c.solid, x1, b, x1, a, floor, (x, z) => Math.max(G(x, z) + 0.03, floor(x, z)), WET_SAND, 1);
        else face(c.solid, x1, b, x1, a, floor, top, WALL, 1);
    }
    // Outer faces where the ground is under the water's top, and a rough stone coping on them.
    const outer = (ax: number, az: number, bx: number, bz: number, ox: number, oz: number, skip?: (lz: number) => boolean) => {
        const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.8);
        for (let k = 0; k < n; k++) {
            const t0 = k / n;
            const t1 = (k + 1) / n;
            const sx0 = ax + (bx - ax) * t0 + ox;
            const sz0 = az + (bz - az) * t0 + oz;
            const sx1 = ax + (bx - ax) * t1 + ox;
            const sz1 = az + (bz - az) * t1 + oz;
            if (skip && skip((sz0 + sz1) / 2)) continue;
            if (G(sx0, sz0) > L + 0.02 && G(sx1, sz1) > L + 0.02) {
                // (The ground over the water: a stone kerb on the cut's edge.)
                const ix0 = sx0 - ox;
                const iz0 = sz0 - oz;
                const ix1 = sx1 - ox;
                const iz1 = sz1 - oz;
                c.solid.quad(P(sx0, sz0, G(sx0, sz0) + 0.05), P(sx1, sz1, G(sx1, sz1) + 0.05), P(ix1, iz1, top(ix1, iz1) + 0.02), P(ix0, iz0, top(ix0, iz0) + 0.02), shade(COPING, 0.92 + 0.12 * r()));
                continue;
            }
            face(c.solid, sx0, sz0, sx1, sz1, (x, z) => G(x, z) - 0.1, top, shade(WALL, 0.95), 1);
            const ix0 = sx0 - ox;
            const iz0 = sz0 - oz;
            const ix1 = sx1 - ox;
            const iz1 = sz1 - oz;
            c.solid.quad(P(sx0, sz0, top(sx0, sz0)), P(sx1, sz1, top(sx1, sz1)), P(ix1, iz1, top(ix1, iz1)), P(ix0, iz0, top(ix0, iz0)), shade(tone("#8a8173"), 0.9 + 0.15 * r()));
        }
    };
    const t = 0.32;
    outer(x1, z0, x0, z0, 0, -t);
    outer(x0, z0, x0, z1, -t, 0);
    outer(x0, z1, x1, z1, 0, t);
    outer(x1, z1, x1, z0, t, 0, beachOpen);

    // The water: a sheet over the pool, its depth at each corner in its colour (clear water, `water.ts`).
    const wn = Math.ceil((x1 - x0) / 1.1);
    const wm = Math.ceil((z1 - z0) / 1.1);
    const flag = (lx: number, lz: number): RGB => [1, Math.min(Math.max((L - floor(lx, lz)) / 2, 0), 1), 0];
    for (let k = 0; k < wm; k++) {
        for (let i = 0; i < wn; i++) {
            const ax = x0 + ((x1 - x0) * i) / wn;
            const bx = x0 + ((x1 - x0) * (i + 1)) / wn;
            const az = z0 + ((z1 - z0) * k) / wm;
            const bz = z0 + ((z1 - z0) * (k + 1)) / wm;
            // (Per corner colours: `quad` takes one, so two triangles by hand.)
            const a = P(ax, bz, L);
            const b = P(bx, bz, L);
            const cc = P(bx, az, L);
            const d = P(ax, az, L);
            waterTri(fresh, a, b, cc, flag(ax, bz), flag(bx, bz), flag(bx, az));
            waterTri(fresh, a, cc, d, flag(ax, bz), flag(bx, az), flag(ax, az));
        }
    }

    // The beach: sand rising out of the shallows onto the land side, wet and dark at the water, pebbles on it; its
    // sides run down to the ground. Walked on (`cover`), ground to the seat pass (`sheets`).
    const bz0 = p.beach.z0 - 1.2;
    const bz1 = p.beach.z1 + 0.4;
    const bn = Math.ceil(p.beach.reach / 0.4);
    const bm = Math.ceil((bz1 - bz0) / 0.45);
    const beachTop = (lx: number, lz: number) => {
        const y = floor(lx, lz);
        return Number.isFinite(y) ? y : G(lx, lz) + 0.02;
    };
    const fromBeach = c.solid.triangles;
    for (let k = 0; k < bm; k++) {
        for (let i = 0; i < bn; i++) {
            const ax = x1 + (p.beach.reach * i) / bn;
            const bx = x1 + (p.beach.reach * (i + 1)) / bn;
            const az = bz0 + ((bz1 - bz0) * k) / bm;
            const bz = bz0 + ((bz1 - bz0) * (k + 1)) / bm;
            const ys = [beachTop(ax, bz), beachTop(bx, bz), beachTop(bx, az), beachTop(ax, az)];
            const gs = [G(ax, bz), G(bx, bz), G(bx, az), G(ax, az)];
            if (ys.every((y, j) => y <= gs[j] + 0.025)) continue;
            const wet = 1 - Math.min(Math.max((ys[0] - L + 0.02) / 0.25 + (ax - x1) * 0.6, 0), 1);
            const n = 0.9 + 0.2 * Math.abs(Math.sin(ax * 4.1 + az * 3.3));
            const col: RGB = shade([SAND[0] + (WET_SAND[0] - SAND[0]) * wet, SAND[1] + (WET_SAND[1] - SAND[1]) * wet, SAND[2] + (WET_SAND[2] - SAND[2]) * wet], n);
            const quad: [V3, V3, V3, V3] = [P(ax, bz, ys[0]), P(bx, bz, ys[1]), P(bx, az, ys[2]), P(ax, az, ys[3])];
            c.solid.quad(...quad, col);
            if (cover) cover.quad(...quad, col);
        }
    }
    // Its sides (the back end and the land end) down to the ground.
    face(c.solid, x1 + p.beach.reach, bz0, x1, bz0, (x, z) => G(x, z) - 0.05, beachTop, shade(WET_SAND, 0.9), bn);
    face(c.solid, x1, bz1, x1 + p.beach.reach, bz1, (x, z) => G(x, z) - 0.05, beachTop, shade(WET_SAND, 0.9), bn);
    face(c.solid, x1 + p.beach.reach, bz1, x1 + p.beach.reach, bz0, (x, z) => G(x, z) - 0.05, beachTop, shade(SAND, 0.85), bm);
    if (c.solid.sheets && c.solid.triangles > fromBeach) c.solid.sheets.push(fromBeach, c.solid.triangles);
    for (let k = 0; k < 40; k++) {
        const lx = x1 + 0.2 + r() * (p.beach.reach - 0.4);
        const lz = p.beach.z0 + r() * (p.beach.z1 - p.beach.z0);
        const y = beachTop(lx, lz);
        if (y < L - 0.02) continue;
        const q = P(lx, lz, y);
        const size = 0.04 + r() * 0.06;
        c.solid.blob(q[0], q[1] + size * 0.3, q[2], size * 1.3, size * 0.7, size, shade(tone(r() < 0.5 ? "#8e8a80" : "#b4ab98"), 0.85 + r() * 0.3), hashText(`${e.id}pb${k}`), 0);
    }

    // The rocks (instanced): tones by part, the cliff's warmer and paler, the waterline's darker.
    for (const k of p.rocks) {
        const q = P(k.lx, k.lz, k.y);
        const base = k.kind === "cliff" || k.kind === "scree" ? tone(k.tone < 0.35 ? "#7a6d5c" : "#6b655c") : k.kind === "floor" ? tone("#5f5a50") : k.kind === "burrow" ? tone("#6a6256") : tone(k.tone < 0.4 ? "#655e54" : "#716a5f");
        const colour = shade(base, 0.88 + k.tone * 0.24);
        // (The rockwork as bedded, jointed crags, flat ones too (the haul-out ledges): the wild island's crag shape, not a
        // rounded boulder; the bed's and the beach's stones stay rounded, water-worn.)
        const crag = k.kind !== "floor" && k.kind !== "beach" && k.kind !== "scree";
        const slab = k.kind === "ledge" || k.kind === "rim";
        if (crag && c.solid.rocks) c.solid.rocks.push(q[0], q[1], q[2], k.sx, k.sy, k.sz, k.turn + s.rot, colour[0], colour[1], colour[2], k.variant % ROCK_VARIANTS.boulder, slab ? SLAB : 1 + CRAG);
        else c.solid.rock(q[0], q[1], q[2], k.sx, k.sy, k.sz, k.turn + s.rot, colour, k.variant, 2, crag);
    }

    // The burrows' mouths: a dark arch in each mound's face, a lintel stone over it, a worn apron of earth before it.
    for (const b of p.burrows) {
        const fx = Math.sin(b.turn);
        const fz = Math.cos(b.turn);
        const mx = b.lx + fx * 0.72;
        const mz = b.lz + fz * 0.72;
        const g = G(mx, mz);
        const ax = -fz;
        const az = fx;
        const arch = (o: number, colour: RGB) => {
            const n = 9;
            const centre = P(mx + fx * o, mz + fz * o, g + 0.02);
            for (let i = 0; i < n; i++) {
                const a0 = (i / n) * Math.PI;
                const a1 = ((i + 1) / n) * Math.PI;
                const p0 = P(mx + fx * o + ax * Math.cos(a0) * 0.34, mz + fz * o + az * Math.cos(a0) * 0.34, g + 0.02 + Math.sin(a0) * 0.4);
                const p1 = P(mx + fx * o + ax * Math.cos(a1) * 0.34, mz + fz * o + az * Math.cos(a1) * 0.34, g + 0.02 + Math.sin(a1) * 0.4);
                c.solid.tri(centre, p1, p0, colour);
                c.solid.tri(centre, p0, p1, colour);
            }
        };
        arch(0, DARK);
        arch(-0.25, shade(DARK, 0.6));
        const lintel = P(mx - fx * 0.05, mz - fz * 0.05, g + 0.38);
        c.solid.rock(lintel[0], lintel[1], lintel[2], 0.55, 0.22, 0.3, b.turn + s.rot + Math.PI / 2, tone("#6f675c"), hashText(`${e.id}lt${b.lx.toFixed(1)}`), 2);
        const apron = P(mx + fx * 0.5, mz + fz * 0.5, g + 0.07);
        flatPatch(c.decal, apron, 0.55, tone("#8f8068"), hashText(`${e.id}ap${b.lx.toFixed(1)}`));
    }

    // Timber nest boxes, half sunk in sand, a pent roof, a dark doorway toward the pool.
    for (const b of p.boxes) {
        const g = G(b.lx, b.lz);
        const q = P(b.lx, b.lz, g - 0.12);
        const f = {x: q[0], y: q[1], z: q[2], rot: s.rot + b.turn};
        c.solid.box(f, 0, 0, 0, 0.8, 0.62, 0.6, TIMBER);
        c.solid.box(f, 0.04, 0.62, 0, 0.92, 0.05, 0.74, TIMBER_DARK, 0);
        c.solid.box(f, 0, 0.04, 0.301, 0.3, 0.3, 0.02, DARK);
        // (A mound of sand banked up its back and sides.)
        c.solid.blob(q[0], g - 0.08, q[2], 0.62, 0.32, 0.55, shade(SAND, 0.95), hashText(`${e.id}bx${b.lz.toFixed(1)}`), 1);
    }

    // Pebble nests: a ring of pebbles and a few in the middle.
    for (const n of p.nests) {
        const g = G(n.lx, n.lz);
        for (let k = 0; k < 16; k++) {
            const a = (k / 16) * Math.PI * 2 + r() * 0.3;
            const rr = k < 12 ? n.r * (0.85 + r() * 0.25) : r() * n.r * 0.5;
            const q = P(n.lx + Math.cos(a) * rr, n.lz + Math.sin(a) * rr, g + 0.06);
            const size = 0.045 + r() * 0.035;
            c.solid.blob(q[0], q[1], q[2], size * 1.2, size * 0.8, size, shade(tone(r() < 0.6 ? "#7d7a72" : "#a8a090"), 0.85 + r() * 0.3), hashText(`${e.id}nest${k}${n.lx.toFixed(1)}`), 0);
        }
    }

    // Tussock: dense clumps of arching straw-green blades (the temperate side and the back's right only).
    for (const tu of p.tussocks) {
        const g = G(tu.lx, tu.lz);
        const base = P(tu.lx, tu.lz, g + 0.04);
        tussock(c.solid, base, tu.h, tu.r, hashText(`${e.id}tu${tu.lx.toFixed(2)}${tu.lz.toFixed(2)}`));
    }

    // Ice blocks afloat.
    for (const f of p.floes) iceBlock(c.solid, P(f.lx, f.lz, L), f.w, f.d, f.turn + s.rot, hashText(`${e.id}ice${f.lx.toFixed(2)}`));

    // The keepers' feeding platform: a plank deck over the water's corner on two legs ashore and two in the water, a
    // rail on its dry sides, steps down to the ground at the back, a feed station (a steel lectern, a fish bucket).
    {
        const d = p.platform;
        const y = L + 0.16;
        const q = P(d.lx, d.lz, y);
        const f = {x: q[0], y, z: q[2], rot: s.rot};
        const planks = 8;
        for (let k = 0; k < planks; k++) c.solid.box(f, 0, 0, -d.d / 2 + (d.d * (k + 0.5)) / planks, d.w, 0.05, d.d / planks - 0.025, shade(TIMBER, 0.9 + 0.2 * r()));
        c.solid.box(f, 0, -0.14, -d.d / 2 + 0.05, d.w, 0.14, 0.08, TIMBER_DARK);
        c.solid.box(f, 0, -0.14, d.d / 2 - 0.05, d.w, 0.14, 0.08, TIMBER_DARK);
        for (const [lx, lz] of [[d.w / 2 - 0.1, -d.d / 2 + 0.1], [d.w / 2 - 0.1, d.d / 2 - 0.1], [-d.w / 2 + 0.1, -d.d / 2 + 0.1], [-d.w / 2 + 0.1, d.d / 2 - 0.1]] as const) {
            const wet = lx < 0;
            const foot = wet ? floor(d.lx + lx, d.lz + lz) : G(d.lx + lx, d.lz + lz) - 0.1;
            const leg = P(d.lx + lx, d.lz + lz, Number.isFinite(foot) ? foot : y - 1.6);
            c.solid.box({x: leg[0], y: leg[1], z: leg[2], rot: s.rot}, 0, 0, 0, 0.12, y - leg[1], 0.12, TIMBER_DARK);
        }
        // The rail along the back and the land side, open over the water.
        for (const [lx, lz, w, dd] of [[0.2, -d.d / 2 + 0.04, d.w - 0.4, 0.06], [d.w / 2 - 0.04, 0, 0.06, d.d]] as const) {
            c.solid.box(f, lx, 0.92, lz, w, 0.06, dd, TIMBER_DARK);
            c.solid.box(f, lx, 0.5, lz, w, 0.04, dd, TIMBER_DARK);
        }
        for (const [lx, lz] of [[d.w / 2 - 0.04, -d.d / 2 + 0.04], [d.w / 2 - 0.04, d.d / 2 - 0.04], [-d.w / 2 + 0.4, -d.d / 2 + 0.04]] as const) c.solid.box(f, lx, 0, lz, 0.07, 0.95, 0.07, TIMBER_DARK);
        // Steps down off its land end to the ground behind.
        const gx = d.lx + d.w / 2 + 0.25;
        const g = G(gx, d.lz);
        const rise = y - g;
        const n = Math.max(2, Math.ceil(rise / 0.2));
        for (let k = 0; k < n; k++) {
            const sy = g + (rise * k) / n;
            const sq = P(gx + 0.28 * (n - 1 - k), d.lz, sy);
            c.solid.box({x: sq[0], y: sy, z: sq[2], rot: s.rot}, 0, 0, 0, 0.3, rise / n, 0.9, shade(TIMBER, 0.85));
        }
        c.solid.box(f, 0.5, 0, 0.35, 0.3, 0.95, 0.24, STEEL);
        c.solid.box(f, 0.5, 0.95, 0.35, 0.42, 0.05, 0.34, STEEL, -0.35);
        c.solid.cylinder(f, -0.2, 0, 0.4, 0.17, 0.2, 0.3, tone("#2f6f9a"), 10);
        c.solid.cylinder(f, -0.2, 0.3, 0.4, 0.18, 0.18, 0.02, tone("#c9d2d6"), 10);
    }

    // The shade sail over the cold corner: three green-grey steel posts leaning out, a tensioned sail between them,
    // sagging to its middle.
    {
        const tops = p.shade.map((m, i) => {
            const g = G(m.x, m.z);
            const h = 2.6 + i * 0.25;
            const foot = P(m.x, m.z, g);
            c.solid.cylinder({x: foot[0], y: g, z: foot[2], rot: 0}, 0, 0, 0, 0.06, 0.05, h, STEEL, 6);
            return P(m.x, m.z, g + h);
        });
        const mid: V3 = [(tops[0][0] + tops[1][0] + tops[2][0]) / 3, (tops[0][1] + tops[1][1] + tops[2][1]) / 3 - 0.25, (tops[0][2] + tops[1][2] + tops[2][2]) / 3];
        for (let i = 0; i < 3; i++) {
            const a = tops[i];
            const b = tops[(i + 1) % 3];
            c.solid.tri(a, b, mid, SAIL);
            c.solid.tri(a, mid, b, shade(SAIL, 0.8));
        }
    }

    // Misting posts: a slim steel post, a cross head with three fine nozzles.
    for (const m of p.misters) {
        const g = G(m.x, m.z);
        const foot = P(m.x, m.z, g);
        const f = {x: foot[0], y: g, z: foot[2], rot: s.rot + 0.4};
        c.solid.cylinder(f, 0, 0, 0, 0.035, 0.03, 2.35, STEEL, 6);
        c.solid.box(f, 0, 2.3, 0, 0.7, 0.035, 0.035, STEEL);
        for (const lx of [-0.33, 0, 0.33]) c.solid.cylinder(f, lx, 2.24, 0, 0.022, 0.022, 0.07, tone("#c9b26a"), 5);
    }

    // The visitors' side: a timber deck along the glass, a low kerb, an interpretive lectern at its end.
    {
        const dz0 = D + 0.05;
        const dz1 = D + 1.75;
        const ax = x0 - 0.4;
        const bx = x1 + 0.4;
        const n = Math.ceil((bx - ax) / 0.16);
        const deckY = (lx: number, lz: number) => Math.max(G(lx, dz0), G(lx, dz1), G(lx, lz)) + 0.09;
        for (let k = 0; k < n; k++) {
            const a = ax + ((bx - ax) * k) / n;
            const bb = ax + ((bx - ax) * (k + 1)) / n - 0.018;
            const y0 = deckY(a, dz0);
            const y1 = deckY(bb, dz0);
            const col = shade(tone("#9a7a56"), 0.88 + 0.22 * Math.abs(Math.sin(k * 12.9898)));
            c.decal.quad(P(a, dz1, y0), P(bb, dz1, y1), P(bb, dz0, y1), P(a, dz0, y0), col);
        }
        // (Its edges: a timber fascia down to the path.)
        face(c.solid, ax, dz1, bx, dz1, (x) => G(x, dz1) - 0.02, (x) => deckY(x, dz0), TIMBER_DARK, 4);
        face(c.solid, ax, dz0, ax, dz1, (x, z) => G(x, z) - 0.02, (x) => deckY(x, dz0), TIMBER_DARK, 1);
        face(c.solid, bx, dz1, bx, dz0, (x, z) => G(x, z) - 0.02, (x) => deckY(x, dz0), TIMBER_DARK, 1);
        // The lectern: a stone plinth, an angled panel (sea blue) with a penguin's silhouette, white-bellied.
        const lx = ax - 0.9;
        const lz = D + 1.0;
        const g = G(lx, lz);
        const q = P(lx, lz, g);
        const f = {x: q[0], y: g, z: q[2], rot: s.rot};
        c.solid.box(f, 0, 0, 0, 0.5, 0.85, 0.35, tone("#9c968a"));
        const tilt = 0.62;
        // (A point on the panel: across `u`, up its slope `v`, `lift` off its face toward the reader.)
        const panelCorner = (u: number, v: number, lift: number): V3 => {
            const lzz = 0.2 - v * Math.cos(tilt) * 0.55 + lift * Math.sin(tilt);
            const ly = 0.85 + v * Math.sin(tilt) * 0.55 + lift * Math.cos(tilt);
            const pp = local({x: q[0], z: q[2], w: 0, d: 0, rot: s.rot}, u, lzz);
            return [pp.x, g + ly, pp.z];
        };
        const panel = (u0: number, v0: number, u1: number, v1: number, colour: RGB, lift: number) => {
            const a = panelCorner(u0, v0, lift);
            const b = panelCorner(u1, v0, lift);
            const cc = panelCorner(u1, v1, lift);
            const d = panelCorner(u0, v1, lift);
            c.solid.quad(a, b, cc, d, colour);
            c.solid.quad(d, cc, b, a, shade(colour, 0.8));
        };
        panel(-0.45, 0, 0.45, 1, tone("#2a5f7f"), 0);
        panel(-0.47, -0.04, 0.47, 1.04, tone("#22313a"), -0.01);
        // The silhouette: a black body, a white belly, an orange-yellow bill patch.
        panel(-0.12, 0.18, 0.08, 0.84, tone("#1a1c1e"), 0.008);
        panel(-0.08, 0.24, 0.05, 0.66, tone("#eef0ea"), 0.014);
        panel(-0.17, 0.7, -0.1, 0.74, tone("#e0a030"), 0.014);
        panel(0.16, 0.2, 0.4, 0.3, tone("#e9e4d4"), 0.008);
        panel(0.16, 0.4, 0.4, 0.46, tone("#e9e4d4"), 0.008);
        panel(0.16, 0.56, 0.36, 0.62, tone("#e9e4d4"), 0.008);
    }
}

/** One water triangle with a colour at each corner (the clear water's depth flags). */
function waterTri(geo: Geo, a: V3, b: V3, c: V3, ca: RGB, cb: RGB, cc: RGB) {
    const n: V3 = [0, 1, 0];
    geo.triShaded(a, b, c, n, n, n, ca, cb, cc);
}

/** A flat irregular patch of earth on the decal (a worn burrow apron). */
function flatPatch(geo: Geo, centre: V3, radius: number, colour: RGB, seed: number) {
    const r = rng(seed);
    const n = 10;
    const phase = r() * 6.28;
    const ring: V3[] = [];
    for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const k = radius * (0.75 + 0.25 * Math.sin(a * 3 + phase));
        ring.push([centre[0] + Math.cos(a) * k, townHeight(centre[0] + Math.cos(a) * k, centre[2] + Math.sin(a) * k) + 0.075, centre[2] + Math.sin(a) * k]);
    }
    for (let i = 0; i < n; i++) geo.tri(centre, ring[(i + 1) % n], ring[i], colour);
}

/** A tussock: a dense mound of long blades arching out and down from a crown. */
function tussock(geo: Geo, base: V3, height: number, radius: number, seed: number) {
    const r = rng(seed);
    const from = geo.triangles;
    const blades = 26;
    for (let i = 0; i < blades; i++) {
        const a = r() * Math.PI * 2;
        const out = radius * (0.5 + r() * 0.7);
        const h = height * (0.65 + r() * 0.45);
        const w = 0.03 + r() * 0.025;
        const ux = Math.cos(a);
        const uz = Math.sin(a);
        const px = -uz * w;
        const pz = ux * w;
        const root: V3 = [base[0] + ux * radius * 0.15, base[1], base[2] + uz * radius * 0.15];
        const knee: V3 = [base[0] + ux * out * 0.45, base[1] + h, base[2] + uz * out * 0.45];
        const tip: V3 = [base[0] + ux * out * 1.15, base[1] + h * (0.35 + r() * 0.3), base[2] + uz * out * 1.15];
        const colour = TUSSOCK[i % 3].map((v) => v * (0.85 + r() * 0.3)) as RGB;
        const l: V3 = [root[0] - px, root[1], root[2] - pz];
        const rr: V3 = [root[0] + px, root[1], root[2] + pz];
        const kl: V3 = [knee[0] - px * 0.7, knee[1], knee[2] - pz * 0.7];
        const kr: V3 = [knee[0] + px * 0.7, knee[1], knee[2] + pz * 0.7];
        for (const [p0, p1, p2] of [[l, rr, kr], [l, kr, kl], [kl, kr, tip]] as Array<[V3, V3, V3]>) {
            geo.tri(p0, p1, p2, colour);
            geo.tri(p0, p2, p1, shade(colour, 0.85));
        }
    }
    if (geo.sheets && geo.triangles > from) geo.sheets.push(from, geo.triangles);
}

/** A floating ice block: an irregular eleven-sided slab, a little domed and tilted, 18 cm under the water and 6 cm over it. */
function iceBlock(geo: Geo, at: V3, w: number, d: number, turn: number, seed: number) {
    const r = rng(seed);
    const n = 11;
    const c = Math.cos(turn);
    const s = Math.sin(turn);
    const ring = Array.from({length: n}, (_, i) => {
        const a = (i / n) * Math.PI * 2 + 0.2;
        const k = 0.62 + r() * 0.48;
        const lx = Math.cos(a) * w * k;
        const lz = Math.sin(a) * d * k;
        return {x: at[0] + lx * c - lz * s, z: at[2] + lx * s + lz * c};
    });
    const top = at[1] + 0.06;
    const shoulder = at[1] + 0.035;
    const bottom = at[1] - 0.18;
    const apex: V3 = [at[0] + (r() - 0.5) * w * 0.4, top + 0.025, at[2] + (r() - 0.5) * d * 0.4];
    for (let i = 0; i < n; i++) {
        const a = ring[i];
        const b = ring[(i + 1) % n];
        const ai: Pt = {x: at[0] + (a.x - at[0]) * 0.75, z: at[2] + (a.z - at[2]) * 0.75};
        const bi: Pt = {x: at[0] + (b.x - at[0]) * 0.75, z: at[2] + (b.z - at[2]) * 0.75};
        geo.tri(apex, [bi.x, top, bi.z], [ai.x, top, ai.z], shade(ICE, 0.94 + r() * 0.1));
        geo.quad([ai.x, top, ai.z], [bi.x, top, bi.z], [b.x, shoulder, b.z], [a.x, shoulder, a.z], shade(ICE, 0.95));
        geo.quad([a.x, shoulder, a.z], [b.x, shoulder, b.z], [b.x, bottom, b.z], [a.x, bottom, a.z], ICE_SIDE);
    }
}

/**
 * ZOO-FIX (the owner, 2026-12-01: "the bridge in the aviary has no collission nor texture / detail, birds are walking
 * through it"): the free-flight dome's raised boardwalk over the lagoon's end (`dome.ts` DOME_BOARDWALK) as built, one
 * pure source for its drawing (`render/dome.ts`), its colliders (`solids.ts`), its deck as a walk surface (the drawn
 * ground's, `drawn-ground.ts`) and its deck's top for a steered walker (`sampler.ts` walkTop, `ark-practice/room.ts`).
 *
 * A timber boardwalk as zoos build them over water: a bent (two posts and a bearer) every 2.4 m, three joists along each
 * bay, sawn deck boards across them, a fascia board each side, a post-and-rail balustrade (handrail, a mid rail, a toe
 * board) on the bents' posts, and a ramp at each end down to the path (three bays, about 1 in 5, flush with the ground
 * at its foot). Solid: its deck from its underside to its top (a body under it, a waterbird swimming or a pheasant on the
 * bank, is clear of it; one at its height is not), its balustrade along both sides from under the fascia to the
 * handrail, its posts from the ground. The water passes under it between the posts.
 *
 * Pure in the town's local frame; the same for every viewer.
 */
import {DOME_BOARDWALK, DOME_BOARDWALK_HEIGHT, DOME_PATH_WIDTH} from "@/ark-scene/islands/town/dome";
import {polylineAt, polylineLength, type Pt} from "@/ark-scene/islands/town/geom";
import {townHeight} from "@/ark-scene/islands/town/ground";
import type {TownSolid} from "@/ark-scene/islands/town/solids";

/** Its measures (m): the deck's width, a bay, the boards, the frame under them, the balustrade, the ramps. */
export const BOARDWALK = {
    width: DOME_PATH_WIDTH,
    bay: 2.4,
    /** A deck board: its width along the walk, the gap between two, its thickness. */
    board: 0.14,
    gap: 0.012,
    thick: 0.04,
    /** The joists' depth under the boards, the bearers' under them: the deck's underside is the bearers' foot. */
    joist: 0.16,
    bearer: 0.2,
    /** The posts' side, set in from the deck's edge to their middles. */
    post: 0.14,
    inset: 0.09,
    /** The handrail's and the mid rail's heights over the deck. */
    rail: 1.05,
    mid: 0.55,
    /** Bays the ramp takes at each end, and its foot over the ground there (flush: a step of a few centimetres stops a walker). */
    rampBays: 3,
    foot: 0
} as const;

/** A bent: where it stands on the line, the walk's direction there (unit), its deck's top (m). */
export type BoardwalkStation = Pt & {dx: number; dz: number; along: number; top: number};

let stationsMemo: BoardwalkStation[] | null = null;

/**
 * The bents from the boardwalk's start (the path's end) to its end: the deck level at the path's end ground plus its
 * rise, each ramp from its foot (flush with the ground there) up to it over `rampBays` bays.
 */
export function domeBoardwalkStations(): BoardwalkStation[] {
    if (stationsMemo) return stationsMemo;
    const line = DOME_BOARDWALK;
    const length = polylineLength(line);
    const n = Math.max(2 * BOARDWALK.rampBays + 1, Math.round(length / BOARDWALK.bay));
    const level = townHeight(line[0].x, line[0].z) + DOME_BOARDWALK_HEIGHT;
    const out: BoardwalkStation[] = [];
    const first = townHeight(line[0].x, line[0].z) + BOARDWALK.foot;
    const last = townHeight(line[line.length - 1].x, line[line.length - 1].z) + BOARDWALK.foot;
    for (let i = 0; i <= n; i++) {
        const along = (i / n) * length;
        const {point, dir} = polylineAt(line, along);
        const up = Math.min(i, n - i) / BOARDWALK.rampBays;
        const foot = i <= n / 2 ? first : last;
        const top = up >= 1 ? level : foot + (level - foot) * up;
        out.push({x: point.x, z: point.z, dx: dir.x, dz: dir.z, along, top});
    }
    return (stationsMemo = out);
}

/** The deck's top over a point (m), or null off the deck: across its width, between its two ends. */
export function domeBoardwalkTop(x: number, z: number): number | null {
    const st = domeBoardwalkStations();
    const half = BOARDWALK.width / 2;
    let best: number | null = null;
    let off = Infinity;
    for (let i = 1; i < st.length; i++) {
        const a = st[i - 1];
        const b = st[i];
        const vx = b.x - a.x;
        const vz = b.z - a.z;
        const l2 = vx * vx + vz * vz;
        if (l2 < 1e-9) continue;
        const t = ((x - a.x) * vx + (z - a.z) * vz) / l2;
        // (The bay it is in, or at a bent where the line turns a little, the nearer of the two either side of it, along
        // its own slope: one surface with no step at a bent, which a walker's step reads as a wall. Never past the ends.)
        const past = Math.max(i === 1 ? 0 : -t, i === st.length - 1 ? 0 : t - 1, 0);
        if (t < (i === 1 ? 0 : -0.1) || t > (i === st.length - 1 ? 1 : 1.1) || past >= off) continue;
        const across = Math.abs((x - a.x) * vz - (z - a.z) * vx) / Math.sqrt(l2);
        if (across > half) continue;
        off = past;
        best = a.top + (b.top - a.top) * t;
    }
    return best;
}

/** Every bay's deck as level pieces no longer than `most` m (a ramp's in short steps, so a box follows its slope). */
function deckPieces(most: number): Array<{x: number; z: number; dx: number; dz: number; length: number; top: number; low: number}> {
    const st = domeBoardwalkStations();
    const out: Array<{x: number; z: number; dx: number; dz: number; length: number; top: number; low: number}> = [];
    for (let i = 1; i < st.length; i++) {
        const a = st[i - 1];
        const b = st[i];
        const span = Math.hypot(b.x - a.x, b.z - a.z);
        const dx = (b.x - a.x) / span;
        const dz = (b.z - a.z) / span;
        const pieces = a.top === b.top ? 1 : Math.max(1, Math.ceil(span / most));
        for (let k = 0; k < pieces; k++) {
            const u0 = k / pieces;
            const u1 = (k + 1) / pieces;
            const y0 = a.top + (b.top - a.top) * u0;
            const y1 = a.top + (b.top - a.top) * u1;
            const um = (u0 + u1) / 2;
            out.push({x: a.x + (b.x - a.x) * um, z: a.z + (b.z - a.z) * um, dx, dz, length: span / pieces, top: Math.max(y0, y1), low: Math.min(y0, y1)});
        }
    }
    return out;
}

/** The deck's underside under a deck top (m): the boards, the joists and the bearers. */
export function boardwalkUnderside(top: number): number {
    return top - BOARDWALK.thick - BOARDWALK.joist - BOARDWALK.bearer;
}

/**
 * Its colliders as town solids: the deck (pieces from its underside to its top), the
 * balustrade along each side of each bay (from under the fascia to the handrail), each post from the ground.
 */
export function domeBoardwalkSolids(): TownSolid[] {
    const out: TownSolid[] = [];
    const half = BOARDWALK.width / 2;
    // (From its underside: under a ramp's foot that is in the ground, so nothing passes under it there.)
    deckPieces(0.6).forEach((p, k) => out.push({id: `dome-boardwalk:deck-${k}`, kind: "deck", shape: "box", x: p.x, z: p.z, hw: half, hd: p.length / 2 + 0.01, rot: Math.atan2(-p.dx, p.dz), base: boardwalkUnderside(p.low), top: p.top, gap: 0}));
    const st = domeBoardwalkStations();
    const side = half - BOARDWALK.inset;
    for (let i = 0; i < st.length; i++) {
        const s = st[i];
        for (const k of [-1, 1]) {
            const px = s.x - s.dz * side * k;
            const pz = s.z + s.dx * side * k;
            out.push({id: `dome-boardwalk:post-${i}${k < 0 ? "l" : "r"}`, kind: "post", shape: "circle", x: px, z: pz, r: BOARDWALK.post * 0.71, base: townHeight(px, pz) - 0.2, top: s.top + BOARDWALK.rail, gap: 0});
            if (i === 0) continue;
            const p = st[i - 1];
            const ax = p.x - p.dz * side * k;
            const az = p.z + p.dx * side * k;
            const low = Math.min(p.top, s.top);
            out.push({id: `dome-boardwalk:rail-${i}${k < 0 ? "l" : "r"}`, kind: "rail", shape: "segment", ax, az, bx: px, bz: pz, r: 0.08, base: Math.min(low - BOARDWALK.thick - BOARDWALK.joist, townHeight((ax + px) / 2, (az + pz) / 2) + 0.05), top: Math.max(p.top, s.top) + BOARDWALK.rail, gap: 0});
        }
    }
    // (Its lamps' posts, on the deck.)
    domeBoardwalkLamps().forEach((l, k) => out.push({id: `dome-boardwalk:lamp-${k}`, kind: "post", shape: "circle", x: l.x, z: l.z, r: 0.08, base: l.y - 0.1, top: l.y + 3.6, gap: 0}));
    return out;
}

/**
 * The deck's top as triangles (x y z per vertex, facing up) for the drawn ground's walk surfaces: what a body on the
 * boardwalk stands on (its feet, its shadow), one quad a bay, the deck's full width.
 */
export function domeBoardwalkFloor(): Float32Array {
    const st = domeBoardwalkStations();
    const half = BOARDWALK.width / 2;
    const out: number[] = [];
    for (let i = 1; i < st.length; i++) {
        const a = st[i - 1];
        const b = st[i];
        const l: [number, number, number] = [a.x - a.dz * half, a.top, a.z + a.dx * half];
        const r: [number, number, number] = [a.x + a.dz * half, a.top, a.z - a.dx * half];
        const l2: [number, number, number] = [b.x - b.dz * half, b.top, b.z + b.dx * half];
        const r2: [number, number, number] = [b.x + b.dz * half, b.top, b.z - b.dx * half];
        out.push(...l, ...r, ...r2, ...l, ...r2, ...l2);
    }
    return new Float32Array(out);
}

/** Its lamps: on the flat deck by the balustrade, every third bent, alternate sides (never in the water beside it). */
export function domeBoardwalkLamps(): Array<{x: number; y: number; z: number}> {
    const st = domeBoardwalkStations();
    const out: Array<{x: number; y: number; z: number}> = [];
    const side = BOARDWALK.width / 2 - BOARDWALK.inset - 0.22;
    for (let i = BOARDWALK.rampBays + 1, j = 0; i < st.length - BOARDWALK.rampBays - 1; i += 3, j++) {
        const s = st[i];
        const k = j % 2 ? -1 : 1;
        out.push({x: s.x - s.dz * side * k, y: s.top, z: s.z + s.dx * side * k});
    }
    return out;
}

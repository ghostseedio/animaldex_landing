/**
 * TOWN-FILM: the camera of a town replay (`entry.ts` play3d): low and near, so that the animal fills a good part of the
 * picture and the town stands behind it (a house, a fence, the square), from a side nothing stands between. Pure: from the
 * animal's recorded way, its drawn size, the town's colliders and its ground; the same file gives the same camera each time.
 *
 * - **Near**: the animal over two fifths of the picture's width (`townDistance`).
 * - **Low**: the target a little over its feet (`TOWN_RAISE`) and the camera as low as the scene lets one stand (a quarter of
 *   its distance over the ground, `index.ts` keepInWorld): it looks 7 degrees down (`TOWN_POLAR`), so the animal stands
 *   under the middle, over the player's bar, and the horizon with the houses is in the upper third.
 * - **The bearing**: worked out for the whole way at once (`townBearings`): at moments along it, for every 15 degrees, what
 *   stands between the camera and the body or across the rest of the picture, whether the camera would stand in something,
 *   how side-on the animal is, where the sun is and what of the town is behind it; then the best way through all of them
 *   with the least turning.
 */

import type {Collider, ColliderKind} from "@/ark-scene/collide/colliders";

const DEG = Math.PI / 180;
/** The picture's height at one metre (the scene's camera: 38 degrees up and down, `index.ts` FOV). */
const TALL_AT_1M = 2 * Math.tan(19 * DEG);
/** How low it looks (the polar angle: 7 degrees off level). */
export const TOWN_POLAR = 83 * DEG;
/** The target over the animal's feet, a share of the distance. */
export const TOWN_RAISE = 0.13;
/** The bearings tried. */
const BEARINGS = 24;
const TURN = (2 * Math.PI) / BEARINGS;
/** Play time between two moments looked at (ms). */
const MOMENT = 400;
/** The slow arc round an animal that stays where it is, over the whole film. */
const ARC = 7 * DEG;

type Point = {x: number; y: number; z: number};
/** Where it is at a play time: its feet (m) and which way it faces. */
export type TownMoment = Point & {yaw: number};

export type TownWay = {
    /** The animal at a play time (null: not known then). */
    at: (play: number) => TownMoment | null;
    duration: number;
    /** Where the file leaves a part out (play ms): the picture may cut there. */
    cutAt: number | null;
    /** Its drawn size (m). */
    length: number;
    height: number;
    distance: number;
    /** The picture's width over its height. */
    aspect: number;
    solids: readonly Collider[];
    /** The clumps of grass, ferns and reeds: how far each reaches round its foot, and up to where. */
    plants?: ReadonlyArray<{x: number; z: number; r: number; top: number}>;
    heightAt: (x: number, z: number) => number;
    /** Where the sun stands (radians, the scene's azimuth) and how much it counts (0: no sun). */
    sun?: {azimuth: number; weight: number} | null;
};

/** How far off the camera stands (m): the animal over two fifths of the picture's width, or of its height for a tall one. */
export function townDistance(length: number, height: number, aspect: number, moving: boolean): number {
    const wide = (2.3 * length) / (TALL_AT_1M * Math.min(Math.max(aspect, 0.3), 1));
    const tall = (2.4 * height) / TALL_AT_1M;
    return Math.min(Math.max(Math.max(wide, tall) * (moving ? 1.25 : 1), 0.05), 40);
}

/** The camera's place for a target `distance` away. */
export function townEye(feet: Point, azimuth: number, distance: number, heightAt: (x: number, z: number) => number, polar = TOWN_POLAR): Point {
    const out = distance * Math.sin(polar);
    const x = feet.x + out * Math.sin(azimuth);
    const z = feet.z + out * Math.cos(azimuth);
    return {x, y: Math.max(feet.y + distance * (TOWN_RAISE + Math.cos(polar)), heightAt(x, z) + Math.min(distance * 0.25, 1.2)), z};
}

/** The part of a line [0, 1] inside a slab, narrowed from `span`; null: none. */
function slab(span: [number, number], from: number, step: number, lo: number, hi: number): [number, number] | null {
    if (Math.abs(step) < 1e-9) return from >= lo && from <= hi ? span : null;
    const a = (lo - from) / step;
    const b = (hi - from) / step;
    const t0 = Math.max(span[0], Math.min(a, b));
    const t1 = Math.min(span[1], Math.max(a, b));
    return t0 <= t1 ? [t0, t1] : null;
}

/** A solid's own frame: a point's place along and across it, and its half sizes there (a circle's: its radius). */
function framed(c: Collider): {local: (x: number, z: number) => [number, number]; lo: [number, number]; hi: [number, number]} {
    if (c.shape === "box") {
        return {
            local: (x, z) => [(x - c.cx) * c.cos - (z - c.cz) * c.sin, (x - c.cx) * c.sin + (z - c.cz) * c.cos],
            lo: [c.hx0, c.hz0],
            hi: [c.hx1, c.hz1]
        };
    }
    if (c.shape === "segment") {
        const length = Math.hypot(c.bx - c.ax, c.bz - c.az) || 1e-6;
        const ux = (c.bx - c.ax) / length;
        const uz = (c.bz - c.az) / length;
        return {local: (x, z) => [(x - c.ax) * ux + (z - c.az) * uz, -(x - c.ax) * uz + (z - c.az) * ux], lo: [-c.r, -c.r], hi: [length + c.r, c.r]};
    }
    return {local: (x, z) => [x - c.cx, z - c.cz], lo: [-c.r, -c.r], hi: [c.r, c.r]};
}

/** Whether the line from `a` to `b` goes through a solid (`grow`: made this much wider all round). */
export function lineMeets(c: Collider, a: Point, b: Point, grow = 0): boolean {
    const f = framed(c);
    const [ax, az] = f.local(a.x, a.z);
    const [bx, bz] = f.local(b.x, b.z);
    let span = slab([0, 1], a.y, b.y - a.y, c.y0, c.y1);
    if (span && c.shape === "circle") {
        // (Round, not square: the line's part within its radius.)
        const dx = bx - ax;
        const dz = bz - az;
        const r = c.r + grow;
        const A = dx * dx + dz * dz;
        const B = ax * dx + az * dz;
        const C = ax * ax + az * az - r * r;
        if (A < 1e-12) return C <= 0;
        const D = B * B - A * C;
        if (D < 0) return false;
        return Math.max(span[0], (-B - Math.sqrt(D)) / A) <= Math.min(span[1], (-B + Math.sqrt(D)) / A);
    }
    span = span && slab(span, ax, bx - ax, f.lo[0] - grow, f.hi[0] + grow);
    return Boolean(span && slab(span, az, bz - az, f.lo[1] - grow, f.hi[1] + grow));
}

/** Whether a point is in a solid or within `margin` of it. */
export function standsIn(c: Collider, p: Point, margin: number): boolean {
    if (p.y < c.y0 - margin || p.y > c.y1 + margin) return false;
    const f = framed(c);
    const [x, z] = f.local(p.x, p.z);
    if (c.shape === "circle") return Math.hypot(x, z) <= c.r + margin;
    return x >= f.lo[0] - margin && x <= f.hi[0] + margin && z >= f.lo[1] - margin && z <= f.hi[1] + margin;
}

/** How much each kind of thing says "this is the town" behind an animal. */
const SAYS: Record<ColliderKind, number> = {building: 1, fence: 0.6, trunk: 0.5, shrub: 0.4, hay: 0.5, rock: 0.4, log: 0.35, post: 0.4, pond: 0.2, cliff: 0.4};
/** What a picture ends at (the others are looked through or past). */
const SOLID = new Set<ColliderKind>(["building", "hay", "rock", "pond", "cliff"]);
/** The bins of the look round (degrees each). */
const BIN = 3;
/** How far up the picture the town is looked for: from under the level (degrees), over so many. */
const UP_FROM = -3;
const UP_OVER = 15;
/** A wall is just behind it within this many times its own room (m, `near`). */
const WALL_NEAR = 6;

/**
 * What of the town is seen all round a place: for every 3 degrees, 0 (nothing) to 1 (a house, whole). A plain wall just behind it
 * hides what is behind that wall.
 */
export function townRound(at: Point, solids: readonly Collider[], near: number): Float32Array {
    const round = new Float32Array(360 / BIN);
    // (By direction: how far up something solid close by reaches, then what of each thing shows over that.)
    const wall = new Float32Array(360 / BIN).fill(UP_FROM);
    const seen: Array<{bin: number; d: number; up: number; says: number}> = [];
    for (const c of solids) {
        const far = Math.hypot(c.cx - at.x, c.cz - at.z);
        if (far - c.reach > 150) continue;
        const spot = (angle: number, d: number) => {
            if (d < near * 0.5) return;
            const bin = Math.floor((((angle / DEG) % 360) + 360) % 360 / BIN) % round.length;
            const up = Math.min(Math.atan2(c.y1 - at.y, d) / DEG, UP_FROM + UP_OVER);
            if (SOLID.has(c.kind) && d < near * WALL_NEAR) wall[bin] = Math.max(wall[bin], up);
            // (A wall at its back says little of where it is, and so does a house far down the road.)
            const apart = d < near * 1.5 ? 0.35 : d < 80 ? 1 : Math.max(1 - (d - 80) / 110, 0.3);
            seen.push({bin, d, up, says: SAYS[c.kind] * apart});
        };
        // (Along an edge, direction by direction, each at its own distance.)
        const along = (ax: number, az: number, bx: number, bz: number) => {
            const [px, pz, ex, ez] = [ax - at.x, az - at.z, bx - ax, bz - az];
            const from = Math.atan2(px, pz);
            const to = Math.atan2(bx - at.x, bz - at.z);
            const turn = Math.atan2(Math.sin(to - from), Math.cos(to - from));
            const n = Math.max(1, Math.ceil(Math.abs(turn) / (BIN * DEG)));
            for (let i = 0; i <= n; i++) {
                const angle = from + (turn * i) / n;
                const across = Math.sin(angle) * ez - Math.cos(angle) * ex;
                spot(angle, i === 0 || Math.abs(across) < 1e-6 ? Math.hypot(px, pz) : i === n ? Math.hypot(px + ex, pz + ez) : Math.abs((px * ez - pz * ex) / across));
            }
        };
        if (c.shape === "segment") along(c.ax, c.az, c.bx, c.bz);
        else if (c.shape === "box") {
            const corner = (x: number, z: number): [number, number] => [c.cx + x * c.cos + z * c.sin, c.cz - x * c.sin + z * c.cos];
            const four = [corner(c.hx0, c.hz0), corner(c.hx1, c.hz0), corner(c.hx1, c.hz1), corner(c.hx0, c.hz1)];
            four.forEach((p, i) => along(p[0], p[1], four[(i + 1) % 4][0], four[(i + 1) % 4][1]));
        } else {
            // (Its width as seen from here; a tree by its crown.)
            const r = c.r + (c.kind === "trunk" ? 1.6 : 0);
            const nx = (c.cz - at.z) / Math.max(far, 1e-3);
            const nz = -(c.cx - at.x) / Math.max(far, 1e-3);
            along(c.cx - nx * r, c.cz - nz * r, c.cx + nx * r, c.cz + nz * r);
        }
    }
    for (const {bin, d, up, says} of seen) {
        const from = d < near * WALL_NEAR ? UP_FROM : wall[bin];
        round[bin] = Math.max(round[bin], (says * Math.max(up - from, 0)) / UP_OVER);
    }
    return round;
}

/** How good a side it is seen from (0: it looks into the camera, 180: from behind; degrees). */
const SIDE: ReadonlyArray<[number, number]> = [[0, 0.5], [30, 0.85], [60, 1], [100, 0.95], [130, 0.2], [180, -1]];
export function sideOn(turn: number): number {
    const deg = Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) / DEG;
    for (let i = 1; i < SIDE.length; i++) {
        const [a, va] = SIDE[i - 1];
        const [b, vb] = SIDE[i];
        if (deg <= b) return va + ((vb - va) * (deg - a)) / (b - a);
    }
    return SIDE[SIDE.length - 1][1];
}

/** How many clumps of leaves are before an animal's middle, over the width of its body, seen from `eye` (or from up to `aside` radians to either side of it). */
export function leavesBefore(plants: NonNullable<TownWay["plants"]>, eye: Point, at: Point, length: number, height: number, aside = 0): number {
    const flat = Math.hypot(at.x - eye.x, at.z - eye.z) || 1e-6;
    const ux = (at.x - eye.x) / flat;
    const uz = (at.z - eye.z) / flat;
    let n = 0;
    for (const g of plants) {
        const along = (g.x - eye.x) * ux + (g.z - eye.z) * uz;
        if (along < -g.r || along > flat) continue;
        const share = Math.max(along, 0) / flat;
        if (g.top < eye.y + (at.y + height * 0.5 - eye.y) * share) continue;
        if (Math.abs((g.x - eye.x) * uz - (g.z - eye.z) * ux) < g.r + length * 0.35 * share + flat * (1 - share) * aside) n++;
    }
    return n;
}

/** What a bearing is worth at one moment (higher is better), from its own camera or from one that stays (`still`). */
function worth(way: TownWay, at: TownMoment, round: Float32Array, {solids, plants}: Near, bearing: number, still?: Point): number {
    const {distance, length, height} = way;
    const eye = still ?? townEye(at, bearing, distance, way.heightAt);
    // (Leaves are kept half a step clear of: between two moments the camera passes through all that lies between.)
    let value = sideOn(bearing - at.yaw) - 10 * Math.min(leavesBefore(plants, eye, at, length, height, still ? 0 : TURN / 2), 2);
    // The sun behind the camera, not in its eye.
    if (way.sun) value += 0.2 * way.sun.weight * Math.cos(bearing - way.sun.azimuth);
    // What is behind it, over the picture's width.
    const half = Math.atan((TALL_AT_1M / 2) * Math.min(way.aspect, 1)) / DEG;
    let seen = 0;
    let n = 0;
    for (let off = -half; off <= half; off += BIN) {
        const deg = ((((bearing / DEG + 180 + off) % 360) + 360) % 360) / BIN;
        seen += round[Math.floor(deg) % round.length];
        n++;
    }
    value += (2.4 * seen) / Math.max(n, 1);
    // What is in the way: of its middle, its head, its tail and its feet.
    const dx = Math.sin(at.yaw);
    const dz = Math.cos(at.yaw);
    const body: Array<[Point, number]> = [
        [{x: at.x, y: at.y + height * 0.5, z: at.z}, 6],
        [{x: at.x + dx * length * 0.4, y: at.y + height * 0.6, z: at.z + dz * length * 0.4}, 4],
        [{x: at.x - dx * length * 0.35, y: at.y + height * 0.45, z: at.z - dz * length * 0.35}, 2],
        [{x: at.x, y: at.y + height * 0.1, z: at.z}, 1]
    ];
    for (const [p, cost] of body) {
        let met = false;
        // (The ground: a bank between.)
        for (let s = 0.2; s < 0.85 && !met; s += 0.2) met = way.heightAt(eye.x + (p.x - eye.x) * s, eye.z + (p.z - eye.z) * s) > eye.y + (p.y - eye.y) * s;
        for (let i = 0; i < solids.length && !met; i++) met = lineMeets(solids[i], eye, p, solids[i].kind === "shrub" ? 0.15 : 0.03);
        if (met) value -= cost;
    }
    // What stands across the rest of the picture before it: a post by the camera, a hedge's end.
    const wide = (TALL_AT_1M / 2) * Math.min(way.aspect, 1) * distance;
    for (const side of [-0.75, -0.4, 0.4, 0.75]) {
        const p = {x: at.x + Math.cos(bearing) * wide * side, y: at.y + height * 0.6, z: at.z - Math.sin(bearing) * wide * side};
        const end = {x: eye.x + (p.x - eye.x) * 0.85, y: eye.y + (p.y - eye.y) * 0.85, z: eye.z + (p.z - eye.z) * 0.85};
        if (solids.some((c) => lineMeets(c, eye, end, 0.03))) value -= 0.5;
    }
    const margin = Math.min(0.12 + distance * 0.08, 0.6);
    if (solids.some((c) => standsIn(c, eye, margin))) value -= 12;
    return value;
}

type Near = {solids: readonly Collider[]; plants: NonNullable<TownWay["plants"]>};

/** What can be in a picture's way near a place, but for the house it is in (cut open, `entry.ts`). */
function nearby(way: TownWay, at: Point, reach: number): Near {
    const body = {x: at.x, y: at.y + way.height * 0.5, z: at.z};
    return {
        solids: way.solids.filter((c) => Math.hypot(c.cx - at.x, c.cz - at.z) - c.reach < reach && !(c.kind === "building" && standsIn(c, body, 0))),
        plants: (way.plants ?? []).filter((g) => Math.hypot(g.x - at.x, g.z - at.z) - g.r < reach)
    };
}

/**
 * The camera's bearing (radians, the scene's azimuth) at every play time of a film.
 */
export function townBearings(way: TownWay): (play: number) => number {
    const parts: Array<[number, number]> = way.cutAt !== null && way.cutAt > 0 && way.cutAt < way.duration ? [[0, way.cutAt], [way.cutAt + 1, way.duration]] : [[0, way.duration]];
    const keys: Array<{play: number; part: number; bearing: number}> = [];
    let still = true;
    let first: TownMoment | null = null;
    parts.forEach(([from, to], part) => {
        // The moments of this part: where it has moved or turned since the one before.
        const moments: Array<TownMoment & {play: number}> = [];
        const count = Math.max(1, Math.ceil((to - from) / MOMENT));
        for (let i = 0; i <= count; i++) {
            const play = from + ((to - from) * i) / count;
            const at = way.at(play);
            if (!at) continue;
            first ??= at;
            if (Math.hypot(at.x - first.x, at.z - first.z) > way.distance * 0.25) still = false;
            const last = moments[moments.length - 1];
            if (last && Math.hypot(at.x - last.x, at.y - last.y, at.z - last.z) < way.distance * 0.08 && Math.abs(Math.sin((at.yaw - last.yaw) / 2)) < 0.07) continue;
            moments.push({...at, play});
        }
        if (!moments.length) return;
        // What each bearing is worth at each of them (the look round at a few of them only: the town hardly changes).
        let round: Float32Array | null = null;
        let roundAt: Point | null = null;
        const worths = moments.map((at) => {
            if (!round || !roundAt || Math.hypot(at.x - roundAt.x, at.z - roundAt.z) > Math.max(4, way.distance)) {
                round = townRound({x: at.x, y: at.y + way.height, z: at.z}, way.solids, way.length + way.distance * 0.3);
                roundAt = at;
            }
            const near = nearby(way, at, way.distance + 2);
            return Array.from({length: BEARINGS}, (_, k) => worth(way, at, round!, near, k * TURN));
        });
        // The best way through them, turning as little as it can; each counts for as long as it lasts (it may stand there for seconds).
        const lasts = moments.map((at, i) => Math.max(((moments[i + 1]?.play ?? to) - at.play) / MOMENT, 1));
        const best: number[][] = [worths[0].map((v) => v * lasts[0])];
        const from_: number[][] = [];
        for (let i = 1; i < moments.length; i++) {
            const seconds = Math.max((moments[i].play - moments[i - 1].play) / 1000, 0.1);
            const row: number[] = [];
            const back: number[] = [];
            for (let k = 0; k < BEARINGS; k++) {
                let top = -Infinity;
                let at = 0;
                for (let j = 0; j < BEARINGS; j++) {
                    const steps = Math.min(Math.abs(k - j), BEARINGS - Math.abs(k - j));
                    let value = best[i - 1][j] - (0.35 * steps * steps) / seconds;
                    // (And it sees all that it turns past on its way there.)
                    const round1 = (k - j + BEARINGS) % BEARINGS === steps ? 1 : BEARINGS - 1;
                    for (let s = 1; s < steps; s++) value -= Math.max(worths[i][k] - worths[i][(j + s * round1) % BEARINGS], 0);
                    if (value > top) {
                        top = value;
                        at = j;
                    }
                }
                row.push(top + worths[i][k] * lasts[i]);
                back.push(at);
            }
            best.push(row);
            from_.push(back);
        }
        let k = best[best.length - 1].reduce((b, v, i, row) => (v > row[b] ? i : b), 0);
        const chosen: number[] = [k];
        for (let i = moments.length - 1; i > 0; i--) chosen.unshift((k = from_[i - 1][k]));
        // Unwound (no turn the long way round) and made smooth.
        const angles = chosen.map((c) => c * TURN);
        for (let i = 1; i < angles.length; i++) angles[i] = angles[i - 1] + Math.atan2(Math.sin(angles[i] - angles[i - 1]), Math.cos(angles[i] - angles[i - 1]));
        for (let pass = 0; pass < 3; pass++) for (let i = 1; i < angles.length - 1; i++) angles[i] = (angles[i - 1] + angles[i] * 2 + angles[i + 1]) / 4;
        moments.forEach((at, i) => keys.push({play: at.play, part, bearing: angles[i]}));
    });
    if (!keys.length) return () => 0;
    const arc = still ? ARC : 0;
    return (play) => {
        const part = parts.length > 1 && play > parts[0][1] ? 1 : 0;
        const own = keys.filter((k) => k.part === part);
        const list = own.length ? own : keys;
        const drift = arc * (Math.min(Math.max(play / way.duration, 0), 1) - 0.5);
        let i = 0;
        while (i < list.length - 1 && list[i + 1].play <= play) i++;
        const a = list[i];
        const b = list[Math.min(i + 1, list.length - 1)];
        const share = b.play > a.play ? Math.min(Math.max((play - a.play) / (b.play - a.play), 0), 1) : 0;
        return a.bearing + (b.bearing - a.bearing) * (share * share * (3 - 2 * share)) + drift;
    };
}

/** A still picture's part of the way: its play times, its middle (at the height and turn it has halfway) and how far across it is. */
export type StillPart = TownMoment & {from: number; to: number; span: number};

/** A still picture lasts this long at least (ms), however fast the animal goes. */
const STILL_LEAST = 2500;
/** From further off a pool's rim or a stone would hide a small animal: the still picture of a part of a way looks down more (13 degrees). */
const STILL_POLAR = 77 * DEG;

/**
 * Calm motion (the phone's setting): the camera never moves, so a long way is cut into still pictures, each of a part of it
 * no more than `most` metres across, where the animal is still seen well.
 */
export function stillParts(at: (play: number) => TownMoment | null, duration: number, cutAt: number | null, most: number): StillPart[] {
    const parts: Array<{from: number; to: number; box: [number, number, number, number]}> = [];
    for (let play = 0; play <= duration; play += 100) {
        const p = at(play);
        if (!p) continue;
        const last = parts[parts.length - 1];
        // (Never across the place where the file leaves a part out.)
        if (last && !(cutAt !== null && last.to <= cutAt && play > cutAt)) {
            const [x0, x1, z0, z1] = [Math.min(last.box[0], p.x), Math.max(last.box[1], p.x), Math.min(last.box[2], p.z), Math.max(last.box[3], p.z)];
            if (Math.hypot(x1 - x0, z1 - z0) <= most || play - last.from < STILL_LEAST) {
                last.box = [x0, x1, z0, z1];
                last.to = play;
                continue;
            }
        }
        parts.push({from: play, to: play, box: [p.x, p.x, p.z, p.z]});
    }
    return parts.map(({from, to, box}) => {
        const p = at((from + to) / 2)!;
        return {from, to, x: (box[0] + box[1]) / 2, y: p.y, z: (box[2] + box[3]) / 2, yaw: p.yaw, span: Math.hypot(box[1] - box[0], box[3] - box[2])};
    });
}

/**
 * A still picture's camera: far enough off for its whole part of the way, the animal within the picture at both ends, and on
 * the side it is best seen from all along it.
 */
export function stillView(way: TownWay, part: StillPart): {distance: number; azimuth: number; polar: number} {
    const across = (TALL_AT_1M / 2) * Math.min(Math.max(way.aspect, 0.3), 1);
    const distance = Math.min(Math.max(way.distance, (part.span * 0.6 + way.length * 0.8) / (across * 0.8)), 60);
    const polar = part.span > way.length ? STILL_POLAR : TOWN_POLAR;
    const wide = {...way, distance};
    const moments: TownMoment[] = [];
    for (let play = part.from; play <= part.to; play += MOMENT) {
        const at = way.at(play);
        if (at) moments.push(at);
    }
    const round = townRound({x: part.x, y: part.y + way.height, z: part.z}, way.solids, way.length + distance * 0.3);
    const near = nearby(way, part, distance + part.span + 2);
    let best = 0;
    let top = -Infinity;
    for (let k = 0; k < BEARINGS; k++) {
        const eye = townEye(part, k * TURN, distance, way.heightAt, polar);
        const value = moments.reduce((sum, at) => sum + worth(wide, at, round, near, k * TURN, eye), 0);
        if (value > top) [top, best] = [value, k];
    }
    return {distance, azimuth: best * TURN, polar};
}

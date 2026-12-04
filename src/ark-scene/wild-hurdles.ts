/**
 * Lane PC-FEEL (coordinator 70 for the owner, 12-04: "every movement for wild animals too"): a wild walker jumps the low
 * logs and rocks its kind can clear, as a steered one does (`ark-control/hurdle.ts`), instead of always walking round.
 * The schedule's walk path (the nav grid's, round every solid thing) is shortened where a straight run across a hurdle
 * its jump clears (`ark-control/jump.ts` jumpOf: its height over the hurdle's top, its length over the hurdle's depth
 * with its body either side) saves a detour; the run is otherwise clear for its body and on walkable ground. The leg
 * keeps its hops (distances along its path); `hopAt` places it on its arc there, crossing each in the arc's own time.
 * Pure: the world's colliders and ground only, no randomness, so every viewer sees the same.
 */
import type {Collider} from "@/ark-scene/collide/colliders";
import {colliderDistance} from "@/ark-scene/collide/colliders";
import type {NavGrid, NavPoint} from "@/ark-scene/behaviour-nav";
import {porpoiseLeap, type Porpoise} from "@/ark-scene/locomotion/wing-swim";

export type Hop = {
    /** Along the path (m): where it leaves the ground and lands. */
    a: number;
    b: number;
    /** The arc's height over its line (m). */
    h: number;
};
export type JumpReach = {height: number; length: number};

const G = 9.81;
/** Only these are jumped (the owner: "a fallen log, a low boulder"); a fence, a wall, a trunk: round, as before. */
const JUMPED: ReadonlySet<string> = new Set(["log", "rock"]);
/** A shortcut must save at least this much walking (m) to be taken. */
const SAVES_M = 0.8;
/** How far ahead (path points) a shortcut may reach. */
const AHEAD = 10;

const segLength = (path: NavPoint[], i: number, j: number) => {
    let d = 0;
    for (let k = i + 1; k <= j; k++) d += Math.hypot(path[k].x - path[k - 1].x, path[k].z - path[k - 1].z);
    return d;
};

/**
 * Its walk path with the detours round jumpable hurdles cut short, and the hops on it; the path as it was (no hops) when
 * there is nothing to jump. `heightAt` the ground; `slope` its walk's steepest.
 */
export function leapOver(nav: NavGrid, heightAt: (x: number, z: number) => number, path: NavPoint[], jump: JumpReach | null, bodyR: number, slope: number): {path: NavPoint[]; hops: Hop[] | null} {
    const solid = nav.colliders;
    const none = {path, hops: null};
    if (!jump || !solid || path.length < 3 || jump.height < 0.1) return none;
    // The hurdles near the way it can jump: low enough under its arc, with room for its legs (a fifth of its height).
    const can = new Set<Collider>();
    const seen = new Set<Collider>();
    const scratch: Collider[] = [];
    for (const p of path) {
        for (const c of solid.near(p.x, p.z, 3, scratch)) {
            if (seen.has(c)) continue;
            seen.add(c);
            if (!JUMPED.has(c.kind) || c.soft) continue;
            const top = c.y1 - heightAt(c.cx, c.cz);
            if (top > 0.04 && top <= jump.height * 0.8) can.add(c);
        }
    }
    if (!can.size) return none;
    const skip = (c: Collider) => can.has(c);
    const out: NavPoint[] = [path[0]];
    const hops: Hop[] = [];
    let along = 0;
    let i = 0;
    while (i < path.length - 1) {
        let taken = -1;
        let spans: Array<[number, number]> = [];
        for (let j = Math.min(path.length - 1, i + AHEAD); j >= i + 2; j--) {
            const a = path[i];
            const b = path[j];
            const straight = Math.hypot(b.x - a.x, b.z - a.z);
            if (straight < 0.3 || segLength(path, i, j) - straight < SAVES_M) continue;
            // Across a hurdle (not clear without it), clear but for the hurdles it jumps, on its own walkable ground.
            if (nav.runClear(a, b, bodyR) || !nav.runClear(a, b, bodyR, skip)) continue;
            const ux = (b.x - a.x) / straight;
            const uz = (b.z - a.z) / straight;
            // (Not under the hurdle: the walk grid leaves its cells out, and it is in the air there.)
            let ground = true;
            for (let t = 0; t <= straight && ground; t += 0.5) {
                const px = a.x + ux * t;
                const pz = a.z + uz * t;
                let over = false;
                for (const c of solid.near(px, pz, bodyR + 0.6, scratch)) if (can.has(c) && colliderDistance(c, px, pz) < bodyR + 0.6) over = true;
                if (!over && !nav.walkable(px, pz, slope)) ground = false;
            }
            if (!ground) continue;
            // Each stretch it is over a hurdle, its body either side: one jump each, within its length.
            const found: Array<[number, number]> = [];
            let s0 = -1;
            for (let t = 0; t <= straight + 1e-6; t += 0.05) {
                const px = a.x + ux * t;
                const pz = a.z + uz * t;
                let inside = false;
                for (const c of solid.near(px, pz, bodyR, scratch)) if (can.has(c) && colliderDistance(c, px, pz) < bodyR) inside = true;
                if (inside && s0 < 0) s0 = t;
                if (!inside && s0 >= 0) {
                    found.push([s0, t]);
                    s0 = -1;
                }
            }
            if (s0 >= 0) continue;
            if (!found.length || found.some(([p, q]) => q - p + 0.3 > jump.length || p < 0.3 || q > straight - 0.3)) continue;
            taken = j;
            spans = found;
            break;
        }
        if (taken < 0) {
            along += Math.hypot(path[i + 1].x - path[i].x, path[i + 1].z - path[i].z);
            out.push(path[i + 1]);
            i++;
            continue;
        }
        const a = path[i];
        const b = path[taken];
        for (const [p, q] of spans) {
            const mid = (p + q) / 2;
            const s = Math.min((q - p) / 2 + 0.15, jump.length / 2);
            const ux = (b.x - a.x) / Math.hypot(b.x - a.x, b.z - a.z);
            const uz = (b.z - a.z) / Math.hypot(b.x - a.x, b.z - a.z);
            let top = 0;
            for (const c of Array.from(can)) if (colliderDistance(c, a.x + ux * mid, a.z + uz * mid) < bodyR + 0.3) top = Math.max(top, c.y1 - heightAt(c.cx, c.cz));
            hops.push({a: along + mid - s, b: along + mid + s, h: Math.min(jump.height, top + 0.15)});
        }
        along += Math.hypot(b.x - a.x, b.z - a.z);
        out.push(b);
        i = taken;
    }
    return hops.length ? {path: out, hops} : none;
}

/**
 * Where along its path (m) it is at a share `u` of its leg's time, each hop crossed in its arc's own time (2√(2h/g))
 * and the walking between them at an even pace over the rest; and its height over its line there (m).
 */
export function hopAt(hops: Hop[], total: number, seconds: number, u: number): {d: number; lift: number} {
    const flight = hops.map((h) => 2 * Math.sqrt((2 * h.h) / G));
    const hopLen = hops.reduce((s, h) => s + (h.b - h.a), 0);
    const walkTime = seconds - flight.reduce((s, f) => s + f, 0);
    const walkLen = total - hopLen;
    // (Too short a leg for its hops' own time: evenly, the arcs as they fall.)
    if (walkTime <= 0.05 * seconds || walkLen <= 0) {
        const d = u * total;
        return {d, lift: liftAt(hops, d)};
    }
    let t = Math.min(Math.max(u, 0), 1) * seconds;
    let d = 0;
    for (let k = 0; k <= hops.length; k++) {
        const end = k < hops.length ? hops[k].a : total;
        const walkT = ((end - d) / walkLen) * walkTime;
        if (t <= walkT) return {d: d + (t / Math.max(walkT, 1e-9)) * (end - d), lift: 0};
        t -= walkT;
        d = end;
        if (k === hops.length) break;
        const h = hops[k];
        if (t <= flight[k]) {
            const f = t / flight[k];
            return {d: h.a + f * (h.b - h.a), lift: 4 * h.h * f * (1 - f)};
        }
        t -= flight[k];
        d = h.b;
    }
    return {d: total, lift: 0};
}

function liftAt(hops: Hop[], d: number): number {
    for (const h of hops) {
        if (d >= h.a && d <= h.b) {
            const f = (d - h.a) / (h.b - h.a);
            return 4 * h.h * f * (1 - f);
        }
    }
    return 0;
}

/**
 * PC-FEEL signature movement 14 (and the penguins' porpoising, 4): a wild porpoiser's leaps along a fast water leg, the
 * steered mover's rule (`ark-control/movement.ts` finishSwim): only at its crossover or over and near its top swim, each
 * leap its arc at the leg's speed (`porpoiseLeap`), one every `every` metres (its leap's share of the run), the first
 * after a run's swim. `under` (m) how far under the surface it swims there: the arc lifts it out from there. Null: no leap
 * (too slow, too short). Pure: the leg's length and time only, so every viewer sees the same.
 */
export function porpoiseHops(p: Porpoise, total: number, seconds: number, under: number): Hop[] | null {
    const speed = seconds > 0 ? total / seconds : 0;
    if (!(speed >= Math.max(p.from, 0.9 * p.speed)) || under > 1.5) return null;
    const leap = porpoiseLeap(speed, p);
    const hops: Hop[] = [];
    for (let a = leap.every - leap.length; a + leap.length <= total - 0.5; a += leap.every) hops.push({a, b: a + leap.length, h: leap.height + Math.max(under, 0)});
    return hops.length ? hops : null;
}

/** A wild dolphin's travel bouts along a water leg (`porpoiseBouts`): stretches by distance (m) and their speeds (m/s), the leaps, and how far under the surface it rides in a burst (m). */
export type Bouts = {segs: Array<{a: number; b: number; burst: boolean; speed: number}>; hops: Hop[]; ride: number};

/** A travelling leg's glide, as a share of its mean speed (the slower stretches between bursts; Weihs 2002's coast). */
const GLIDE_SHARE = 0.75;

/**
 * PC-FEEL signature movement 14, wild (coordinator 70: "keep the leg's start, end and average speed, but shape the speed
 * into cited travel bouts"): a dolphin's leg as Weihs 2002's porpoising cycle (Integr Comp Biol 42:1071: a burst of
 * swimming up to a speed over the crossover, a leap, then a coast that loses speed): bursts at its top swim with one
 * porpoising leap each (the steered mover's leap, `porpoiseLeap`: a third of the burst's way in the air), between slower
 * glides, the glide speed solved so the leg keeps its length and its time exactly. Only a travelling leg (a mean of at
 * least 1 m/s, room for a burst); else null and it swims as before. `random` the leg's own seeded draws (the same for
 * every viewer); `bodyLength` its length (in a burst it rides a third of it under the surface).
 */
export function porpoiseBouts(p: Porpoise, total: number, seconds: number, bodyLength: number, random: () => number): Bouts | null {
    if (p.from <= 0 || seconds <= 0 || total <= 0) return null;
    const mean = total / seconds;
    const burst = Math.max(p.speed, p.from);
    const leap = porpoiseLeap(burst, p);
    if (mean < 1 || mean >= burst) return null;
    // Its distance in bursts, the rest gliding at GLIDE_SHARE of its mean: L = Lb + Lg and T = Lb/vb + Lg/vg.
    const glide0 = mean * GLIDE_SHARE;
    const share = (seconds - total / glide0) / (total / burst - total / glide0);
    const n = Math.floor((share * total) / leap.every);
    if (n < 1) return null;
    const burstLen = n * leap.every;
    const glideLen = total - burstLen;
    const glideTime = seconds - burstLen / burst;
    if (glideLen <= 0 || glideTime <= 0) return null;
    const glide = glideLen / glideTime;
    // The glides between: n + 1 of them, their lengths by seeded weights.
    const w = Array.from({length: n + 1}, () => 0.5 + random());
    const sum = w.reduce((s, v) => s + v, 0);
    const segs: Bouts["segs"] = [];
    const hops: Hop[] = [];
    const ride = 0.3 * Math.max(bodyLength, 0.3);
    let at = 0;
    for (let i = 0; i <= n; i++) {
        const g = (glideLen * w[i]) / sum;
        if (g > 0) segs.push({a: at, b: at + g, burst: false, speed: glide});
        at += g;
        if (i === n) break;
        segs.push({a: at, b: at + leap.every, burst: true, speed: burst});
        hops.push({a: at + leap.every - leap.length, b: at + leap.every, h: leap.height + ride});
        at += leap.every;
    }
    segs[segs.length - 1].b = total;
    return {segs, hops, ride};
}

/**
 * Where along its leg (m) it is at a share `u` of the leg's time on its bouts, its lift over its line in a leap (m), and
 * how far it has risen to ride the surface (0 under, 1 at the surface: up in a burst's first stretch, down in the glide after).
 */
export function boutAt(b: Bouts, seconds: number, u: number): {d: number; lift: number; rise: number} {
    let t = Math.min(Math.max(u, 0), 1) * seconds;
    let d = b.segs[b.segs.length - 1].b;
    for (const s of b.segs) {
        const dt = (s.b - s.a) / s.speed;
        if (t <= dt) {
            d = s.a + t * s.speed;
            break;
        }
        t -= dt;
    }
    let rise = 0;
    for (let i = 0; i < b.segs.length; i++) {
        const s = b.segs[i];
        if (d < s.a || d > s.b) continue;
        const f = (d - s.a) / Math.max(s.b - s.a, 1e-9);
        const ease = (v: number) => {
            const c = Math.min(Math.max(v, 0), 1);
            return c * c * (3 - 2 * c);
        };
        rise = s.burst ? ease(f / 0.3) : i > 0 && b.segs[i - 1].burst ? 1 - ease(f / 0.3) : 0;
        break;
    }
    return {d, lift: liftAt(b.hops, d), rise};
}

/**
 * ARK-MATING-SHOWN (decision 416, owner 2026-11-20: "animals will look for eachother"; "an adult without a reachable
 * partner shows as looking for a mate"): an adult whose released state is `mate_seeking` (E6's read, `animal.state`)
 * does not stand idle. While its day has it awake and about, it roams in a loop about where its day
 * has it, a few of its own lengths out, and between the walks stops and looks about (its head turning one way, then the
 * other). On land only: one its day has in the water, the air, a tree or asleep is left as it is. Pure in the shared clock and its id, the same for every viewer; nothing here decides anything, and it is
 * never a herd's figure's job (only an animal drawn one by one takes an act pose).
 *
 * A meal, a mating, a birth or a moment has the animal first (`busy`). It eases in when the state arrives and out when
 * it goes, so nobody jumps.
 *
 * ZOOGLITCH (the owner, 2026-11-24: zoo enclosures "glitch when I get close"): who takes the act must never depend on
 * the act's own outcome. The scene's host took only an animal drawn this frame (`middle`); the loop (three of its
 * lengths out, an eland's 7.6 m, a giraffe's 12 m) put it out of view or into another level, so the next frame it was not
 * drawn, lost the act, was drawn back where its day has it, and took the act again: the live Ark's mate-seeking eland in
 * the savanna paddock blinked in and out every frame or two with the camera still, 13 m between its two places, and a
 * giraffe beside it, shoved off the act's spot at once (`keepApart`) on the frames the act was there, snapped 3.1 m back
 * and forth with it. Now an
 * animal the scene poses (`seekLive`: posed in the last second, whatever its act) takes it; one that starts the act eases
 * out from where its day has it (`EASE`), so one coming into range never jumps onto its loop; and its loop keeps inside
 * its enclosure or pen (`bound`: an act's pose skips the bound its schedule's pose gets, and the loop reaches three
 * lengths out).
 *
 * CROWD (the owner, 2026-12-01: at the farm's donkey "animals moving backwards around it, or sideways", "gliding without
 * moving their legs", "teleporting"): the loop is about its day's place, which moves too, and its pen then clamps it
 * (`bound`, with the pen's trough and shelter), so what was drawn travelled sideways or backwards to the loop's heading,
 * slid on in its "look about" stops, and flipped from side to side of a hay bale 0.2 to 0.7 m a frame. Now each seeker is
 * drawn by a walker (`seekWalk`) that follows that pose at no more than a brisk walk, faces the way it actually goes
 * (turning at a walker's rate), and walks or stands by how fast it actually moves; and the loop's heading is kept in
 * (−π, π] (it was the loop's whole angle, ~1.8e8 rad on the shared clock, and every wrap of it looped ~3e7 times).
 * When its day stops being about, it walks back to its day's place before letting go (it snapped there).
 *
 * LOCATION (round 2, the owner: "no glitching, jumping, disappearing or teleporting EVER"): the walker was each page's
 * own (stepped by that page's frames from whenever it first drew the seeker), so two viewers of the same pen saw the
 * horse, the donkey, the alpaca and the sheep 0.5 to 1.2 m apart. Now it is pure in the shared clock: stepped on a fixed
 * grid (`SEEK_GRID`, the same instants on every page) from a canonical start (the beginning of its last finished look
 * about, `seekAnchor`, where any walker has caught its standing loop pose), and drawn between the two grid states about
 * now. Every page that draws it computes the same states, whenever it started.
 */

import type {ActPose} from "@/ark-scene/acts";

export type LiveSeekingHost<E> = {
    find: (id: string) => E | null;
    /** Its day's place at a time; null off its day (held, housed) or in the air. */
    scheduleAt: (entry: E, epoch: number) => {x: number; z: number; yaw: number; doing: string; aloft: boolean} | null;
    ground: (x: number, z: number) => number;
    walk: (entry: E) => number;
    length: (entry: E) => number;
    setAct: (entry: E, pose: ActPose | null) => void;
    busy: (entry: E) => boolean;
    /** Its hard bound (a zoo enclosure's mask, a pen's rails), moving the pose's x and z in place; absent: none. */
    bound?: (entry: E, pose: ActPose) => void;
    /** LOCATION: where it was drawn last (null: not drawn of late); absent: where its day has it. Taken up from there. */
    drawn?: (entry: E) => {x: number; z: number; yaw: number} | null;
    /** CROWD: drawn by its walker (`seekWalk`); false draws the loop's pose as it is (development A/B). Absent: on. */
    walker?: () => boolean;
};

/** How recently (s) the scene must have posed an animal for it to take the act (`seekLive`). */
export const SEEK_POSED_WITHIN = 1;

/**
 * Whether an animal takes the seeking act: aboard, not the visitor, and posed by the scene in the last
 * `SEEK_POSED_WITHIN` seconds (`posedAt`, the scene's clock, set for every animal it works a pose out for, in view or
 * not). Never whether it is drawn: drawn is what the act itself changes.
 */
export function seekLive(e: {held?: boolean; visitor?: boolean; posedAt?: number}, now: number): boolean {
    return !e.held && !e.visitor && e.posedAt !== undefined && now - e.posedAt >= 0 && now - e.posedAt < SEEK_POSED_WITHIN;
}

/** Within this of the camera (m, its day's place) a seeker takes the act; it lets it go past `SEEK_FAR` (`seekNear`). */
export const SEEK_NEAR = 120;
export const SEEK_FAR = 140;

/**
 * Whether a seeker is near enough the camera to walk its loop: its day's place (never where its act has walked it, so the
 * act cannot take it out of range) within `SEEK_NEAR`, kept until past `SEEK_FAR`. Posed is not enough: the scene poses
 * every animal brought out, and every mate seeker it posed walked its loop each frame, a millisecond a frame on a low
 * phone's island view with none of them on screen (2026-11-24 A/B, the `scenery` section).
 */
export function seekNear(distance: number, taken: boolean): boolean {
    return distance < (taken ? SEEK_FAR : SEEK_NEAR);
}

/** One loop: walking this long (s), then looking about this long. */
export const SEEK_WALK = 9;
export const SEEK_LOOK = 5;
const EASE = 3;
/** Only while its day has it about on the ground (`behaviour-schedule.ts` ArkDoing): never asleep, at rest, in a tree, in the air or in the water. */
const ABOUT = new Set(["watch", "wander", "forage", "graze", "browse", "drink", "bask", "groom"]);

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);
const ease = (u: number) => {
    const c = clamp(u, 0, 1);
    return c * c * (3 - 2 * c);
};
function unit(key: string): number {
    let h = 2166136261;
    for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
    return ((h >>> 0) % 100000) / 100000;
}

/** How far round its loop (radians) and whether it is walking, `t` seconds on the shared clock. Pure. */
export function seekPhase(id: string, t: number, radius: number, pace: number): {angle: number; walking: boolean; look: number} {
    const period = SEEK_WALK + SEEK_LOOK;
    const shifted = t + unit(`${id}#seek`) * period;
    const n = Math.floor(shifted / period);
    const u = shifted - n * period;
    const walked = n * SEEK_WALK + Math.min(u, SEEK_WALK);
    const speed = clamp(pace, 0.2, 3) * 0.6;
    const sign = unit(`${id}#way`) < 0.5 ? -1 : 1;
    const angle = unit(`${id}#start`) * Math.PI * 2 + sign * ((walked * speed) / Math.max(radius, 0.05));
    return {angle, walking: u < SEEK_WALK, look: u < SEEK_WALK ? 0 : Math.sin(((u - SEEK_WALK) / SEEK_LOOK) * Math.PI * 2) * 0.9};
}

/** The roaming pose about `at` (its day's place), with `k` (0..1) of the loop's reach. Pure. */
export function seekPose(id: string, at: {x: number; z: number; yaw: number}, t: number, length: number, pace: number, k: number, ground: (x: number, z: number) => number): ActPose {
    const radius = clamp(length * 3, 1.2, 40);
    const p = seekPhase(id, t, radius, pace);
    const p0 = seekPhase(id, 0, radius, pace).angle;
    // (A loop through its day's place: centred a radius off it, so with k at 0 it is exactly where its day has it.)
    const cx = at.x - Math.sin(p0) * radius;
    const cz = at.z - Math.cos(p0) * radius;
    const x = at.x + (cx + Math.sin(p.angle) * radius - at.x) * k;
    const z = at.z + (cz + Math.cos(p.angle) * radius - at.z) * k;
    const sign = unit(`${id}#way`) < 0.5 ? -1 : 1;
    const along = p.angle + (sign * Math.PI) / 2;
    const yaw = k < 0.05 ? at.yaw : wrapAngle(along + (p.walking ? 0 : p.look));
    const speed = p.walking ? clamp(pace, 0.2, 3) * 0.6 * k : 0;
    return {x, z, base: ground(x, z), yaw, pitch: 0, roll: 0, scale: 1, dim: 0, hidden: false, state: p.walking && k > 0.05 ? "walk" : "scan", speed, roam: true};
}

/** An angle in (−π, π]. */
export function wrapAngle(a: number): number {
    if (!Number.isFinite(a)) return 0;
    const w = a - Math.PI * 2 * Math.floor((a + Math.PI) / (Math.PI * 2));
    return w <= -Math.PI ? w + Math.PI * 2 : w;
}

/** A seeker as drawn: where, facing, its velocity (m/s, eased), and the goal it heads for (the loop's pose, eased). */
export type SeekWalker = {x: number; z: number; yaw: number; vx: number; vz: number; gx: number; gz: number; at: number};

/** Its goal follows the loop's pose over this (s): a clamp flipping it frame to frame averages out. */
const GOAL_EASE = 0.15;
/** How quickly the walker closes on its goal (s). */
const WALK_LAG = 0.12;
/** Its velocity's easing (s), for its clip. */
const WALK_V_EASE = 0.25;
/** It turns at most this fast (rad/s), as a walker turns. */
const WALK_TURN = 2.4;
/** Within this of its goal (m, at least) it has arrived: it shuffles there at most `SHUFFLE` m/s and looks about. */
const SETTLE = 0.12;
const SHUFFLE = 0.1;
/** Further than this (m, at least) from its loop's pose, it is put there (a new layout, a long gap): no slow walk across. */
const WALK_SNAP = 8;

/** The walker's top speed (m/s): a brisk walk at its own pace, never under 0.6. */
export function seekWalkMost(pace: number): number {
    return Math.max(clamp(pace, 0.2, 3) * 1.2, 0.6);
}

/**
 * CROWD: one step of a seeker's walker toward `want` (the loop's pose, bound), `epoch` on the shared clock. Pure in its
 * inputs. It heads for its goal (the pose, eased) facing it: it turns toward it at a walker's rate and goes forward only
 * as it comes to face it (never sideways or backwards), quickly but never faster than `most` (m/s); arrived, it shuffles
 * and takes the pose's own heading (its look about). It walks or stands by its own speed. `want` is returned changed.
 */
export function seekWalk(w: SeekWalker | null, want: ActPose, epoch: number, length: number, most: number, snap = true): {walker: SeekWalker; pose: ActPose} {
    const gapNow = w ? epoch - w.at : 0;
    if (!w || (snap && (!(gapNow > 0) || gapNow > 1 || Math.hypot(want.x - w.x, want.z - w.z) > Math.max(WALK_SNAP, length * 4)))) {
        const yaw = wrapAngle(want.yaw);
        const walker = {x: want.x, z: want.z, yaw, vx: 0, vz: 0, gx: want.x, gz: want.z, at: epoch};
        return {walker, pose: Object.assign(want, {yaw, state: "scan", speed: 0})};
    }
    // (LOCATION: `snap` false, never put anywhere once it has started: however far its goal, it walks there; a long gap in
    // the frames is stepped as a quarter of a second. Taken up 8.7 m from its loop's pose, the farm's donkey was put there.)
    if (!(gapNow > 0)) return {walker: w, pose: Object.assign(want, {x: w.x, z: w.z, yaw: w.yaw, state: "scan", speed: 0})};
    const dt = snap ? gapNow : Math.min(gapNow, 0.25);
    const kg = 1 - Math.exp(-dt / GOAL_EASE);
    const gx = w.gx + (want.x - w.gx) * kg;
    const gz = w.gz + (want.z - w.gz) * kg;
    const dx = gx - w.x;
    const dz = gz - w.z;
    const gap = Math.hypot(dx, dz);
    const settle = Math.max(SETTLE, length * 0.06);
    const toward = Math.atan2(dx, dz);
    const away = gap > settle;
    const turn = wrapAngle((away ? toward : wrapAngle(want.yaw)) - w.yaw);
    const yaw = wrapAngle(w.yaw + clamp(turn, -WALK_TURN * dt, WALK_TURN * dt));
    // (Forward only as it faces its goal: square on, at its pace; past a right angle off, it turns on the spot first.)
    const facing = away ? clamp((Math.cos(wrapAngle(toward - yaw)) - 0.2) / 0.8, 0, 1) : 1;
    const step = Math.min(gap * (1 - Math.exp(-dt / WALK_LAG)), (away ? most : SHUFFLE) * dt) * facing;
    const x = gap > 1e-9 ? w.x + (dx / gap) * step : w.x;
    const z = gap > 1e-9 ? w.z + (dz / gap) * step : w.z;
    const kv = 1 - Math.exp(-dt / WALK_V_EASE);
    const vx = w.vx + ((x - w.x) / dt - w.vx) * kv;
    const vz = w.vz + ((z - w.z) / dt - w.vz) * kv;
    const speed = Math.hypot(vx, vz);
    const moving = speed > Math.max(0.12, length * 0.08);
    const walker = {x, z, yaw, vx, vz, gx, gz, at: epoch};
    return {walker, pose: Object.assign(want, {x, z, yaw, state: moving ? "walk" : "scan", speed: moving ? speed : 0})};
}

/** LOCATION: the walker's grid (s): it is stepped at these instants of the shared clock, the same on every page. */
export const SEEK_GRID = 0.1;
/** Grid steps a frame may spend catching walkers up (a seeker coming into range: at most ~190 each). */
const SEEK_STEPS_PER_FRAME = 600;

/**
 * LOCATION: the canonical start of a seeker's walker before `t` (s on the shared clock): the beginning of its last look
 * about that has ended (its loop pose stands still for `SEEK_LOOK` seconds, and any walker, wherever it was, has caught
 * it by the end), on the grid. Pure: the same on every page. Between `SEEK_LOOK` and `SEEK_WALK + 2·SEEK_LOOK` s before t.
 */
export function seekAnchor(id: string, t: number): number {
    const period = SEEK_WALK + SEEK_LOOK;
    const shift = unit(`${id}#seek`) * period;
    // (The look about of cycle n runs over shifted time [n·period + SEEK_WALK, (n + 1)·period).)
    const n = Math.floor((t + shift - SEEK_LOOK - SEEK_WALK) / period);
    return Math.ceil((n * period + SEEK_WALK - shift) / SEEK_GRID) * SEEK_GRID;
}

/** LOCATION: a walker kept on the grid: its state at grid instant `n`·SEEK_GRID (`a`) and the next (`b`). */
type GridWalker = {n: number; a: SeekWalker; b: SeekWalker};
/** LOCATION: a page's own walker this near the shared one (m) blends onto it, over this (s). */
const JOIN_NEAR = 0.4;
/** (Over 3 s: the blend's own drift, under 0.15 m/s, never reads as the body moving against its facing.) */
const JOIN_BLEND = 3;
/** LOCATION: a seeker that acted this recently (s) carries on where it was (an entry rebuilt, a frame it was not found). */
export const SEEK_KEEP = 1.5;
/** LOCATION: taken up only when drawn this near its day's place (m, or 1.5 of its lengths). */
const SEEK_TAKE_WITHIN = 1.5;

export class LiveSeeking<E> {
    private ids = new Map<string, {since: number; until: number | null}>();
    /** Those acting now, and since when (s, the shared clock): one that starts eases out from its day's place. */
    private acting = new Map<E, number>();
    /** CROWD: each seeker as drawn (`seekWalk`), and those walking back to their day's place to let go. */
    private walkers = new Map<E, SeekWalker>();
    /** LOCATION: each seeker's walker on the shared grid (pure in t), and the grid steps spent this frame. */
    private grid = new Map<string, GridWalker>();
    /** LOCATION (development): why each seeker last left the act, and when it was taken up. */
    private drops = new Map<string, string>();
    /** LOCATION: this page's own walker while it takes a seeker up or lets it go, and how far it has blended onto the shared one. */
    private joins = new Map<string, {w: SeekWalker; m: number}>();
    /**
     * LOCATION: when each seeker (by id) last acted (s, the shared clock). Its walkers are kept by id, not by its entry: a
     * new read that rebuilds the entry, or a frame it is not found, kept nothing before (it started again from its day's
     * place, metres from its loop: the farm's alpaca, horse, goat and sheep on one page and not the other).
     */
    private lastActed = new Map<string, number>();
    private spent = 0;

    constructor(private readonly host: LiveSeekingHost<E>) {}

    get size(): number {
        return this.ids.size;
    }

    /** The ids the read says are looking for a mate now (`epoch`: the shared clock, s). */
    set(ids: Iterable<string>, epoch: number): void {
        const now = new Set(ids);
        for (const id of Array.from(now)) {
            const known = this.ids.get(id);
            if (!known) this.ids.set(id, {since: epoch, until: null});
            else if (known.until !== null) this.ids.set(id, {since: epoch - EASE * this.reach(known, epoch), until: null});
        }
        for (const [id, s] of Array.from(this.ids)) if (!now.has(id) && s.until === null) this.ids.set(id, {...s, until: epoch});
    }

    private reach(s: {since: number; until: number | null}, epoch: number): number {
        return Math.min(ease((epoch - s.since) / EASE), s.until === null ? 1 : 1 - ease((epoch - s.until) / EASE));
    }

    /** LOCATION (development): a seeker's walker as this page has it: its grid state and its own take-up walker. */
    debug(entry: E, id: string): {grid: {n: number; x: number; z: number} | null; join: {x: number; z: number; m: number} | null; acting: boolean; drop: string | null; state: {since: number; until: number | null} | null} {
        const g = this.grid.get(id);
        const j = this.joins.get(id);
        return {grid: g ? {n: g.n, x: g.a.x, z: g.a.z} : null, join: j ? {x: j.w.x, z: j.w.z, m: j.m} : null, acting: this.acting.has(entry), drop: this.drops.get(id) ?? null, state: this.ids.get(id) ?? null};
    }

    /** Whether it is walking its loop now. */
    has(entry: E): boolean {
        return this.acting.has(entry);
    }

    clear(): void {
        this.acting.forEach((_, e) => this.host.setAct(e, null));
        this.acting.clear();
        this.ids.clear();
        this.walkers.clear();
        this.grid.clear();
        this.joins.clear();
        this.lastActed.clear();
    }

    /**
     * LOCATION: what the walker heads for at a grid instant, pure in it: the loop's pose about its day's place there
     * (its whole reach, bound), or its day's place itself when its day is not about; null off its day or aloft.
     */
    private gridWant(entry: E, id: string, t: number): ActPose | null {
        const h = this.host;
        const at = h.scheduleAt(entry, t);
        if (!at || at.aloft) return null;
        if (!ABOUT.has(at.doing)) return {x: at.x, z: at.z, base: 0, yaw: at.yaw, pitch: 0, roll: 0, scale: 1, dim: 0, hidden: false, state: "scan", speed: 0, roam: true};
        const pose = seekPose(id, at, t, h.length(entry), h.walk(entry), 1, () => 0);
        if (h.bound) h.bound(entry, pose);
        return pose;
    }

    /** LOCATION: one grid step from `w` to grid instant `n` (held where it is off its day). */
    private gridStep(entry: E, id: string, w: SeekWalker | null, n: number): SeekWalker {
        const h = this.host;
        const t = n * SEEK_GRID;
        const want = this.gridWant(entry, id, t);
        this.spent++;
        if (!want) return w ? {...w, vx: 0, vz: 0, at: t} : {x: 0, z: 0, yaw: 0, vx: 0, vz: 0, gx: 0, gz: 0, at: t};
        return seekWalk(w ? {...w, at: t - SEEK_GRID} : null, want, t, h.length(entry), seekWalkMost(h.walk(entry)), false).walker;
    }

    /**
     * LOCATION: the walker drawn at `epoch`, pure in it: its grid states caught up to the instants about `epoch` (from its
     * canonical start, `seekAnchor`, when it has none or they are too old), and the pose between them. Null: not caught up
     * yet this frame (the frame's steps spent), or off its day.
     */
    private gridPose(entry: E, id: string, epoch: number): {x: number; z: number; yaw: number; vx: number; vz: number} | null {
        const n = Math.floor(epoch / SEEK_GRID);
        let g = this.grid.get(id) ?? null;
        if (g && (g.n > n || g.n < Math.round(seekAnchor(id, epoch) / SEEK_GRID))) g = null;
        if (!g) {
            if (this.spent >= SEEK_STEPS_PER_FRAME) return null;
            const n0 = Math.round(seekAnchor(id, epoch) / SEEK_GRID);
            const a = this.gridStep(entry, id, null, n0);
            g = {n: n0, a, b: this.gridStep(entry, id, a, n0 + 1)};
            this.grid.set(id, g);
        }
        while (g.n < n) {
            if (this.spent >= SEEK_STEPS_PER_FRAME) return null;
            g.a = g.b;
            g.n++;
            g.b = this.gridStep(entry, id, g.a, g.n + 1);
        }
        const u = clamp(epoch / SEEK_GRID - g.n, 0, 1);
        const {a, b} = g;
        return {x: a.x + (b.x - a.x) * u, z: a.z + (b.z - a.z) * u, yaw: wrapAngle(a.yaw + wrapAngle(b.yaw - a.yaw) * u), vx: a.vx + (b.vx - a.vx) * u, vz: a.vz + (b.vz - a.vz) * u};
    }

    /**
     * LOCATION: its pose drawn now: the shared walker's (pure in t). The only part that is the page's own is a take-up or
     * a let-go. Taken up, it walks from where this page drew it (`from`) onto the shared walker with its own walker
     * (`joins`); let go (`k` easing out as the read's state goes), its own walker follows the pose eased back to its day's
     * place (`at`). Once eased in and within `JOIN_NEAR` of the shared walker, it blends onto it over `JOIN_BLEND` s and
     * is the shared walker from then on.
     */
    private shared(entry: E, id: string, at: {x: number; z: number; yaw: number}, epoch: number, k: number, from: {x: number; z: number; yaw: number} | null, was: boolean): ActPose | null {
        const h = this.host;
        const w = this.gridPose(entry, id, epoch);
        if (!w) return null;
        let x = w.x;
        let z = w.z;
        let yaw = w.yaw;
        let vx = w.vx;
        let vz = w.vz;
        let join = this.joins.get(id);
        if (!join && from) join = {w: {x: from.x, z: from.z, yaw: wrapAngle(from.yaw), vx: 0, vz: 0, gx: from.x, gz: from.z, at: epoch}, m: 0};
        // (Let go from the shared walker: its own walker starts where that is drawn now.)
        if (!join && k < 1 && was) join = {w: {x: w.x, z: w.z, yaw: w.yaw, vx: w.vx, vz: w.vz, gx: w.x, gz: w.z, at: epoch}, m: 0};
        if (join) {
            const want: ActPose = {x: at.x + (w.x - at.x) * k, z: at.z + (w.z - at.z) * k, base: 0, yaw: wrapAngle(at.yaw + wrapAngle(w.yaw - at.yaw) * k), pitch: 0, roll: 0, scale: 1, dim: 0, hidden: false, state: "scan", speed: 0, roam: true};
            const dt = epoch - join.w.at;
            const walked = dt > 0 ? seekWalk(join.w, want, epoch, h.length(entry), seekWalkMost(h.walk(entry)), false).walker : join.w;
            join = {w: walked, m: join.m};
            // (Eased in and near the shared walker: onto it, over `JOIN_BLEND` s; then it is the shared walker.)
            join.m = k >= 1 && Math.hypot(walked.x - w.x, walked.z - w.z) < JOIN_NEAR ? Math.min(join.m + Math.max(dt, 0) / JOIN_BLEND, 1) : 0;
            const b = ease(join.m);
            x = walked.x + (w.x - walked.x) * b;
            z = walked.z + (w.z - walked.z) * b;
            yaw = wrapAngle(walked.yaw + wrapAngle(w.yaw - walked.yaw) * b);
            vx = walked.vx + (w.vx - walked.vx) * b;
            vz = walked.vz + (w.vz - walked.vz) * b;
            if (join.m >= 1) this.joins.delete(id);
            else this.joins.set(id, join);
        }
        const speed = Math.hypot(vx, vz);
        const moving = speed > Math.max(0.12, h.length(entry) * 0.08);
        return {x, z, base: h.ground(x, z), yaw, pitch: 0, roll: 0, scale: 1, dim: 0, hidden: false, state: moving ? "walk" : "scan", speed: moving ? speed : 0, roam: true};
    }

    /** LOCATION: whether it acted in the last `SEEK_KEEP` s (its entry rebuilt, a frame it was not found, it carries on). */
    wasActing(id: string, epoch: number): boolean {
        const t = this.lastActed.get(id);
        return t !== undefined && epoch - t >= 0 && epoch - t < SEEK_KEEP;
    }

    /** LOCATION: the ids looking for a mate now (not those letting go). */
    known(): string[] {
        const out: string[] = [];
        this.ids.forEach((s, id) => {
            if (s.until === null) out.push(id);
        });
        return out;
    }

    /** Its pose drawn by its walker (or as it is, with the walker off). */
    private walked(entry: E, pose: ActPose, epoch: number): ActPose {
        const h = this.host;
        if (h.walker && !h.walker()) {
            this.walkers.delete(entry);
            return pose;
        }
        const {walker, pose: out} = seekWalk(this.walkers.get(entry) ?? null, pose, epoch, h.length(entry), seekWalkMost(h.walk(entry)));
        this.walkers.set(entry, walker);
        out.base = h.ground(out.x, out.z);
        return out;
    }

    step(epoch: number): void {
        const h = this.host;
        const acting = new Map<E, number>();
        this.spent = 0;
        const pure = !(h.walker && !h.walker()) && !(process.env.NODE_ENV !== "production" && (globalThis as {__arkSeekGridOff?: boolean}).__arkSeekGridOff);
        for (const [id, s] of Array.from(this.ids)) {
            if (s.until !== null && epoch - s.until > EASE) {
                this.ids.delete(id);
                continue;
            }
            const entry = h.find(id);
            if (!entry || h.busy(entry)) {
                if (process.env.NODE_ENV !== "production") this.drops.set(id, `${entry ? "busy" : "find"} ${epoch.toFixed(2)}`);
                continue;
            }
            const at = h.scheduleAt(entry, epoch);
            if (!at || at.aloft) {
                if (process.env.NODE_ENV !== "production") this.drops.set(id, `${at ? "aloft" : "at"} ${epoch.toFixed(2)}`);
                continue;
            }
            if (process.env.NODE_ENV !== "production" && !this.acting.has(entry)) this.drops.set(id, `${this.drops.get(id) ?? ""} | taken ${epoch.toFixed(2)} reach ${this.reach(s, epoch).toFixed(2)}`.slice(-200));
            const since = this.acting.get(entry) ?? epoch;
            if (pure) {
                // LOCATION: the shared walker (pure in t). Taken up from where this page drew it, only when that is where
                // its day has it (a beetle on a wall, a lizard on a rock, a bird on an eave is drawn metres from its day's
                // place: left as it is); eased back to its day's place by the read's state when that goes.
                const was = this.wasActing(id, epoch);
                let from: {x: number; z: number; yaw: number} | null = null;
                if (!was) {
                    if (!ABOUT.has(at.doing)) continue;
                    from = h.drawn ? h.drawn(entry) : {x: at.x, z: at.z, yaw: at.yaw};
                    if (from && Math.hypot(from.x - at.x, from.z - at.z) > Math.max(SEEK_TAKE_WITHIN, h.length(entry) * 1.5)) {
                        if (process.env.NODE_ENV !== "production") this.drops.set(id, `not at its day's place ${epoch.toFixed(2)}`);
                        continue;
                    }
                    this.joins.delete(id);
                }
                const k = this.reach(s, epoch);
                const drawn = this.shared(entry, id, at, epoch, k, from, was);
                if (!drawn) {
                    // (Not caught up this frame: one it was drawing keeps last frame's pose; a new one waits on its day.)
                    if (was) {
                        acting.set(entry, since);
                        this.lastActed.set(id, epoch);
                    }
                    continue;
                }
                // (Its day not about: it walks back to its day's place on the walker, then lets go there.)
                if (!ABOUT.has(at.doing) && Math.hypot(drawn.x - at.x, drawn.z - at.z) < 0.05) {
                    this.lastActed.delete(id);
                    continue;
                }
                h.setAct(entry, drawn);
                acting.set(entry, since);
                this.lastActed.set(id, epoch);
                continue;
            }
            if (!ABOUT.has(at.doing)) {
                // CROWD: its day no longer about (at rest, asleep): it walks back to its day's place, then lets go.
                const was = this.walkers.get(entry);
                if (!was || (h.walker && !h.walker())) continue;
                const back = this.walked(entry, {x: at.x, z: at.z, base: h.ground(at.x, at.z), yaw: at.yaw, pitch: 0, roll: 0, scale: 1, dim: 0, hidden: false, state: "scan", speed: 0, roam: true}, epoch);
                if (Math.hypot(back.x - at.x, back.z - at.z) < 0.05) continue;
                h.setAct(entry, back);
                acting.set(entry, since);
                continue;
            }
            const pose = seekPose(id, at, epoch, h.length(entry), h.walk(entry), Math.min(this.reach(s, epoch), ease((epoch - since) / EASE)), h.ground);
            if (h.bound) {
                const x = pose.x;
                const z = pose.z;
                h.bound(entry, pose);
                if (pose.x !== x || pose.z !== z) pose.base = h.ground(pose.x, pose.z);
            }
            h.setAct(entry, this.walked(entry, pose, epoch));
            acting.set(entry, since);
        }
        this.acting.forEach((_, e) => {
            if (!acting.has(e) && !h.busy(e)) h.setAct(e, null);
        });
        this.walkers.forEach((_, e) => {
            if (!acting.has(e)) this.walkers.delete(e);
        });
        // (A walker on the grid is kept while it acts, and a while after (a seeker out of range a moment comes back on the
        // same states); one too old is started again from its canonical start, which gives the same states.)
        this.joins.forEach((_, id) => {
            if (!this.wasActing(id, epoch)) this.joins.delete(id);
        });
        this.grid.forEach((g, id) => {
            if (!this.wasActing(id, epoch) && epoch - g.n * SEEK_GRID > 30) this.grid.delete(id);
        });
        this.lastActed.forEach((t, id) => {
            if (epoch - t > 60 || epoch < t) this.lastActed.delete(id);
        });
        this.acting = acting;
    }
}

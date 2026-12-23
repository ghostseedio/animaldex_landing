/**
 * LOCATION (owner, 2026-12-01: "no glitching, jumping, disappearing, teleporting ever"): the continuity guard, the
 * safety net under every drawn animal. Whatever its pose function says this frame, the drawn animal never moves more
 * than its kind can (its top speed × dt × slack, the teleport watch's own rule): a pose that leaps is held where it was
 * drawn and the gap closes —
 *
 * - small (under `EASE_WITHIN`, or its own length): eased out, critically damped (settled in ≤ 0.5 s, no overshoot,
 *   starting from rest so nothing lurches);
 * - large: it walks there (or flies, or swims: its gait follows the distance it covers), at a walk or, for a long way,
 *   a pace that gets it there in about `CATCH_SECONDS`, never above its top speed. Never a snap, never a hide.
 *
 * The guard keeps an offset from the pose function's answer (drawn = pose + offset), so an animal walking its path
 * keeps walking it while the gap closes; the pose function stays the shared truth (every viewer converges on it).
 * Nobody saw it (not drawn last frame, or a gap in the frames over `RESET_AFTER_S`): no guard, it is where it is.
 *
 * Pure: the state is the caller's (one per animal); every intervention is reported, so jumps are numbers.
 */

/** A frame's move is a leap past this × its top speed (the teleport watch's slack). */
export const CONTINUITY_SLACK = 1.5;
/** …or past this speed (m/s), whatever its kind: slow kinds are pushed and eased by more than they walk. */
export const CONTINUITY_FLOOR = 3;
/** …plus this (m): rounding and a frame's wobble. */
export const CONTINUITY_GRACE = 0.03;
/** A gap under this (m; a small kind: two of its lengths, 5 cm at least) is eased out; over it, walked. */
export const EASE_WITHIN = 0.6;
/** The ease's angular frequency (1/s): critically damped, within 2% in 0.5 s. */
export const EASE_OMEGA = 12;
/** A long gap is walked in about this long (s), at no less than a walk and no more than its top speed. */
export const CATCH_SECONDS = 3;
/** Frames further apart than this (s): not one motion (a hidden tab, an animal out of the drawn set). */
export const RESET_AFTER_S = 0.25;

export type ContinuityState = {
    /** Last frame's drawn position, the pose function's then, and when (s). */
    x: number;
    y: number;
    z: number;
    rx: number;
    ry: number;
    rz: number;
    t: number;
    /** The offset (drawn − pose) and its rate, while easing. */
    ox: number;
    oy: number;
    oz: number;
    vx: number;
    vy: number;
    vz: number;
    /** Walking a large gap (true) or easing a small one. */
    walking: boolean;
    /** Was it drawn on screen last frame (the caller's: nobody saw a move of one that was not). */
    seen: boolean;
};

export type ContinuityLimits = {
    /** Its kind's top speed (m/s, any medium). */
    top: number;
    /** Its walk (m/s). */
    walk: number;
    /** Its body length (m). */
    length: number;
};

export type ContinuityStep = {
    x: number;
    y: number;
    z: number;
    /** What the guard did this frame: nothing, caught a leap (and how big), or is still closing one. */
    caught: number;
    closing: "ease" | "walk" | null;
    /** The heading of its drawn travel while walking a gap (rad), else null. */
    yaw: number | null;
};

/** The largest gap eased rather than walked, for a body this long (m). */
export function continuityEaseWithin(length: number): number {
    return Math.max(Math.min(EASE_WITHIN, length * 2), 0.05);
}

/** The largest move a frame of `dt` may make. */
export function continuityLimit(top: number, dt: number): number {
    return Math.max(top * CONTINUITY_SLACK, CONTINUITY_FLOOR) * dt + CONTINUITY_GRACE;
}

/** (One answer object, reused: the guard runs for every posed animal every frame, so it allocates nothing.) */
const OUT: {state: ContinuityState; step: ContinuityStep} = {state: null as unknown as ContinuityState, step: {x: 0, y: 0, z: 0, caught: 0, closing: null, yaw: null}};

const answer = (state: ContinuityState, x: number, y: number, z: number, caught: number, closing: ContinuityStep["closing"], yaw: number | null) => {
    OUT.state = state;
    const step = OUT.step;
    step.x = x;
    step.y = y;
    step.z = z;
    step.caught = caught;
    step.closing = closing;
    step.yaw = yaw;
    return OUT;
};

/**
 * The height the guard follows for a pose `y` (ANIMATIONS, the owner's swamp eel, 2026-12-05). In the water (`wet`) its
 * height is never judged (a dive, a breath and the waves are the water layer's): the last frame's drawn height is moved
 * to where it is now, so no leap is read up or down. It was judged there as 0, the sea's level: on a lake above the sea
 * (the wild island's wetland), the first frame out on its bank read as a leap the whole bank's height, the eel was held
 * that far under the ground and walked back up over `CATCH_SECONDS`, all over the place.
 */
export function continuityHeight(state: ContinuityState | null, y: number, wet: boolean): number {
    if (wet && state) state.y = y + state.oy;
    return y;
}

/**
 * One frame: the pose function's answer (rx, ry, rz) at t (s), the state from last frame (or null, the first). Returns
 * where to draw it and what was done (one reused object: read it before the next call); updates (or makes) the state.
 */
export function continuityStep(state: ContinuityState | null, rx: number, ry: number, rz: number, t: number, limits: ContinuityLimits): {state: ContinuityState; step: ContinuityStep} {
    if (!state) return answer({x: rx, y: ry, z: rz, rx, ry, rz, t, ox: 0, oy: 0, oz: 0, vx: 0, vy: 0, vz: 0, walking: false, seen: false}, rx, ry, rz, 0, null, null);
    const dt = t - state.t;
    if (dt === 0) return answer(state, state.x, state.y, state.z, 0, state.walking ? "walk" : state.ox !== 0 || state.oy !== 0 || state.oz !== 0 ? "ease" : null, null);
    if (!state.seen || !(dt > 0) || dt > RESET_AFTER_S) {
        // (Nobody saw it, or no motion to judge: where the pose says.)
        state.x = state.rx = rx;
        state.y = state.ry = ry;
        state.z = state.rz = rz;
        state.t = t;
        state.ox = state.oy = state.oz = state.vx = state.vy = state.vz = 0;
        state.walking = false;
        return answer(state, rx, ry, rz, 0, null, null);
    }
    const limit = continuityLimit(limits.top, dt);
    let ox = state.ox, oy = state.oy, oz = state.oz, vx = state.vx, vy = state.vy, vz = state.vz;
    let caught = 0;
    // The pose's own move this frame, with last frame's offset carried: a leap if that is more than it can move.
    const mx = rx + ox - state.x, my = ry + oy - state.y, mz = rz + oz - state.z;
    const moved2 = mx * mx + my * my + mz * mz;
    if (moved2 > limit * limit) {
        // Held where it was drawn: the whole leap goes into the offset, and the gap's closing (below) moves it from there.
        ox -= mx;
        oy -= my;
        oz -= mz;
        caught = Math.sqrt(moved2);
    }
    const prevX = state.x, prevZ = state.z;
    const gap = Math.sqrt(ox * ox + oy * oy + oz * oz);
    let walking = state.walking ? gap > 0.02 : gap > continuityEaseWithin(limits.length);
    const wasWalking = state.walking;
    if (gap < 1e-4) {
        ox = oy = oz = vx = vy = vz = 0;
        walking = false;
    } else if (walking) {
        // A long gap: walked, at a pace that gets there in about CATCH_SECONDS (a walk at least, its top speed at most).
        const pace = Math.min(Math.max(limits.walk, gap / CATCH_SECONDS, 0.3), Math.max(limits.top, limits.walk));
        const go = Math.min(gap, pace * dt);
        const k = (gap - go) / gap;
        ox *= k;
        oy *= k;
        oz *= k;
        vx = vy = vz = 0;
        if (gap - go <= 0.02) walking = false;
    } else {
        // A small gap: a critically damped spring to zero (the exact step: stable at any dt), from rest.
        const w = EASE_OMEGA;
        const e = Math.exp(-w * dt);
        let c = vx + w * ox;
        ox = (ox + c * dt) * e;
        vx = (vx - w * c * dt) * e;
        c = vy + w * oy;
        oy = (oy + c * dt) * e;
        vy = (vy - w * c * dt) * e;
        c = vz + w * oz;
        oz = (oz + c * dt) * e;
        vz = (vz - w * c * dt) * e;
    }
    const x = rx + ox, y = ry + oy, z = rz + oz;
    // (Walking a gap: it faces where it is drawn going, the gap's closing and its own path together.)
    let yaw: number | null = null;
    if (gap >= 1e-4 && (walking || wasWalking)) {
        const tx = x - prevX, tz = z - prevZ;
        if (tx * tx + tz * tz > 1e-8) yaw = Math.atan2(tx, tz);
    }
    state.x = x;
    state.y = y;
    state.z = z;
    state.rx = rx;
    state.ry = ry;
    state.rz = rz;
    state.t = t;
    state.ox = ox;
    state.oy = oy;
    state.oz = oz;
    state.vx = vx;
    state.vy = vy;
    state.vz = vz;
    state.walking = walking;
    return answer(state, x, y, z, caught, gap < 1e-4 ? null : walking || yaw !== null ? "walk" : "ease", yaw);
}

/**
 * Another takes its body over (a player's press, an order): it starts from exactly where it is drawn, so the gap still being
 * closed is over. (Left open, the guard walked an ordered animal's old gap through its order, facing that way: a meerkat
 * told to spin flipped half way round and back first.) Its next pose is judged from where it was drawn, as ever.
 */
export function continuityTakenOver(state: ContinuityState | null | undefined): void {
    if (!state) return;
    state.ox = state.oy = state.oz = state.vx = state.vy = state.vz = 0;
    state.walking = false;
}

/** The least the guard's heading turns by (rad/s), and the most: about what legs step round (`order-plans.ts` spinRate). */
const FACE_LEAST = 1;
const FACE_MOST = 3.5;

/**
 * The turn from its pose's heading to the way it walks a gap (`want`, rad; null: none), a frame on from `from`: at a rate
 * its legs step round (by its length, m), never a snap (it faced its gap and back within a frame).
 */
export function faceGap(from: number, want: number | null, length: number, dt: number): number {
    const go = Math.atan2(Math.sin((want ?? 0) - from), Math.cos((want ?? 0) - from));
    const most = Math.min(Math.max(3.4 / Math.sqrt(Math.max(length, 0.01)), FACE_LEAST), FACE_MOST) * Math.min(Math.max(dt, 0), 0.1);
    const next = Math.abs(go) <= most ? (want ?? 0) : from + Math.sign(go) * most;
    return Math.atan2(Math.sin(next), Math.cos(next));
}

/** The guard's counts (dev: `__arkDebug.continuity()`): every leap caught, by size and by what the frame was doing. */
export class ContinuityCounter {
    caught = 0;
    eased = 0;
    walked = 0;
    metres = 0;
    biggest = 0;
    frames = 0;
    /** Animal-frames still closing a gap (eased or walked). */
    closingFrames = 0;
    readonly byCause: Record<string, number> = {};
    readonly bySlug: Record<string, number> = {};
    /** The last leaps: [t (s), id, slug, metres, cause]. */
    readonly recent: Array<[number, string, string, number, string]> = [];

    note(t: number, id: string, slug: string, step: ContinuityStep, cause: string, length: number): void {
        if (step.closing) this.closingFrames++;
        if (!step.caught) return;
        this.caught++;
        if (step.caught > continuityEaseWithin(length)) this.walked++;
        else this.eased++;
        this.metres += step.caught;
        this.biggest = Math.max(this.biggest, step.caught);
        this.byCause[cause] = (this.byCause[cause] ?? 0) + 1;
        this.bySlug[slug] = (this.bySlug[slug] ?? 0) + 1;
        this.recent.push([Math.round(t * 1000) / 1000, id, slug, Math.round(step.caught * 1000) / 1000, cause]);
        if (this.recent.length > 4000) this.recent.splice(0, 1000);
    }

    report() {
        return {caught: this.caught, eased: this.eased, walked: this.walked, metres: Math.round(this.metres * 100) / 100, biggest: Math.round(this.biggest * 100) / 100, frames: this.frames, closingFrames: this.closingFrames, byCause: {...this.byCause}, bySlug: {...this.bySlug}, recent: this.recent.slice()};
    }

    reset(): void {
        this.caught = this.eased = this.walked = this.metres = this.biggest = this.frames = this.closingFrames = 0;
        for (const k of Object.keys(this.byCause)) delete this.byCause[k];
        for (const k of Object.keys(this.bySlug)) delete this.bySlug[k];
        this.recent.length = 0;
    }
}

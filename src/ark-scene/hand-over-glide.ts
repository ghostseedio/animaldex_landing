/**
 * The hand-over glide (lane CONTACT, 2026-12-01; the owner: "there are still some animals not properly moving in the
 * backgrounds or teleporting position"; the teleport watch, `teleport-watch.ts`, counted 2-3 jumps a minute on screen:
 * a re-layout's 4.75 m, a first step after waiting 4.5 m, a level swap's 0.6 m, an act beginning, 'unknown' 1.5 m).
 *
 * Whatever hands an animal from one pose to the next, the frame it is drawn somewhere it could not have got to since the
 * last frame (faster than its kind can go, the watch's own measure), it is drawn where it was and eased to where it now
 * is: the gap is carried as an offset that closes within its kind's top pace (the watch's limit, less its own move: the
 * glide itself is no jump), and never takes longer than `GLIDE_MOST_S` (a wider gap closes faster). A gap wider than `GLIDE_SNAP` (a flight
 * across the island, an island crossing) is a jump on purpose: taken at once. Nothing changes for an animal that moves
 * within its pace: the offset is zero and stays zero.
 *
 * Pure, a few numbers per animal: the scene keeps one `Glide` per drawn animal (`index.ts`).
 */

/** The glide's state: where the hand-overs had it last frame (before the glide), its offset now, the clock then (s). */
export type Glide = {x: number; y: number; z: number; ox: number; oy: number; oz: number; at: number};

/** The longest a glide takes (s): a gap wider than its pace closes in this time closes faster than its pace. */
export const GLIDE_MOST_S = 1.2;
/** A gap wider than this (m) is taken at once (a jump on purpose). */
export const GLIDE_SNAP = 30;
/** A frame further than this from the last (s) starts afresh: nothing seen in between to glide from. */
export const GLIDE_GAP_S = 0.25;

/** The watch's limit (`teleport-watch.ts`): the fastest a body is allowed to move over `dt` s, its kind's top pace `fastest` (m/s). */
export function paceLimit(fastest: number, dt: number): number {
    return Math.max(fastest * 1.5, 3) * dt + 0.03;
}

/**
 * One frame: `raw` is where the hand-overs have it now; the answer is where to draw it (raw plus the offset) and the
 * state to keep. `reset`: start afresh now (selected, steered, off the screen last frame, a new roster).
 */
export function glideStep(g: Glide | null, raw: {x: number; y: number; z: number}, now: number, fastest: number, reset = false): {glide: Glide; x: number; y: number; z: number; jumped: number} {
    if (!g || reset || now - g.at > GLIDE_GAP_S || now <= g.at) {
        const glide = g ?? {x: 0, y: 0, z: 0, ox: 0, oy: 0, oz: 0, at: 0};
        glide.x = raw.x;
        glide.y = raw.y;
        glide.z = raw.z;
        glide.ox = glide.oy = glide.oz = 0;
        glide.at = now;
        return {glide, x: raw.x, y: raw.y, z: raw.z, jumped: 0};
    }
    const dt = now - g.at;
    const dx = raw.x - g.x;
    const dy = raw.y - g.y;
    const dz = raw.z - g.z;
    const moved = Math.hypot(dx, dy, dz);
    const limit = paceLimit(fastest, dt);
    let jumped = 0;
    let own = moved;
    if (moved >= GLIDE_SNAP) {
        // (A jump on purpose: taken at once, any glide dropped.)
        g.ox = g.oy = g.oz = 0;
    } else if (moved > limit) {
        // Drawn where it was drawn last frame: the jump goes into the offset.
        g.ox -= dx;
        g.oy -= dy;
        g.oz -= dz;
        jumped = moved;
        own = 0;
    }
    const gap = Math.hypot(g.ox, g.oy, g.oz);
    if (gap > 0) {
        // Closed at what its pace leaves of this frame's allowance beside its own move (so the glide is no jump to the
        // watch), and never slower than GLIDE_MOST_S for the whole gap.
        const close = Math.min(Math.max(limit * 0.9 - own, (gap * dt) / GLIDE_MOST_S, 0), gap);
        const k = 1 - close / gap;
        g.ox *= k;
        g.oy *= k;
        g.oz *= k;
        if (Math.hypot(g.ox, g.oy, g.oz) < 1e-4) g.ox = g.oy = g.oz = 0;
    }
    g.x = raw.x;
    g.y = raw.y;
    g.z = raw.z;
    g.at = now;
    return {glide: g, x: raw.x + g.ox, y: raw.y + g.oy, z: raw.z + g.oz, jumped};
}

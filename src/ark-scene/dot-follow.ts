/**
 * LOCATION (the owner, 2026-12-01 after the 21:28 deploy: "the birds when not in control seem to glide very slowly now
 * almost hovering in mid air covering hardly any distance"): a shown dot between its trip's follows.
 *
 * A dot on screen follows its trip one frame in `DOT_FOLLOW_EVERY` (LOCATION M3 perf, ~10 Hz, staggered). Held still in
 * between, a bird's dot in flight moved in steps of six frames' flight (0.6 m for a robin at 6 m/s), and the continuity
 * guard, which judges a frame's move against one frame of its top speed, took every step for a leap: held it and walked
 * the gap, again every sixth frame, so it fell 10-30 m behind its flight and crossed the sky at half its speed or less.
 *
 * Between follows it goes on at the velocity of its last two follows (straight: the follows are a tenth of a second
 * apart), so it moves every frame at its flight's speed and the guard sees a flight. Not past `DOT_GLIDE_MOST_S` after
 * its last follow (a stalled frame loop holds it there), and from rest after a gap or a leap (a new trip, a level swap):
 * the guard deals with those.
 *
 * Pure: the track is the caller's (one per dot).
 */

/** The longest it is carried on past its last follow (s). */
export const DOT_GLIDE_MOST_S = 0.25;
/** Follows further apart than this (s) give no velocity (the dot was off screen, or modelled, between them). */
export const DOT_GLIDE_GAP_S = 0.5;

export type DotTrack = {x: number; y: number; z: number; at: number; vx: number; vy: number; vz: number};

/**
 * At a follow: where its trip has it (x, y, z) at `at` (s), and its velocity since the last follow. `most` (m/s): a step
 * faster than this is a leap, not a flight (no velocity from it). Updates `track` in place (or makes one).
 */
export function dotFollowed(track: DotTrack | null | undefined, x: number, y: number, z: number, at: number, most: number): DotTrack {
    const t = track ?? {x, y, z, at, vx: 0, vy: 0, vz: 0};
    const dt = at - t.at;
    if (track && dt > 1e-4 && dt <= DOT_GLIDE_GAP_S) {
        const vx = (x - t.x) / dt, vy = (y - t.y) / dt, vz = (z - t.z) / dt;
        const ok = vx * vx + vy * vy + vz * vz <= most * most;
        t.vx = ok ? vx : 0;
        t.vy = ok ? vy : 0;
        t.vz = ok ? vz : 0;
    } else if (!track || dt > DOT_GLIDE_GAP_S || dt < 0) {
        t.vx = t.vy = t.vz = 0;
    }
    t.x = x;
    t.y = y;
    t.z = z;
    t.at = at;
    return t;
}

/** Between follows: where it is drawn at `at` (s). Writes into `out`. */
export function dotBetween(track: DotTrack, at: number, out: {x: number; y: number; z: number}): {x: number; y: number; z: number} {
    const s = Math.min(Math.max(at - track.at, 0), DOT_GLIDE_MOST_S);
    out.x = track.x + track.vx * s;
    out.y = track.y + track.vy * s;
    out.z = track.z + track.vz * s;
    return out;
}

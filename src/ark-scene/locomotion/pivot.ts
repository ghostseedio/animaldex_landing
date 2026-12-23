/**
 * What a body turns about (the owner, 2026-12-23: "rotate on the spot"). A drawn body turns about its model's origin, up to
 * a sixth of its length from the middle of its feet (a hen's is behind them, a zebra's ahead), so a turn on the spot swung
 * the whole body round a small circle. `holdPivot` keeps the middle of its feet where it was while it turns, and lets the
 * difference go as it walks on.
 */

import type {LocoInput} from "@/ark-scene/locomotion/types";

const clamp = (x: number, a: number, b: number) => Math.min(Math.max(x, a), b);
const wrap = (x: number) => Math.atan2(Math.sin(x), Math.cos(x));

/** How far a body is drawn from its place (world, m) so that the middle of its feet stays put as it turns. */
export type PivotHold = {started: boolean; x: number; z: number; yaw: number; ox: number; oz: number; still: number};
export const newPivotHold = (): PivotHold => ({started: false, x: 0, z: 0, yaw: 0, ox: 0, oz: 0, still: 0});

/** Under this turn rate (rad/s) it is not turning; done turning this long (s), what is left of the offset is walked off. */
const TURN_LEAST = 0.1;
const HOLD_STILL_S = 0.6;
/** The offset let go standing: this share of the hip height a second (a shuffle, under the pace that counts as walking). */
const LET_GO = 0.06;

/**
 * The offset after this frame. `pivot` is the middle of its feet from the origin (mesh units), `hip` its hip height (m).
 * A whole turn brings it back to nothing; walking lets it go within about half a body length. Changes `h`.
 */
export function holdPivot(h: PivotHold, input: Pick<LocoInput, "instance" | "yaw" | "dt" | "scale">, pivot: {x: number; z: number}, length: number, hip: number): PivotHold {
    const e = input.instance.elements;
    const x = e[12], z = e[14];
    const dt = clamp(input.dt, 0, 0.1);
    const moved = Math.hypot(x - h.x, z - h.z);
    if (!h.started || moved > Math.max(length * 2, 1)) {
        Object.assign(h, {started: true, x, z, yaw: input.yaw, ox: 0, oz: 0, still: 0});
        return h;
    }
    const dyaw = wrap(input.yaw - h.yaw);
    if (Math.abs(dyaw) > 1e-6 && dt > 0) {
        // (Round the middle of its feet in full on the spot; walking, a turn is its path's, about where it is.)
        const round = Math.abs(dyaw) * 0.35 * length;
        const share = clamp(1.5 - moved / Math.max(round, 1e-9), 0, 1);
        const px = pivot.x * input.scale, pz = pivot.z * input.scale;
        const at = (yaw: number) => ({x: px * Math.cos(yaw) + pz * Math.sin(yaw), z: pz * Math.cos(yaw) - px * Math.sin(yaw)});
        const was = at(h.yaw), now = at(input.yaw);
        h.ox += (was.x - now.x) * share;
        h.oz += (was.z - now.z) * share;
    }
    const turning = dt > 0 && Math.abs(dyaw) / dt > TURN_LEAST;
    h.still = turning ? 0 : h.still + dt;
    const off = Math.hypot(h.ox, h.oz);
    if (off > 0) {
        let left = off * Math.exp((-4 * moved) / Math.max(length, 1e-6));
        if (h.still > HOLD_STILL_S) left = Math.max(left - LET_GO * hip * dt, 0);
        // (Never further than the pivot's own swing: opposite where it began.)
        left = Math.min(left, 2 * Math.hypot(pivot.x, pivot.z) * input.scale);
        h.ox *= left / off;
        h.oz *= left / off;
    }
    h.x = x;
    h.z = z;
    h.yaw = input.yaw;
    return h;
}

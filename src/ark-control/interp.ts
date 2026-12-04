/**
 * Remote controlled animals, drawn a little in the past (design §2.4), and never seen to jump (the owner, 2026-12-01: "no
 * glitching, jumping, disappearing, teleporting ever").
 *
 * Each viewer keeps the last few server samples of every remote animal and draws it at `serverNow − delay` (150 ms at
 * 10 Hz: one and a half poses, so one lost pose still interpolates; 250 ms at 5 Hz), with Hermite interpolation between
 * the two samples around that time using each sample's speed and heading as the tangents. Past the newest sample it
 * extrapolates along its heading for at most `EXTRAPOLATE_MS`, then holds.
 *
 * `at(t)` is that buffer's answer and is pure. `draw(t)` is what a viewer shows: the same answer, made continuous. When
 * the answer jumps between two frames by more than the animal could move in that time (poses again after a gap it
 * extrapolated over, a server correction, a clock slew), the drawn animal stays where it was drawn and the gap is
 * carried as an offset that decays (`SMOOTH_TAU_MS`): it eases onto the stream, it never snaps.
 *
 * Times are server milliseconds.
 */

import {angleDelta, type Clip, type Mode} from "@/ark-control/protocol";

export const INTERP_DELAY_MS = {high: 150, medium: 150, low: 250, lite: 600} as const;
export const EXTRAPOLATE_MS = 250;
/**
 * The delay a viewer draws behind the server: its tier's, and never under one and a half of the intervals it is
 * actually sent at (the welcome's `rate`), so one lost pose still interpolates whatever rate a room is capped to.
 */
export function interpDelayMs(tier: keyof typeof INTERP_DELAY_MS, rateHz: number | null): number {
    const base = INTERP_DELAY_MS[tier] ?? INTERP_DELAY_MS.high;
    return rateHz && rateHz > 0 ? Math.max(base, Math.round(1500 / rateHz)) : base;
}

/** A jump's offset decays with this time constant (ms): about 95% gone in three. */
export const SMOOTH_TAU_MS = 120;
/** A jump is a move faster than max(speed) × this, plus `JUMP_SLACK_MS` (m/s) and a few cm. */
const JUMP_SPEED_FACTOR = 1.5;
const JUMP_SLACK_MS = 1;
const KEEP = 12;

/** How fast (m/s) an eased gap may close: a hurry (3× its own speed, at least 4 m/s), or the gap in half a second. */
export function easeSpeed(speed: number, gap: number): number {
    return Math.max(4, speed * 3, gap / 0.5);
}

export type Sample = {t: number; x: number; y: number; z: number; yaw: number; roll: number; speed: number; mode: Mode; clip: Clip; phase: number; flags: number; /** Where the snapshot carries it (`SNAPSHOT_FLAG.PITCH`). */ pitch?: number};
export type Drawn = Omit<Sample, "t"> & {extrapolated: boolean; stale: boolean};

export class RemoteTrack {
    private samples: Sample[] = [];

    push(sample: Sample): void {
        const last = this.samples[this.samples.length - 1];
        if (last && sample.t <= last.t) {
            if (sample.t === last.t) this.samples[this.samples.length - 1] = sample;
            return;
        }
        this.samples.push(sample);
        if (this.samples.length > KEEP) this.samples.shift();
    }

    latest(): Sample | null {
        return this.samples[this.samples.length - 1] ?? null;
    }

    size(): number {
        return this.samples.length;
    }

    /** Where to draw it at server time `t` (already minus the delay), or null with no samples. */
    at(t: number): Drawn | null {
        const s = this.samples;
        if (!s.length) return null;
        if (t <= s[0].t) return {...s[0], extrapolated: false, stale: false};
        for (let i = 1; i < s.length; i++) {
            if (t <= s[i].t) return hermite(s[i - 1], s[i], t);
        }
        const last = s[s.length - 1];
        const ahead = Math.min(t - last.t, EXTRAPOLATE_MS) / 1000;
        // Along its heading at its speed, flat (a flyer's climb is not predicted).
        return {
            ...last,
            x: last.x + Math.sin(last.yaw) * last.speed * ahead,
            z: last.z + Math.cos(last.yaw) * last.speed * ahead,
            extrapolated: true,
            stale: t - last.t > EXTRAPOLATE_MS
        };
    }
}

type Offset = {x: number; y: number; z: number; yaw: number};

/** `RemoteTrack.at` made continuous for drawing (one per remote animal and viewer). */
export class SmoothTrack {
    readonly track = new RemoteTrack();
    private last: {t: number; raw: Drawn; drawn: Drawn} | null = null;
    private off: Offset = {x: 0, y: 0, z: 0, yaw: 0};
    /** How many jumps it has eased (tests, the debug readout), and the last one. */
    eased = 0;
    lastJump: {gap: number; dtMs: number; rawMoved: number; was: string; samples: number} | null = null;

    push(sample: Sample): void {
        this.track.push(sample);
    }

    /** Where to draw it at server time `t` (already minus the delay): the buffer's answer, any jump eased. */
    draw(t: number): Drawn | null {
        const raw = this.track.at(t);
        if (!raw) return null;
        const last = this.last;
        if (!last) {
            this.last = {t, raw, drawn: raw};
            return raw;
        }
        const dt = Math.max(0, t - last.t);
        const k = Math.exp(-dt / SMOOTH_TAU_MS);
        const o = this.off;
        // The offset decays, but never faster than the animal could plausibly hurry (`easeSpeed`): a gap closes as a
        // catch-up, never as a dash across the screen.
        const mag = Math.hypot(o.x, o.y, o.z);
        if (mag > 0) {
            const shrink = Math.min(mag * (1 - k), (easeSpeed(raw.speed, mag) * dt) / 1000);
            const keep = (mag - shrink) / mag;
            o.x *= keep;
            o.y *= keep;
            o.z *= keep;
        }
        o.yaw *= k;
        const moved = Math.hypot(raw.x - last.raw.x, raw.z - last.raw.z);
        const could = ((Math.max(raw.speed, last.raw.speed) * JUMP_SPEED_FACTOR + JUMP_SLACK_MS) * dt) / 1000 + 0.05;
        if (moved > could || Math.abs(raw.y - last.raw.y) > could + 0.5) {
            // A jump: drawn stays where it was drawn, and the gap eases out from here.
            o.x = last.drawn.x - raw.x;
            o.y = last.drawn.y - raw.y;
            o.z = last.drawn.z - raw.z;
            this.eased++;
            this.lastJump = {gap: Math.hypot(o.x, o.z), dtMs: dt, rawMoved: moved, was: last.raw.extrapolated ? (last.raw.stale ? "held" : "extrapolated") : "interpolated", samples: this.track.size()};
        }
        // (A heading swings at most as fast as an animal turns; a bigger swing is eased the same way.)
        if (Math.abs(angleDelta(last.raw.yaw, raw.yaw)) > Math.max(0.05, (dt / 1000) * 6)) o.yaw = angleDelta(raw.yaw, last.drawn.yaw);
        if (Math.abs(o.x) + Math.abs(o.y) + Math.abs(o.z) < 1e-4) o.x = o.y = o.z = 0;
        if (Math.abs(o.yaw) < 1e-4) o.yaw = 0;
        const drawn: Drawn = {...raw, x: raw.x + o.x, y: raw.y + o.y, z: raw.z + o.z, yaw: raw.yaw + o.yaw};
        this.last = {t, raw, drawn};
        return drawn;
    }
}

function hermite(a: Sample, b: Sample, t: number): Drawn {
    const span = (b.t - a.t) / 1000;
    const u = span > 0 ? (t - a.t) / (b.t - a.t) : 1;
    const u2 = u * u;
    const u3 = u2 * u;
    const h00 = 2 * u3 - 3 * u2 + 1;
    const h10 = u3 - 2 * u2 + u;
    const h01 = -2 * u3 + 3 * u2;
    const h11 = u3 - u2;
    // Tangents: each sample's velocity (speed along its heading), scaled to the span; clamped to the chord so a
    // sudden stop never overshoots.
    const chord = Math.hypot(b.x - a.x, b.z - a.z);
    const tan = (s: Sample) => Math.min(s.speed * span, chord * 1.5 + 0.05);
    const ta = tan(a);
    const tb = tan(b);
    const x = h00 * a.x + h10 * Math.sin(a.yaw) * ta + h01 * b.x + h11 * Math.sin(b.yaw) * tb;
    const z = h00 * a.z + h10 * Math.cos(a.yaw) * ta + h01 * b.z + h11 * Math.cos(b.yaw) * tb;
    const near = u < 0.5 ? a : b;
    return {
        x,
        z,
        y: a.y + (b.y - a.y) * u,
        yaw: a.yaw + angleDelta(a.yaw, b.yaw) * u,
        roll: a.roll + (b.roll - a.roll) * u,
        ...(a.pitch !== undefined || b.pitch !== undefined ? {pitch: (a.pitch ?? 0) + ((b.pitch ?? 0) - (a.pitch ?? 0)) * u} : {}),
        speed: a.speed + (b.speed - a.speed) * u,
        mode: near.mode,
        clip: near.clip,
        phase: near.phase,
        flags: near.flags,
        extrapolated: false,
        stale: false
    };
}

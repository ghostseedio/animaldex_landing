/**
 * An ordered animal at rest gets up first, then turns (the owner, 2026-12-23: "use their legs, not glide-turn"). The room
 * begins an order at once and knows nothing of its rest: a sleeping cat's body went most of the way round while its rig's
 * get-up still played, on no legs at all. Here the drawing falls behind the room while it gets up (its place and heading
 * held), then plays all it did, a little quicker than the room until it has caught up. Scene only: what it does, how many
 * turns and where it ends are the room's.
 */

type Place = {x: number; z: number; yaw: number};

/** Behind the room by this at most (s). */
export const RISE_LAG_MOST_S = 2.5;
/** Caught up by this share of the time going by: gently through a turn on the spot (its legs keep up), quicker in the rest. */
export const CATCH_UP_SPIN = 0.15;
export const CATCH_UP = 0.5;
/** Turning on the spot in what is drawn: over this rate (rad/s), at under this speed (m/s). */
const TURNING = 0.5;
const ON_THE_SPOT = 0.3;
/** Playing out what it is behind by, it never turns quicker than this (rad/s): the feed's first samples come in a rush. */
const PLAY_TURN = 4.2;

export class RiseLag {
    private trail: (Place & {t: number})[] = [];
    private last: number | null = null;
    private lag = 0;
    /** The heading drawn last while behind (unwound); null: not behind. */
    private faced: number | null = null;

    /** Seconds behind the room now. */
    behind(): number {
        return this.lag;
    }

    /** The room's place now, at `nowS`; `rising`: its get-up is playing. The place to draw. */
    step<P extends Place>(at: P, nowS: number, rising: boolean): P {
        const dt = this.last === null ? 0 : Math.min(Math.max(nowS - this.last, 0), 0.25);
        this.last = nowS;
        const before = this.trail[this.trail.length - 1];
        // (Its heading unwound, so a whole turn is played as one.)
        const yaw = before ? before.yaw + Math.atan2(Math.sin(at.yaw - before.yaw), Math.cos(at.yaw - before.yaw)) : at.yaw;
        if (before && before.t >= nowS) Object.assign(before, {x: at.x, z: at.z, yaw});
        else this.trail.push({t: nowS, x: at.x, z: at.z, yaw});
        // (By what it is drawn doing, not the room's beat: the room is done with a spin while the drawing is still in it.)
        const [p, q] = this.trail;
        const over = q ? Math.max(q.t - p.t, 1e-6) : 1;
        const spinning = Boolean(q) && Math.abs(q.yaw - p.yaw) / over > TURNING && Math.hypot(q.x - p.x, q.z - p.z) / over < ON_THE_SPOT;
        this.lag = rising ? Math.min(this.lag + dt, RISE_LAG_MOST_S) : Math.max(this.lag - dt * (spinning ? CATCH_UP_SPIN : CATCH_UP), 0);
        const t = nowS - this.lag;
        while (this.trail.length > 2 && this.trail[1].t <= t) this.trail.shift();
        if (this.lag <= 0 && this.faced === null) return at;
        const [a, b] = this.trail;
        const k = !b || t <= a.t ? 0 : Math.min((t - a.t) / Math.max(b.t - a.t, 1e-6), 1);
        const to = b ? a.yaw + (b.yaw - a.yaw) * k : a.yaw;
        const most = PLAY_TURN * dt;
        const go = this.faced === null ? 0 : to - this.faced;
        const drawn = this.faced === null ? to : this.faced + Math.min(Math.max(go, -most), most);
        this.faced = this.lag <= 0 && Math.abs(go) <= most ? null : drawn;
        return {...at, x: b ? a.x + (b.x - a.x) * k : a.x, z: b ? a.z + (b.z - a.z) * k : a.z, yaw: drawn};
    }
}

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
/** Caught up by this share of the time going by: gently through a spin (its legs keep up), quicker in any other beat. */
export const CATCH_UP_SPIN = 0.15;
export const CATCH_UP = 0.5;

export class RiseLag {
    private trail: (Place & {t: number})[] = [];
    private last: number | null = null;
    private lag = 0;

    /** Seconds behind the room now. */
    behind(): number {
        return this.lag;
    }

    /** The room's place now, at `nowS`; `rising`: its get-up is playing. The place to draw. */
    step<P extends Place>(at: P, nowS: number, rising: boolean, spinning: boolean): P {
        const dt = this.last === null ? 0 : Math.min(Math.max(nowS - this.last, 0), 0.25);
        this.last = nowS;
        const before = this.trail[this.trail.length - 1];
        // (Its heading unwound, so a whole turn is played as one.)
        const yaw = before ? before.yaw + Math.atan2(Math.sin(at.yaw - before.yaw), Math.cos(at.yaw - before.yaw)) : at.yaw;
        if (before && before.t >= nowS) Object.assign(before, {x: at.x, z: at.z, yaw});
        else this.trail.push({t: nowS, x: at.x, z: at.z, yaw});
        this.lag = rising ? Math.min(this.lag + dt, RISE_LAG_MOST_S) : Math.max(this.lag - dt * (spinning ? CATCH_UP_SPIN : CATCH_UP), 0);
        const t = nowS - this.lag;
        while (this.trail.length > 2 && this.trail[1].t <= t) this.trail.shift();
        if (this.lag <= 0) return at;
        const [a, b] = this.trail;
        if (!b || t <= a.t) return {...at, x: a.x, z: a.z, yaw: a.yaw};
        const k = Math.min((t - a.t) / Math.max(b.t - a.t, 1e-6), 1);
        return {...at, x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, yaw: a.yaw + (b.yaw - a.yaw) * k};
    }
}

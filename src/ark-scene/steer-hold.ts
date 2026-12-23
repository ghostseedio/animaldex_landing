/**
 * PC-FEEL, the owner's report (coordinator 70, 2026-12-04): "Often pressing Steer makes the animal GET UP from sleeping,
 * lying or resting. It must stay EXACTLY in its current pose and place (sleeping, lying, perched, floating, mid-behaviour)
 * until the player presses a movement key or button. Then it rises or wakes naturally (a stand-up or wake-up, not a snap)."
 *
 * At the press it keeps the pose and the clip it was drawn in on its own day (`SteerHold`), every viewer alike (a
 * watcher's copy holds from the same press, as its feed says it is still). The first move (its mover going, turning,
 * taking off or jumping) lets it go: over `RISE_S` it eases from that pose into its steered one, its rig's own get-up
 * playing where it has one (`RISE_CLIPS`), else the rig's crossfade from the held clip. An animal on the move at the
 * press (walking, swimming, flying) is not held: it simply goes on steered.
 */

/** From its held pose into its steered one (s): about a deer's or a dog's getting up. */
export const RISE_S = 0.9;
/** A move this much off its heading at the press (radians) lets it go: a turn in place is a move. */
export const TURN_RELEASE = 0.08;
/** Its mover's first moments (s): its heading settling then is not a turn. */
export const SETTLE_S = 0.4;
/** Its rig's own getting-up clips, the first it has. */
export const RISE_CLIPS = ["stand_up", "get_up", "wake_up", "wake", "rise"] as const;

/** Clips of going somewhere: held at the press they would freeze mid-stride, so an animal playing one is not held. */
const GOING = /^(walk|run|sprint|trot|gallop|canter|pace|swim|fly|flap|glide|soar|hover|hop|crawl|slither|climb|brachiate|takeoff|take_off|land|leap|jump|bank|dive|plunge|burrow|stalk|chase|flee|enter_water|exit_water)/;

/** Whether its pose at the press is held: asleep, or playing anything but a way of going; never in the air. */
export function holdsAtPress(clip: string | null, asleep: boolean, aloft: boolean): boolean {
    if (aloft) return false;
    if (asleep) return true;
    return clip !== null && !GOING.test(clip);
}

export type HeldPose = {x: number; z: number; base: number; yaw: number; pitch: number; roll: number};

/** The puppet's pose now, as the hold reads it. */
export type SteeredNow = {moving: boolean; yaw: number; aloft?: boolean; leaping?: boolean; /** Its order turns it on the spot: it moves at once, no settling waited for. */ turning?: boolean};

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const ease = (k: number) => k * k * (3 - 2 * k);

export class SteerHold {
    private yaw0: number | null = null;
    private t0: number | null = null;
    private rose: number | null = null;
    /** Its steered heading as it was let go: eased from there, so a turn it makes meanwhile is drawn at its own pace. */
    private yawRose: number | null = null;

    /** `pose`: as it was drawn at the press; `clip`: its rig's clip then (null: none); `asleep`: asleep then. */
    constructor(readonly pose: Readonly<HeldPose>, readonly clip: string | null, readonly asleep: boolean) {}

    /** Still held (nothing moved yet). */
    held(): boolean {
        return this.rose === null;
    }

    /**
     * This frame: `held` (drawn as at the press), `rising` with `k` (0 held .. 1 its steered pose), or `done` (drop the
     * hold). `at`: its puppet now; `nowS`: seconds.
     */
    step(at: SteeredNow | null, nowS: number): {phase: "held" | "rising" | "done"; k: number} {
        if (this.rose === null) {
            // (No pose yet (its mover not in): held. Its heading as its mover settles it in the first moments (onto its
            // branch, its drawn facing) is not a turn: taken again till `SETTLE_S` after the first pose.)
            if (!at) return {phase: "held", k: 0};
            this.t0 ??= nowS;
            if (this.yaw0 === null || nowS - this.t0 < SETTLE_S) this.yaw0 = at.yaw;
            const moved = at.moving || Boolean(at.turning) || Boolean(at.aloft) || Boolean(at.leaping) || Math.abs(wrap(at.yaw - this.yaw0)) > TURN_RELEASE;
            if (!moved) return {phase: "held", k: 0};
            this.rose = nowS;
            this.yawRose = at.yaw;
        }
        const u = (nowS - this.rose) / RISE_S;
        return u >= 1 ? {phase: "done", k: 1} : {phase: "rising", k: ease(Math.max(u, 0))};
    }

    /** The drawn pose `k` of the way from the held one to `to` (its steered pose): its place as `to`'s, offset at first. */
    mix<P extends HeldPose>(to: P, k: number): P {
        const s = 1 - k;
        return {
            ...to,
            x: to.x + (this.pose.x - to.x) * s,
            z: to.z + (this.pose.z - to.z) * s,
            base: to.base + (this.pose.base - to.base) * s,
            yaw: to.yaw + wrap(this.pose.yaw - (k > 0 ? this.yawRose ?? to.yaw : to.yaw)) * s,
            pitch: to.pitch + (this.pose.pitch - to.pitch) * s,
            roll: to.roll + (this.pose.roll - to.roll) * s
        };
    }
}

// MARK: Another animal's card while steering

/** How long another animal's card, tapped while steering, stays (s) unless the steered one moves first. */
export const STEER_PEEK_S = 4;
/** Moved this far (m) since the tap, it has moved on: the card closes. */
const PEEK_MOVED_M = 1;

/**
 * PC-FEEL (coordinator 70 for the owner, 2026-12-04: "while steering: no hover cards; a click or tap on another animal
 * shows its card, which closes by itself after a few seconds or on the next move"): whether the card tapped at `peek`
 * (when, where the steered one was, and whether it was moving then) is done now. Its next move: it sets off (still at the
 * tap), or goes on `PEEK_MOVED_M` from where it was.
 */
export function steerPeekDone(peek: {at: number; x: number; z: number; moving: boolean}, now: {x: number; z: number; moving: boolean}, nowS: number): boolean {
    if (nowS - peek.at >= STEER_PEEK_S) return true;
    if (now.moving && !peek.moving) return true;
    return Math.hypot(now.x - peek.x, now.z - peek.z) > PEEK_MOVED_M;
}

/**
 * MATING ACTS STAGE 2, item 3 (coordinator 70, 12-06, from ANIMATIONS' queue): a steered animal's Court, answered yes,
 * plays its kind's own mating act (`mating-acts.ts`: the family's posture, its sway, its shown length and time cue), live
 * and in practice, with the kind's mating calls (`mating-calls-live.ts`, from the same plan as the record's matings).
 *
 * The two are already together (her answer brought her to him and she stays, `courtedBy`), and his display has played,
 * so there is no walk and no courtship: he moves from where he stands to his place on or beside her (`IN`), the act
 * (`shownSeconds`), and back to where he stood (`OUT`), where the stick has him again: the steered body never jumps.
 * She holds her place, turned to show him her back. Only what is drawn: the steered animal's mover, and what the room sends, stay where the player
 * left it (the engine's bond is the decision; the mating's effect is the Ark's at its next breeding).
 *
 * Pure: the poses at a moment from the act's facts.
 */
import {FAMILIES, matingFamilyOf, matingPlan, mountLiftOf, postureAt, shownSeconds, type MatingFamily, type MatingPlan} from "@/ark-scene/mating-acts";
import {mountKind, mountSeconds} from "@/ark-scene/live-matings";

/** Seconds from where he stands to his place on her, and back. */
export const STEER_MATE_IN = 1.6;
export const STEER_MATE_OUT = 1.6;
/** Farther apart than this (m, besides their own lengths) the act is not played: she has not come to him. */
export const STEER_MATE_REACH = 3;

export type SteerMateBody = {x: number; z: number; base: number; yaw: number; length: number; height: number};

export type SteerMate = {
    key: string;
    t0: number;
    family: MatingFamily;
    /** The act's shown length (s) and its cue ("hours": long in life, compressed here). */
    seconds: number;
    cue: "minutes" | "hours" | null;
    maleId: string;
    femaleId: string;
    steeredId: string;
    her: SteerMateBody;
    him: SteerMateBody;
    /** RATITE SIT: his lift on her, his kind's own (shares of her height), or null. */
    lift: number | null;
    /** Her heading through the act: away from him (she came to him face on, and turns to show him her back, as in the record's). */
    heading: number;
};

/** The act for this pair, or null: a kind with no posture of its own (a spawning in place, a spermatophore), or too far apart. */
export function steerMateOf(o: {key: string; t0: number; slug: string; plan: string | null; maleId: string; femaleId: string; steeredId: string; her: SteerMateBody; him: SteerMateBody}): SteerMate | null {
    const family = matingFamilyOf(o.slug);
    if (!family || !FAMILIES[family].posture) return null;
    if (Math.hypot(o.him.x - o.her.x, o.him.z - o.her.z) > STEER_MATE_REACH + o.her.length + o.him.length) return null;
    const shown = shownSeconds(family, mountSeconds(mountKind(o.plan), Math.max(o.him.length, o.her.length)));
    const apart = Math.hypot(o.her.x - o.him.x, o.her.z - o.him.z);
    const heading = apart > 1e-3 ? Math.atan2(o.her.x - o.him.x, o.her.z - o.him.z) : o.her.yaw;
    return {key: o.key, t0: o.t0, family, seconds: shown.seconds, cue: shown.cue, maleId: o.maleId, femaleId: o.femaleId, steeredId: o.steeredId, her: o.her, him: o.him, lift: mountLiftOf(o.slug), heading};
}

/** When it is over (s after t0). */
export const steerMateEnd = (m: SteerMate) => STEER_MATE_IN + m.seconds + STEER_MATE_OUT;

/** Its plan on the shared clock, as the record's matings give theirs (the calls and the time cue read it). */
export function steerMatePlan(m: SteerMate): MatingPlan {
    const off = STEER_MATE_IN + m.seconds;
    return matingPlan(m.family, {walk: 0, courted: 0, mounted: off, paired: steerMateEnd(m), attempts: [{on: STEER_MATE_IN, off, took: true}], cue: m.cue});
}

export type SteerMatePose = {x: number; z: number; base: number; yaw: number; pitch: number; roll: number; state: string; speed: number; raised: boolean};

const ease = (k: number) => {
    const c = Math.min(Math.max(k, 0), 1);
    return c * c * (3 - 2 * c);
};
const turn = (from: number, to: number, k: number) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * k;

/** Both bodies at `epoch` (s), or null before it and once it is over. Pure. */
export function steerMatePoses(m: SteerMate, epoch: number): {male: SteerMatePose; female: SteerMatePose; phase: "in" | "act" | "out"} | null {
    const s = epoch - m.t0;
    if (s < 0 || s >= steerMateEnd(m)) return null;
    const posture = FAMILIES[m.family].posture!;
    const off = STEER_MATE_IN + m.seconds;
    const phase = s < STEER_MATE_IN ? "in" : s < off ? "act" : "out";
    const k = phase === "in" ? ease(s / STEER_MATE_IN) : phase === "act" ? 1 : ease(1 - (s - off) / STEER_MATE_OUT);
    const u = phase === "act" ? (s - STEER_MATE_IN) / Math.max(m.seconds, 1e-6) : phase === "out" ? 1 : 0;
    const q = postureAt(posture, u, Math.max(s - STEER_MATE_IN, 0));
    const {her, him} = m;
    const dir = {x: Math.sin(m.heading), z: Math.cos(m.heading)};
    const right = {x: dir.z, z: -dir.x};
    const on = {x: her.x + dir.x * q.along * her.length + right.x * q.side * her.length, z: her.z + dir.z * q.along * her.length + right.z * q.side * her.length};
    const lift = (m.lift ?? q.lift) * her.height * k;
    const moving = phase !== "act" && k > 0.02 && k < 0.98;
    const male: SteerMatePose = {
        x: him.x + (on.x - him.x) * k,
        z: him.z + (on.z - him.z) * k,
        base: him.base + (her.base + lift - him.base) * k,
        yaw: turn(him.yaw, m.heading + q.yaw, k),
        pitch: q.pitch * k,
        roll: q.roll * k,
        state: moving ? "walk" : k > 0.5 ? q.his : "scan",
        speed: moving ? Math.hypot(on.x - him.x, on.z - him.z) / STEER_MATE_IN : 0,
        raised: lift > 1e-4 || Math.abs(q.roll * k) > 0.3
    };
    const herLift = q.her.lift * her.height * k;
    const female: SteerMatePose = {x: her.x, z: her.z, base: her.base + herLift, yaw: turn(her.yaw, m.heading, k), pitch: q.her.pitch * k, roll: q.her.roll * k, state: k > 0.5 ? q.her.state : "scan", speed: 0, raised: herLift > 1e-4 || Math.abs(q.her.roll * k) > 0.3};
    return {male, female, phase};
}

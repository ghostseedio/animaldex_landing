/**
 * ANIMATIONS (the owner, 2026-12-05: "I'm not seeing the Sumatran tiger kicking its legs when it's in the sea, it just
 * appears frozen"): a four-legged mammal's dog paddle, posed from its skeleton as its rig loads, for every four-legged rig
 * with no `paddle` or `swim` clip of its own (the big cats, canids, deer, bears, pigs, elephants, capybaras...). Their
 * rigs bake none, so afloat the scene had only the walk, which it refuses on the water (a walk on the surface), and
 * the standing idle: the tiger floated with its legs still. The scene plays this as any paddle: by the distance it goes,
 * and held slow while it floats still (`index.ts`, `paddle-clip.ts`).
 *
 * The stroke (Fish & DiNenno, "The 'dog paddle': stereotypic swimming gait pattern in different dog breeds", SICB 2014;
 * Fish, DiNenno & Trail, Anat. Rec. 2021, doi:10.1002/ar.24396; as reported by Science News, 2014-01-08): the legs
 * work under the body through an arc, drag-based paddling; each leg is extended for the power stroke, sweeping down and
 * back, then brought forward slowly, tucked close to the body to cut drag; diagonally opposite legs do not stroke
 * together as in a trot ("more of a type of run than a trot"), and the pattern is the same across breeds.
 * Here: each leg straight through its power stroke (`POWER_SHARE` of the cycle), folded on the way forward; the legs in a
 * lateral sequence a quarter cycle apart (left fore, left hind, right fore, right hind), so no diagonal pair strokes
 * together; the hind legs through a shorter arc than the fore. The body low with the head up out of the water: the trunk
 * pitched up at the front (`BODY_PITCH_DEG`) and the head lifted (`HEAD_UP_DEG`), the tail trailing out behind.
 * ESTIMATES (flagged; the reports give no angles or timings): every angle and share below, and the distance a stroke
 * cycle carries it (`PADDLE_STRIDE_BL`, body lengths), which sets the strokes a second at the speed it swims.
 *
 * The other body plans (ANIMATIONS, coordinator 70 for the owner, 2026-12-05: "ensure no other animals are frozen when
 * swimming in the water"; the census: `src/lib/ark-water-strokes.test.ts`). Each stroke is a `StrokeFamily`, picked by
 * the rig's body plan (`strokeFamilyOf`), every one played by the scene as the dog paddle is (a `paddle` clip):
 *   - "dog": four-legged mammals (above); primates too (macaques, proboscis monkeys and other monkeys swim on their
 *     fronts paddling all four limbs, a quadrupedal paddle; Bennett & Sebastian 1988, Int. J. Primatol. 9:233, the
 *     proboscis monkey; the stroke's angles are the dog's, estimates); turtles with no stroke of their own (tortoises
 *     float and paddle: Aldabra giant tortoises drift between islands, Gerlach, Muir & Richmond 2006, Nature 439:165;
 *     the four-limb paddle an estimate);
 *   - "bird": a bird's feet paddling alternately under it, each straight through its power stroke and folded on the way
 *     forward (the mallard at the surface: alternate strokes, Biewener & Corning 2001, J. Exp. Biol. 204:1745; the web
 *     folding in the recovery, Johansson & Norberg 2003, Nature 424:65), wings folded;
 *   - "tucked": a lizard's or crocodilian's limbs held back against the body and the tail sculling in a wave from its
 *     root to its tip (the American alligator: limbs adducted, undulation of the tail; Fish 1984, Copeia 1984:839);
 *   - "row": an insect's, spider's or crustacean's legs sweeping back across the surface and lifted forward, in two
 *     alternating sets (an alternating tripod, a tetrapod for eight legs: an estimate; the walking gait's sets); a surface
 *     skater rows with its middle legs together and holds the others spread (water striders: Hu, Chan & Bush 2003, Nature
 *     424:663; the fisher spider rows with legs II and III, Suter et al. 1997, J. Exp. Biol. 200:2523).
 * ESTIMATES (flagged): every angle, share and stride below for these families as for the dog's.
 *
 * Space: the rig file's mesh space (+y up, facing +z or −z by its own legs). Pure but for three's maths.
 */

import {Matrix4, Quaternion, Vector3} from "three";
import {rotateSubtree, skinRow} from "@/ark-scene/locomotion/skeleton";
import type {LocoRig} from "@/ark-scene/locomotion/types";

/** The share of each leg's cycle in its power stroke (extended, sweeping down and back): an estimate (the recovery is slowed, so longer). */
export const POWER_SHARE = 0.45;
/** Each leg's arc (degrees from straight down, + toward the head): reaching forward, and at the end of the power stroke. Estimates. */
export const PADDLE_ARC: Record<"fore" | "hind", readonly [number, number]> = {
    fore: [55, -30],
    hind: [35, -40]
};
/** On the way forward, how far each joint folds at mid-recovery (degrees): the lower limb back under the upper, the foot forward. Estimates. */
export const TUCK_DEG: Record<"fore" | "hind", readonly [number, number]> = {
    fore: [-110, 80],
    hind: [-95, 70]
};
/** Each leg's place in the cycle: a lateral sequence a quarter cycle apart, so no diagonal pair strokes together. */
export const LEG_PHASE: Record<"fore" | "hind", Record<"1" | "-1", number>> = {
    fore: {"1": 0, "-1": 0.5},
    hind: {"1": 0.25, "-1": 0.75}
};
/** The trunk pitched up at the front about the hips (degrees), the head lifted more on the neck: low in the water, head up. Estimates. */
export const BODY_PITCH_DEG = 0;
export const HEAD_UP_DEG = 15;
/** The tail trailing out behind (degrees from straight down: 90 straight back, a little over: lifted by the water), and its sway (degrees). */
export const TAIL_BACK_DEG = 95;
export const TAIL_SWAY_DEG = 8;
/** The clip's rows (a loop: the last is the first again), and its cycle in seconds when held in time (floating still, slowed by the scene). */
export const PADDLE_FRAMES = 16;
export const PADDLE_SECONDS = 1;
/**
 * Body lengths a stroke cycle carries it: an ESTIMATE. With the scene's speed in the water (half its walk) it sets the
 * strokes a second: about 0.8 a second for a 2.2 m tiger at 0.6 m/s, about 2 for a 0.9 m dog at the same speed.
 */
export const PADDLE_STRIDE_BL = 0.35;

/** The posed water strokes, by body plan (see the header). */
export type StrokeFamily = "dog" | "bird" | "tucked" | "row";

/** The stroke a rig of this body plan gets when it has no `paddle` or `swim` of its own; null: none (a fish, a snake). */
export function strokeFamilyOf(plan: string | null | undefined): StrokeFamily | null {
    if (plan === "quadruped" || plan === "primate" || plan === "turtle") return "dog";
    if (plan === "walking_bird" || plan === "flying_bird" || plan === "flightless_bird") return "bird";
    if (plan === "lizard") return "tucked";
    if (plan === "insect" || plan === "arachnid" || plan === "crustacean") return "row";
    return null;
}

/** Each family's stroke: body lengths a cycle carries it, and the pace it treads at held still (the scene's rate). ESTIMATES. */
export const STROKE: Record<StrokeFamily, {stride: number; tread: number}> = {
    dog: {stride: PADDLE_STRIDE_BL, tread: 0.7},
    // (A 0.55 m mallard at about 0.6 m/s and 2 strokes a second: about half a body length a stroke.)
    bird: {stride: 0.5, tread: 0.5},
    // (A slow scull held still: a crocodile at rest is nearly still in the water.)
    tucked: {stride: 0.45, tread: 0.3},
    row: {stride: 0.6, tread: 0.5}
};
/** A bird's foot arc (degrees from straight down, + toward the head) and its fold on the way forward. Estimates. */
export const BIRD_ARC: readonly [number, number] = [35, -55];
export const BIRD_TUCK: readonly [number, number] = [-70, 60];
/** A tucked swimmer's limbs held back along its body (degrees from straight down: -90 straight back). Estimates. */
export const TUCKED_DEG: Readonly<Record<"fore" | "hind", number>> = {fore: -70, hind: -80};
/** Its tail's sweep side to side (degrees at the tip, summed down the tail), and how far the wave lags root to tip (cycles). Estimates. */
export const TAIL_WAVE_DEG = 40;
export const TAIL_WAVE_LAG = 0.6;
/** A rower's leg sweep about its hip (degrees, + toward the tail): from reaching forward to swept back, and its lift on the way forward. Estimates. */
export const ROW_ARC: readonly [number, number] = [-25, 30];
export const ROW_LIFT_DEG = 20;

/**
 * Whether a rig can paddle this way: four legs, a fore and a hind pair, standing (a sitting rest pose bakes its own);
 * with `family`, whether it takes that family's stroke (two legs for a bird's, a tail or four legs for a tucked
 * swimmer's, six legs or more for a rower's).
 */
export function paddleShaped(rig: LocoRig, family: StrokeFamily = "dog"): boolean {
    if (rig.sitting) return false;
    const fore = rig.legs.filter((leg) => leg.end === "fore").length;
    const hind = rig.legs.filter((leg) => leg.end === "hind").length;
    if (family === "dog") return strokeFamilyOf(rig.plan) === "dog" && rig.legs.length === 4 && fore === 2 && hind === 2;
    if (family === "bird") return hind === 2 && rig.legs.length === 2;
    if (family === "tucked") return rig.tail.filter((b) => b >= 0).length >= 2 || (rig.legs.length === 4 && fore === 2 && hind === 2);
    return rig.legs.length >= 6;
}

const ease = (t: number) => 0.5 - 0.5 * Math.cos(Math.PI * Math.min(Math.max(t, 0), 1));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** One leg's segment angles (degrees from straight down, + toward the head) at its own phase `u` (0…1). */
export function legStroke(end: "fore" | "hind", u: number): {upper: number; lower: number; foot: number} {
    const [reach, back] = PADDLE_ARC[end];
    const [fold, foot] = TUCK_DEG[end];
    const p = ((u % 1) + 1) % 1;
    if (p < POWER_SHARE) {
        // Extended, sweeping down and back.
        const upper = lerp(reach, back, ease(p / POWER_SHARE));
        return {upper, lower: upper, foot: upper};
    }
    // Brought forward slowly, folded close under the body.
    const r = (p - POWER_SHARE) / (1 - POWER_SHARE);
    const upper = lerp(back, reach, ease(r));
    const bend = Math.sin(Math.PI * r);
    const lower = upper + fold * bend;
    return {upper, lower, foot: lower + foot * bend};
}

const at = (m: Matrix4, out: Vector3) => out.set(m.elements[12], m.elements[13], m.elements[14]);
const A = new Vector3();
const B = new Vector3();
const NOW = new Vector3();
const TARGET = new Vector3();
const AXIS = new Vector3();
const Q = new Quaternion();

/** A water stroke (the dog paddle, or `family`'s): a pose (bone world matrices, mesh space) at any phase, and its texture rows. */
export class PaddlePose {
    private readonly fwd: number;

    /** `skater`: a rower that skates on the surface (its middle legs row together, the others held spread). */
    constructor(readonly rig: LocoRig, readonly family: StrokeFamily = "dog", readonly skater = false) {
        const z = (end: string) => {
            const legs = rig.legs.filter((leg) => leg.end === end);
            return legs.reduce((sum, leg) => sum + leg.hip[2], 0) / Math.max(legs.length, 1);
        };
        // (Which way it faces: its fore legs ahead of its hind; a bird's single pair, its head ahead of its hips.)
        const head = rig.head >= 0 ? rig.bones[rig.head].restWorld.elements[14] : null;
        const hips = rig.hips >= 0 ? rig.bones[rig.hips].restWorld.elements[14] : null;
        const fore = rig.legs.some((leg) => leg.end === "fore");
        this.fwd = fore ? (z("fore") >= z("hind") ? 1 : -1) : head !== null && hips !== null ? (head >= hips ? 1 : -1) : 1;
    }

    /** The pose at `phase` (0…1, a loop), into `world`. */
    pose(phase: number, world: Matrix4[]): Matrix4[] {
        const rig = this.rig;
        rig.bones.forEach((bone, i) => world[i].copy(bone.restWorld));
        if (this.family === "row") this.rowStroke(phase, world);
        else if (this.family === "tucked") this.tucked(phase, world);
        else if (this.family === "bird") this.bird(phase, world);
        else this.dog(phase, world);
        return world;
    }

    private dog(phase: number, world: Matrix4[]): void {
        const rig = this.rig;
        for (const leg of rig.legs) {
            const end = leg.end === "hind" ? "hind" : "fore";
            const a = legStroke(end, phase + LEG_PHASE[end][String(leg.side) as "1" | "-1"]);
            this.aimLeg(world, leg, a);
        }
        // The tail out behind, swaying a little with the stroke.
        const tail = rig.tail.filter((b) => b >= 0);
        // (Toward the tail: its angle is from straight down, + toward the head, so out behind is the negative.)
        for (let k = 0; k + 1 < tail.length; k++) this.aim(world, tail[k], tail[k + 1], -TAIL_BACK_DEG);
        if (tail.length) {
            at(world[tail[0]], A);
            rotateSubtree(rig, world, tail[0], Q.setFromAxisAngle(AXIS.set(0, 1, 0), TAIL_SWAY_DEG * Math.sin(2 * Math.PI * phase) * (Math.PI / 180)), A.clone());
        }
        // The trunk up at the front about the hips (everything turns with it), then the head up on the neck.
        if (BODY_PITCH_DEG !== 0) {
            const hips = rig.hips >= 0 ? rig.hips : 0;
            at(world[hips], A);
            Q.setFromAxisAngle(AXIS.set(this.fwd, 0, 0), -BODY_PITCH_DEG * (Math.PI / 180));
            const pivot = A.clone();
            for (const m of world) {
                const p = at(m, B).sub(pivot).applyQuaternion(Q).add(pivot);
                const turn = new Matrix4().makeRotationFromQuaternion(Q);
                const r = new Matrix4().extractRotation(m);
                const scale = new Vector3().setFromMatrixScale(m);
                m.copy(turn.multiply(r)).scale(scale).setPosition(p);
            }
        }
        // (Only a head carried forward on its neck lifts: a primate's head is up over its shoulders already.)
        const headRoot = rig.neck >= 0 ? rig.neck : rig.head;
        const ahead = headRoot >= 0 && rig.head >= 0 && headRoot !== rig.head ? at(rig.bones[rig.head].restWorld, B).sub(at(rig.bones[headRoot].restWorld, NOW)) : null;
        if (headRoot >= 0 && (!ahead || Math.abs(ahead.z) >= Math.abs(ahead.y))) {
            at(world[headRoot], A);
            rotateSubtree(rig, world, headRoot, Q.setFromAxisAngle(AXIS.set(this.fwd, 0, 0), -HEAD_UP_DEG * (Math.PI / 180)), A.clone());
        }
    }

    /** A bird's feet, alternately: straight back through the power stroke, folded forward. */
    private bird(phase: number, world: Matrix4[]): void {
        for (const leg of this.rig.legs) {
            const u = (((phase + (leg.side === 1 ? 0 : 0.5)) % 1) + 1) % 1;
            this.aimLeg(world, leg, footStroke(u));
        }
    }

    /** Limbs held back along the body; the tail sculls in a wave from its root to its tip (a lizard's, a crocodile's). */
    private tucked(phase: number, world: Matrix4[]): void {
        const rig = this.rig;
        const tail = rig.tail.filter((b) => b >= 0);
        // (No tail to scull with: it paddles its four limbs as the dog does.)
        if (tail.length < 2) return this.dog(phase, world);
        for (const leg of rig.legs) {
            const deg = TUCKED_DEG[leg.end === "hind" ? "hind" : "fore"];
            this.aimLeg(world, leg, {upper: deg, lower: deg, foot: deg});
        }
        const n = tail.length;
        for (let k = 0; k < n; k++) {
            const deg = (TAIL_WAVE_DEG / n) * (0.5 + k / n) * Math.sin(2 * Math.PI * (phase - (TAIL_WAVE_LAG * k) / n));
            at(world[tail[k]], A);
            rotateSubtree(rig, world, tail[k], Q.setFromAxisAngle(AXIS.set(0, 1, 0), deg * (Math.PI / 180)), A.clone());
        }
    }

    /** Legs swept back across the surface about the hip and lifted forward, in two alternating sets (a skater: its middle legs together). */
    private rowStroke(phase: number, world: Matrix4[]): void {
        const rig = this.rig;
        for (const leg of rig.legs) {
            let offset: number;
            if (this.skater) {
                if (leg.end !== "mid") continue;
                offset = 0;
            } else offset = ((leg.pair + (leg.side === 1 ? 0 : 1)) % 2) * 0.5;
            const u = (((phase + offset) % 1) + 1) % 1;
            const [reach, back] = ROW_ARC;
            let sweep: number;
            let lift = 0;
            if (u < POWER_SHARE) sweep = lerp(reach, back, ease(u / POWER_SHARE));
            else {
                const r = (u - POWER_SHARE) / (1 - POWER_SHARE);
                sweep = lerp(back, reach, ease(r));
                lift = ROW_LIFT_DEG * Math.sin(Math.PI * r);
            }
            const hip = A.set(leg.hip[0], leg.hip[1], leg.hip[2]);
            const root = leg.upper;
            if (root < 0) continue;
            at(world[root], hip);
            // (Toward the tail is a turn about up of this sign for its side; the lift a turn about the body's long axis.)
            rotateSubtree(rig, world, root, Q.setFromAxisAngle(AXIS.set(0, 1, 0), this.fwd * leg.side * sweep * (Math.PI / 180)), hip.clone());
            if (lift) rotateSubtree(rig, world, root, Q.setFromAxisAngle(AXIS.set(0, 0, 1), leg.side * lift * (Math.PI / 180)), hip.clone());
        }
    }

    private aimLeg(world: Matrix4[], leg: LocoRig["legs"][number], a: {upper: number; lower: number; foot: number}): void {
        this.aim(world, leg.upper, leg.lower, a.upper);
        this.aim(world, leg.lower, leg.foot, a.lower);
        // (The foot: toward its own child where it has one (a toe), else along its own long axis.)
        const toe = this.rig.below[leg.foot]?.find((b) => this.rig.bones[b].parent === leg.foot);
        if (toe !== undefined) this.aim(world, leg.foot, toe, a.foot);
    }

    /** The pose at `phase` as the bone texture's row (`skinRow`). */
    row(phase: number, out: Float32Array, offset = 0): Float32Array {
        skinRow(this.rig, this.pose(phase, this.rig.bones.map(() => new Matrix4())), out, offset);
        return out;
    }

    /** Turn `bone` (with all it carries) about its joint so the line to `child`'s joint points `deg` from straight down in the body's long plane (its splay across the body kept). */
    private aim(world: Matrix4[], bone: number, child: number, deg: number): void {
        if (bone < 0 || child < 0) return;
        at(world[bone], A);
        NOW.subVectors(at(world[child], B), A);
        if (NOW.lengthSq() < 1e-12) return;
        NOW.normalize();
        const r = deg * (Math.PI / 180);
        TARGET.set(0, -Math.cos(r), this.fwd * Math.sin(r));
        TARGET.x = NOW.x;
        TARGET.normalize();
        rotateSubtree(this.rig, world, bone, new Quaternion().setFromUnitVectors(NOW, TARGET), A.clone());
    }
}

/** A bird's foot at its own phase `u`: straight back through the power stroke, folded forward (`BIRD_ARC`, `BIRD_TUCK`). */
export function footStroke(u: number): {upper: number; lower: number; foot: number} {
    const [reach, back] = BIRD_ARC;
    const [fold, foot] = BIRD_TUCK;
    const p = ((u % 1) + 1) % 1;
    if (p < POWER_SHARE) {
        const upper = lerp(reach, back, ease(p / POWER_SHARE));
        return {upper, lower: upper, foot: upper};
    }
    const r = (p - POWER_SHARE) / (1 - POWER_SHARE);
    const upper = lerp(back, reach, ease(r));
    const bend = Math.sin(Math.PI * r);
    const lower = upper + fold * bend;
    return {upper, lower, foot: lower + foot * bend};
}

/** The posed stroke's clip (a `paddle`, played as any: by distance, held at `tread` while still). */
export type PosedPaddleClip = {name: "paddle"; row: number; rows: number; frames: number; loop: true; seconds: number; ground_speed: number; stride: number; pass: true; posed: true; family: StrokeFamily; tread: number};

/**
 * A rig's paddle rows appended after its own (`toHalf`: the half-float encoder), and the clip that plays them: the dog
 * paddle, or `family`'s stroke (`skater`: a surface rower's); null for a rig that can't take it.
 */
export function posedPaddleRows(rig: LocoRig, data: Uint16Array, bones: number, toHalf: (value: number) => number, family: StrokeFamily = "dog", skater = false): {data: Uint16Array; clip: PosedPaddleClip} | null {
    if (!paddleShaped(rig, family)) return null;
    const pose = new PaddlePose(rig, family, skater);
    const per = bones * 12;
    const own = data.length / per;
    const rows = PADDLE_FRAMES + 1;
    // (A body length in mesh units: the clips' speeds are mesh units a second.)
    const length = rig.length > 1e-6 ? rig.length : 1;
    const {stride, tread} = STROKE[family];
    const out = new Uint16Array(data.length + rows * per);
    out.set(data, 0);
    const row = new Float32Array(per);
    for (let k = 0; k < rows; k++) {
        pose.row((k % PADDLE_FRAMES) / PADDLE_FRAMES, row);
        const o = data.length + k * per;
        for (let i = 0; i < per; i++) out[o + i] = toHalf(row[i]);
    }
    return {data: out, clip: {name: "paddle", row: own, rows, frames: PADDLE_FRAMES, loop: true, seconds: PADDLE_SECONDS, ground_speed: (stride * length) / PADDLE_SECONDS, stride: stride * length, pass: true, posed: true, family, tread}};
}

/**
 * Turning on the spot (the owner, 2026-12-23: "the animals should rotate on the spot and use their legs, not glide-turn").
 *
 * The legged driver steps its own round (`legged.ts` stepFeet), about the middle of its feet (`pivot.ts`). Here, the rigs it
 * leaves to their clips: those that bake their own gaits (cats, dogs, horses, rabbits) and those made in a sitting or
 * upright pose (a meerkat, a hare: `tread.ts`). Turning, they stood or walked their clip while the body went round over it. Now the
 * clip stays the pose; each foot on the ground is held where it is (`stepFeet`: its foot order, stride and cadence by its
 * size), lifted and set down round the middle of its feet, and brought back under the body before the clip takes over. A
 * foot the clip holds up (a meerkat's hands) stays up.
 */

import {Matrix4, Quaternion, Vector3} from "three";
import {CLIP_NO_PLANT} from "@/ark-scene/locomotion/clip-plant";
import {restPole, solveLeg} from "@/ark-scene/locomotion/ik";
import {initState, stepFeet, TIDY_OFF, type LeggedState} from "@/ark-scene/locomotion/legged";
import {holdPivot, newPivotHold, type PivotHold} from "@/ark-scene/locomotion/pivot";
import {newTreadState, poseTread, type TreadState} from "@/ark-scene/locomotion/tread";
import {newSpring, stepSpring, type Spring} from "@/ark-scene/locomotion/secondary";
import type {GaitState, LocoDriver, LocoInput, LocoLeg, LocoRig} from "@/ark-scene/locomotion/types";

const clamp = (x: number, a: number, b: number) => Math.min(Math.max(x, a), b);
const wrap = (x: number) => Math.atan2(Math.sin(x), Math.cos(x));
const Y = new Vector3(0, 1, 0);

// MARK: When a clip's animal steps round

/** What the layer keeps to know when it turns on the spot. */
export type TurnWatch = {started: boolean; x: number; z: number; yaw: number; rate: number; pace: number; on: boolean};
export const newTurnWatch = (): TurnWatch => ({started: false, x: 0, z: 0, yaw: 0, rate: 0, pace: 0, on: false});

const GOING = /^(stroll|walk|trot|canter|run|sprint|gallop|stalk|hop|bound|call_walk)$/;

/** Whether the rig is one the legged driver leaves to its clips, with legs to step round on. */
export const stepsOnClip = (rig: LocoRig, bakedGaits: boolean | undefined): boolean => Boolean(bakedGaits || rig.sitting) && rig.legs.length >= 2 && rig.legHeight > 0;

/**
 * Whether it steps round this frame: on the ground in a standing clip, turning faster than it goes anywhere, and from then
 * until its feet are home again (`settled`). Changes `w`.
 */
export function turnsOnClip(w: TurnWatch, rig: LocoRig, input: LocoInput, settled: boolean): boolean {
    const e = input.instance.elements;
    const dt = clamp(input.dt, 0, 0.1);
    if (!w.started) Object.assign(w, {started: true, rate: 0, pace: 0, on: false});
    else if (dt > 0) {
        const dyaw = wrap(input.yaw - w.yaw);
        // (A cut in its heading is a new pose, not a turn.)
        const rate = Math.abs(dyaw) > Math.PI * 0.75 ? 0 : dyaw / dt;
        w.rate += (rate - w.rate) * Math.min(dt * 12, 1);
        w.pace += (Math.hypot(e[12] - w.x, e[14] - w.z) / dt - w.pace) * Math.min(dt * 12, 1);
    }
    w.x = e[12];
    w.z = e[14];
    w.yaw = input.yaw;
    const stands = stepsOnClip(rig, input.bakedGaits) && input.grounded && !CLIP_NO_PLANT.has(input.clipNow) && !GOING.test(input.clipNow);
    const round = Math.abs(w.rate) * 0.35 * rig.length * input.scale;
    if (!stands || w.pace > Math.max(round, 0.35 * rig.legHeight * input.scale)) return (w.on = false);
    if (Math.abs(w.rate) > 0.35 && w.pace < 0.5 * round) w.on = true;
    else if (settled) w.on = false;
    return w.on;
}

// MARK: The driver

export type TurnState = {
    /** Its rig with only the legs it stands on now (a paw the clip puts down joins them, one it lifts leaves them). */
    rig: LocoRig | null;
    legs: LocoLeg[];
    feet: LeggedState | null;
    hold: PivotHold;
    poles: Vector3[];
    contacts: Vector3[];
    pivot: {x: number; z: number};
    drop: Spring;
    sway: Spring;
    tread: TreadState;
    settled: boolean;
};

const m = new Matrix4();
const inv = new Matrix4();
const q = new Quaternion();
const v = new Vector3();
const footRot = new Quaternion();
const bodyRot = new Quaternion();

/** The sole of a leg's foot as the pose holds it (mesh space). */
function soleNow(rig: LocoRig, leg: LocoLeg, world: Matrix4[], out: Vector3): Vector3 {
    return out.set(leg.contact[0], leg.contact[1], leg.contact[2]).applyMatrix4(m.copy(rig.bones[leg.foot].restWorld).invert()).applyMatrix4(world[leg.foot]);
}

/**
 * The legs the pose stands on: their soles near its lowest (a raised paw, an upright animal's hands are not). One it stands
 * on (`before`) is let go a little higher than one is taken up, so none flickers.
 */
function standingLegs(rig: LocoRig, world: Matrix4[], before: readonly LocoLeg[]): LocoLeg[] {
    const soles = rig.legs.map((leg) => soleNow(rig, leg, world, v).y);
    const low = Math.min(...soles);
    const stand = rig.legs.filter((leg, i) => soles[i] - low < (before.includes(leg) ? 0.3 : 0.12) * rig.legHeight);
    return stand.length >= 2 ? stand : rig.legs;
}

/** Its rig standing on those legs alone, as high as the pose stands. */
function standingRig(rig: LocoRig, world: Matrix4[], legs: LocoLeg[]): LocoRig {
    const soles = rig.legs.map((leg) => soleNow(rig, leg, world, new Vector3()).y);
    const height = legs.reduce((sum, leg) => sum + Math.max(v.setFromMatrixPosition(world[leg.upper]).y - soles[rig.legs.indexOf(leg)], 0), 0) / legs.length;
    return {...rig, legs, legHeight: height, gaitLength: height};
}

const smooth = (x: number) => {
    const c = clamp(x, 0, 1);
    return c * c * (3 - 2 * c);
};

export const turnDriver: LocoDriver = {
    name: "turn",
    // (It starts from the clip's own frame, feet and all, so it needs no fade in: one would drag the feet it holds.)
    instant: true,
    takes: (_rig, input) => Boolean(input.turning),
    init: (): TurnState => ({rig: null, legs: [], feet: null, hold: newPivotHold(), poles: [], contacts: [], pivot: {x: 0, z: 0}, drop: newSpring(), sway: newSpring(), tread: newTreadState(), settled: false}),
    base: () => "clip",
    pose(rig, input, world, raw) {
        const s = raw as TurnState;
        if (!rig.sitting) return poseTurn(rig, input, world, s);
        const gait = poseTread(rig, input, world, s.tread);
        s.settled = s.tread.settled;
        return gait;
    }
};

export function poseTurn(rig: LocoRig, drawn: LocoInput, world: Matrix4[], s: TurnState): GaitState | null {
    const legs = standingLegs(rig, world, s.legs);
    if (!s.rig || !s.feet || legs.length !== s.legs.length || legs.some((leg, i) => leg !== s.legs[i])) {
        const was = s.feet && s.feet.started ? {feet: s.feet, legs: s.legs} : null;
        s.rig = standingRig(rig, world, legs);
        s.legs = legs;
        s.feet = initState(s.rig);
        if (was) {
            // (The feet it has down stay where they are; one just come down starts where the pose has it.)
            const e = drawn.instance;
            const {feet, ladder, offsets, poles, reachMiss, feetOut, ...body} = was.feet;
            Object.assign(s.feet, body);
            legs.forEach((leg, i) => {
                const k = was.legs.indexOf(leg);
                if (k >= 0) {
                    s.feet!.feet[i] = feet[k];
                    s.feet!.offsets[i] = offsets[k];
                    return;
                }
                const f = s.feet!.feet[i];
                soleNow(rig, leg, world, f.at).applyMatrix4(e);
                f.at.x += s.hold.ox;
                f.at.z += s.hold.oz;
                f.ground = drawn.ground(f.at.x, f.at.z).height;
                f.at.y = f.ground;
                f.yaw = f.liftYaw = drawn.yaw;
            });
        }
        s.poles = s.legs.map((leg) => new Vector3(...restPole(rig, leg)));
        s.contacts = s.legs.map((leg) => soleNow(rig, leg, world, new Vector3()));
        s.pivot = {x: s.contacts.reduce((a, c) => a + c.x, 0) / s.legs.length, z: s.contacts.reduce((a, c) => a + c.z, 0) / s.legs.length};
    }
    const stand = s.rig;
    s.legs.forEach((leg, i) => soleNow(rig, leg, world, s.contacts[i]));
    const hipM = stand.legHeight * drawn.scale;
    const hold = holdPivot(s.hold, drawn, s.pivot, rig.length * drawn.scale, hipM);
    const input: LocoInput = {...drawn, instance: new Matrix4().makeTranslation(hold.ox, 0, hold.oz).multiply(drawn.instance)};
    const step = stepFeet(stand, input, s.feet, {contacts: s.contacts, pivot: s.pivot, tidy: true});
    inv.copy(input.instance).invert();
    const dt = step.dt;

    // The body over them: it leans off a foot as it lifts, toward those it stands on, and comes down for one out of reach.
    let mx = 0, up = 0, down = 0, all = 0;
    const targets = s.legs.map((leg, i) => {
        const f = s.feet!.feet[i];
        const lifted = Math.max(f.at.y - f.ground, 0) / drawn.scale;
        const sole = new Vector3(f.at.x, f.at.y, f.at.z).applyMatrix4(inv);
        sole.y = s.contacts[i].y + lifted;
        all += s.contacts[i].x;
        if (f.planted && !f.free) {
            mx += s.contacts[i].x;
            down++;
        } else up++;
        return sole;
    });
    const lean = up && down ? 0.12 * (mx / down - all / s.legs.length) : 0;
    const sway = stepSpring(s.sway, clamp(lean, -0.06 * stand.legHeight, 0.06 * stand.legHeight), dt, 5, 1);
    const ankles = s.legs.map((leg, i) => {
        const f = s.feet!.feet[i];
        // Planted it keeps the heading it was set down with (the body turns over it); lifted, it comes round to the body's.
        const turn = f.planted && !f.free ? wrap(f.yaw - drawn.yaw) : wrap(f.liftYaw - drawn.yaw) * (1 - smooth(f.w));
        const off = new Vector3().setFromMatrixPosition(world[leg.foot]).sub(s.contacts[i]).applyQuaternion(q.setFromAxisAngle(Y, turn));
        return {turn, at: targets[i].clone().add(off)};
    });
    let deficit = 0;
    s.legs.forEach((leg, i) => {
        const hip = v.setFromMatrixPosition(world[leg.upper]);
        const reach = (leg.upperLength + leg.lowerLength) * 0.975;
        const flat = Math.hypot(hip.x + sway - ankles[i].at.x, hip.z - ankles[i].at.z);
        const can = Math.sqrt(Math.max(reach * reach - flat * flat, 0));
        deficit = Math.max(deficit, hip.y - ankles[i].at.y - can);
    });
    const drop = stepSpring(s.drop, clamp(deficit, 0, 0.12 * stand.legHeight), dt, 8, 1);
    for (const w of world) {
        w.elements[12] += sway;
        w.elements[13] -= drop;
    }
    const hips = rig.hips >= 0 ? rig.hips : 0;
    bodyRot.setFromRotationMatrix(m.extractRotation(world[hips])).multiply(q.setFromRotationMatrix(m.extractRotation(rig.bones[hips].restWorld)).invert());
    s.legs.forEach((leg, i) => {
        // (Its toes, shoulder and muscle bones go with the leg's three.)
        const carried = rig.below[leg.upper].filter((b) => b !== leg.lower && b !== leg.foot);
        const from = carried.map((b) => {
            let p = rig.bones[b].parent;
            while (p !== leg.upper && p !== leg.lower && p !== leg.foot && p >= 0) p = rig.bones[p].parent;
            return {b, p, local: new Matrix4().copy(world[p]).invert().multiply(world[b])};
        });
        footRot.setFromRotationMatrix(m.extractRotation(world[leg.foot]));
        const solved = solveLeg(leg, world, ankles[i].at, s.poles[i].clone().applyQuaternion(bodyRot), 0.004);
        s.feet!.reachMiss[i] = s.feet!.feet[i].planted && !s.feet!.feet[i].free ? solved.miss * drawn.scale : 0;
        const at = v.setFromMatrixPosition(world[leg.foot]).clone();
        const scaleOf = new Vector3().setFromMatrixScale(world[leg.foot]);
        world[leg.foot].compose(at, footRot.premultiply(q.setFromAxisAngle(Y, ankles[i].turn)), scaleOf);
        for (const c of from) world[c.b].multiplyMatrices(world[c.p], c.local);
    });
    // Drawn round its feet: the offset, in the instance's own frame.
    m.copy(drawn.instance).invert().multiply(input.instance);
    for (const w of world) w.premultiply(m);
    const near = 1.5 * TIDY_OFF * hipM;
    s.settled = Math.hypot(hold.ox, hold.oz) < 0.01 * hipM && Math.abs(s.feet.turn) < 0.05 && !s.feet.moving && s.feet.feet.every((f, i) => {
        if (f.free || !f.planted) return false;
        const home = v.copy(s.contacts[i]).applyMatrix4(input.instance);
        return Math.hypot(f.at.x - home.x, f.at.z - home.z) < near && Math.abs(wrap(f.yaw - drawn.yaw)) < 0.12;
    });
    const l = s.feet;
    return {gait: step.gait, phase: l.phase, cadence: l.cadence, stride: l.stride, duty: l.duty, speed: step.speed, accel: l.accel, turn: l.turn, froude: l.froude, feet: step.feet};
}

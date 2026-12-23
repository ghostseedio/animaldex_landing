/**
 * Turning on the spot for a rig made upright or sitting (a meerkat, a hare, a kangaroo). Its leg bones stand in a row down
 * its middle (the fitter had no two sides to find: one of a meerkat's carries its tail), so no leg can be stepped. It
 * treads round instead, as a stiff upright body does: its weight goes to one foot, the other side lifts clear, it comes
 * round a little over the foot it stands on, and changes over. The foot it stands on stays where it is.
 */

import {Matrix4, Vector3} from "three";
import {newPivotHold, holdPivot, type PivotHold} from "@/ark-scene/locomotion/pivot";
import type {GaitState, LocoInput, LocoRig} from "@/ark-scene/locomotion/types";

/** The most it comes round over one foot (radians), and its treads a second at least and at most. */
export const TREAD_TURN = 0.45;
const TREADS_HZ = [2.5, 9] as const;
/** The lifted side's rise (of its height) and the roll that takes at most (radians). */
const TREAD_LIFT = 0.03;
const TREAD_ROLL = 0.16;
/** What is left of its sway from its place, let go standing (of its hip height a second: `pivot.ts`). */
const LET_GO = 0.06;

export type TreadState = {hold: PivotHold; yaw: number | null; rate: number; /** The side it stands on (+1 left). */ side: 1 | -1; /** Through this tread (0..1); 0: on both feet. */ u: number; ox: number; oz: number; settled: boolean};
export const newTreadState = (): TreadState => ({hold: newPivotHold(), yaw: null, rate: 0, side: 1, u: 0, ox: 0, oz: 0, settled: false});

const clamp = (x: number, a: number, b: number) => Math.min(Math.max(x, a), b);
const wrap = (x: number) => Math.atan2(Math.sin(x), Math.cos(x));
const m = new Matrix4();
const toFoot = new Matrix4();
const back = new Vector3();

/** Poses a treading body from its clip's pose (`world`, mesh space; changed). */
export function poseTread(rig: LocoRig, input: LocoInput, world: Matrix4[], s: TreadState): GaitState | null {
    const tread = rig.tread;
    if (!tread) return null;
    const dt = clamp(input.dt, 0, 0.1);
    const pivot = {x: (tread.left[0] + tread.right[0]) / 2, z: (tread.left[2] + tread.right[2]) / 2};
    const hip = rig.legHeight * input.scale;
    const hold = holdPivot(s.hold, input, pivot, rig.length * input.scale, hip);
    const was = s.yaw ?? input.yaw;
    const turned = wrap(input.yaw - was);
    s.yaw = input.yaw;
    if (dt > 0) s.rate += (turned / dt - s.rate) * Math.min(dt * 12, 1);
    const turning = Math.abs(s.rate) > 0.15;
    if (s.u > 0 || turning) {
        if (s.u === 0) s.side = s.rate > 0 ? 1 : -1;
        s.u += dt * clamp(Math.abs(s.rate) / TREAD_TURN, TREADS_HZ[0], TREADS_HZ[1]);
        if (s.u >= 1) {
            s.u = turning ? s.u % 1 : 0;
            s.side = s.side === 1 ? -1 : 1;
        }
    }
    // The foot it stands on keeps its place: the body goes round it, a little to one side and back the next tread.
    const foot = s.side === 1 ? tread.left : tread.right;
    if (turned && Math.abs(turned) < 1) {
        const x = (foot[0] - pivot.x) * input.scale, z = (foot[2] - pivot.z) * input.scale;
        s.ox += x * (Math.cos(was) - Math.cos(input.yaw)) + z * (Math.sin(was) - Math.sin(input.yaw));
        s.oz += z * (Math.cos(was) - Math.cos(input.yaw)) - x * (Math.sin(was) - Math.sin(input.yaw));
    }
    const off = Math.hypot(s.ox, s.oz);
    if (off > 0) {
        const left = turning ? Math.min(off, 0.15 * rig.length * input.scale) : Math.max(off - LET_GO * hip * dt, 0);
        s.ox *= left / off;
        s.oz *= left / off;
    }
    // (Up and down quickly: the lifted foot comes round with the body, so it is clear of the ground for nearly all of the tread.)
    const apart = Math.max(Math.abs(tread.left[0] - tread.right[0]), 1e-4);
    const roll = -s.side * Math.min(TREAD_ROLL, (TREAD_LIFT * rig.height) / apart) * Math.sqrt(Math.max(Math.sin(Math.PI * s.u), 0));
    m.makeTranslation(foot[0], foot[1], foot[2]).multiply(toFoot.makeRotationZ(roll)).multiply(toFoot.makeTranslation(-foot[0], -foot[1], -foot[2]));
    // (The sway is the world's: into the instance's frame.)
    const ox = (hold.ox + s.ox) / input.scale, oz = (hold.oz + s.oz) / input.scale;
    const c = Math.cos(input.yaw), n = Math.sin(input.yaw);
    back.set(ox * c - oz * n, 0, ox * n + oz * c);
    m.elements[12] += back.x;
    m.elements[14] += back.z;
    for (const w of world) w.premultiply(m);
    s.settled = !turning && s.u === 0 && Math.hypot(hold.ox + s.ox, hold.oz + s.oz) < 0.01 * hip;
    const cadence = turning ? clamp(Math.abs(s.rate) / TREAD_TURN, TREADS_HZ[0], TREADS_HZ[1]) / 2 : 0;
    return {gait: s.u > 0 ? "walk" : "stand", phase: s.u, cadence, stride: 0, duty: 0.5, speed: 0, accel: 0, turn: s.rate, froude: 0, feet: []};
}

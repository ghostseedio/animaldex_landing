/**
 * The camera of an order's film with a hunter in it (owner 2026-12-26: "it shows the predator in the video"): both of them in one picture.
 * It goes ahead of the animal, a little to its side, and looks back past it: the animal in front, coming on, its hunter behind it. Pure: from
 * where the two are and how big they are; the player eases it and keeps it clear of trunks and hills (`entry.ts`).
 */

import {drawnPoseAt, type OrderReplayPlan} from "@/ark-scene/replay-order/plan";

export type HuntPoint = {x: number; y: number; z: number};
export type HuntView = {target: HuntPoint; distance: number; polar: number; azimuth: number};

const DEG = Math.PI / 180;
/** How far down it looks at the animal (the polar angle): low enough to see faces, high enough that the hunter stands over it in the picture. */
export const HUNT_POLAR = 75 * DEG;
/** How far apart the two stand in the picture (of the 30 degrees a phone's film is wide), and how far off its middle the animal goes at most. */
const APART = 14 * DEG;
const ASIDE = 7.5 * DEG;
const ASIDE_FAR = 10.5 * DEG;
/** The animal is so far under the middle at most (the player's bar is at the picture's foot), and so far over it when it flies up from its hunter. */
const UNDER = 9.5 * DEG;
/** How far one may stand over the other in the picture (of the 38 degrees it is high): farther apart, the camera goes back. */
const OVER = 19 * DEG;
/** The camera's bearing off the line of the two: least and most. */
const SIDE = [16 * DEG, 62 * DEG] as const;

/** How far off the animal it stands (m): the bigger one whole behind it, but never so far that a small animal can't be made out (a toad before a pelican). */
export function huntDistance(prey: number, hunter: number): number {
    return Math.min(Math.max(prey * 4.2, Math.min(hunter * 2.4, prey * 9), 0.35) + Math.min(0.7, prey * 3 + 0.15), 40);
}

/** A place to film the two from: which side of their line, how much wider of it than `huntBearing`, how far down it looks, and what that costs beside the first. */
export type HuntAngle = {side: 1 | -1; wide: number; polar: number; dear: number; /** The last resort: from aside, as far back as both fit in the width. */ aside?: true; /** Down into the water: never lower. */ steep?: true};

/** The places, best first. `under`: the animal is under water, so it is looked down at: from low over it the water only mirrors the sky. */
export function huntAngles(under = false): HuntAngle[] {
    const out: HuntAngle[] = [];
    for (const [wide, polar] of [[0, HUNT_POLAR], [22 * DEG, HUNT_POLAR], [0, 58 * DEG], [45 * DEG, HUNT_POLAR], [30 * DEG, 52 * DEG], [75 * DEG, 66 * DEG]] as const)
        for (const side of [1, -1] as const) out.push({side, wide, polar, dear: 0.6 * wide + 0.8 * (HUNT_POLAR - polar)});
    for (const side of [1, -1] as const) out.push({side, wide: 60 * DEG, polar: 70 * DEG, dear: 1, aside: true});
    if (under) for (const angle of out) [angle.polar, angle.steep] = [Math.min(angle.polar, 44 * DEG), true];
    return out;
}

/** The camera's bearing from the animal, at that place. */
export function huntAzimuth(angle: HuntAngle, prey: HuntPoint, hunter: HuntPoint, distance: number): number {
    if (angle.aside) return Math.atan2(prey.x - hunter.x, prey.z - hunter.z) + angle.side * angle.wide;
    return huntBearing(prey, hunter, distance, angle.side) + angle.side * angle.wide;
}

/** What is asked for on a body: its middle, its head's height, low down and either side; `slack`: the metres in front of each that are its own. */
export function huntPoints(at: HuntPoint, body: {D: number; height: number}): Array<HuntPoint & {slack: number}> {
    const slack = body.D * 0.6 + 0.05, up = body.height * 0.35, wide = body.D * 0.25;
    return [
        {...at, slack},
        {x: at.x, y: at.y + up, z: at.z, slack},
        {x: at.x + wide, y: at.y, z: at.z, slack},
        {x: at.x - wide, y: at.y, z: at.z, slack}
    ];
}

/** How far down it looks from there: less, up to level with the animal, the more its hunter is over it (a hawk), or that would be out at the top. */
export function huntPolar(angle: HuntAngle, prey: HuntPoint, hunter: HuntPoint, distance: number): number {
    if (angle.steep) return angle.polar;
    const over = Math.atan2(hunter.y - prey.y, Math.hypot(hunter.x - prey.x, hunter.z - prey.z) + distance);
    return Math.min(angle.polar + Math.max(0, over) * 1.3, Math.max(angle.polar, 88 * DEG));
}

/** How far off the picture's middle that is (radians). */
export function huntAside(view: HuntView, eye: HuntPoint, at: HuntPoint): number {
    const a = {x: view.target.x - eye.x, y: view.target.y - eye.y, z: view.target.z - eye.z}, b = {x: at.x - eye.x, y: at.y - eye.y, z: at.z - eye.z};
    const long = Math.hypot(a.x, a.y, a.z) * Math.hypot(b.x, b.y, b.z);
    return long > 0 ? Math.acos(Math.min(Math.max((a.x * b.x + a.y * b.y + a.z * b.z) / long, -1), 1)) : 0;
}

/** Whether that is in the picture's width there (its middle, a little in from the side). */
export function huntInside(view: HuntView, eye: HuntPoint, at: HuntPoint): boolean {
    const middle = Math.atan2(view.target.x - eye.x, view.target.z - eye.z);
    return Math.abs(wrap(Math.atan2(at.x - eye.x, at.z - eye.z) - middle)) < 14 * DEG;
}

/** What it costs that the animal, and its hunter, can't be seen from there (`sightOf`: one more than the points is no place for a camera). */
export function huntHidden(prey: number, preyOf: number, hunter: number, hunterOf: number): number {
    return prey > preyOf ? 12 : (4 * prey) / Math.max(preyOf, 1) + (1.6 * Math.min(hunter, hunterOf)) / Math.max(hunterOf, 1);
}

/** Farther back where the one is well over the other (a bird up, a hawk down on it) or, from aside, well beside it, so both stay in; at most three times as far. */
export function huntBack(distance: number, prey: HuntPoint, hunter: HuntPoint, polar: number, azimuth: number, ground: (x: number, z: number) => number, aside = false): number {
    const beside = (eye: HuntPoint) => Math.abs(wrap(Math.atan2(prey.x - eye.x, prey.z - eye.z) - Math.atan2(hunter.x - eye.x, hunter.z - eye.z)));
    const tilt = (eye: HuntPoint, p: HuntPoint) => Math.atan2(p.y - eye.y, Math.hypot(p.x - eye.x, p.z - eye.z));
    // (One that is well away already is no reason to go: the animal stays to be seen.)
    if (Math.hypot(prey.x - hunter.x, prey.z - hunter.z) > Math.max(distance * 6, 25)) return distance;
    let d = distance;
    for (; d < distance * (aside ? 3 : 2.5); d *= 1.12) {
        const eye = huntEye(prey, d, polar, azimuth, ground);
        if (Math.abs(tilt(eye, hunter) - tilt(eye, prey)) <= OVER && (!aside || beside(eye) <= 21 * DEG)) break;
    }
    return d;
}

const wrap = (v: number) => Math.atan2(Math.sin(v), Math.cos(v));

/** The bearing (the camera's, from the animal) that has both well apart in the picture; `side`: which side of their line. */
export function huntBearing(prey: HuntPoint, hunter: HuntPoint, distance: number, side: 1 | -1): number {
    const line = Math.atan2(prey.x - hunter.x, prey.z - hunter.z);
    const gap = Math.hypot(prey.x - hunter.x, prey.z - hunter.z);
    let off: number = SIDE[0];
    for (; off < SIDE[1]; off += 2 * DEG) if (Math.atan2(gap * Math.sin(off), distance + gap * Math.cos(off)) >= APART) break;
    return line + side * off;
}

/** Where the camera is: that far off the animal, and never nearer the ground than the scene lets it (a quarter of its distance: it would lift it, and turn the view). */
export function huntEye(prey: HuntPoint, distance: number, polar: number, azimuth: number, ground: (x: number, z: number) => number): HuntPoint {
    const x = prey.x + distance * Math.sin(polar) * Math.sin(azimuth), z = prey.z + distance * Math.sin(polar) * Math.cos(azimuth);
    return {x, y: Math.max(prey.y + distance * Math.cos(polar), Math.max(ground(x, z), 0) + Math.min(distance * 0.26, 1.25)), z};
}

/** The view from there: the animal and its hunter either side of the middle; one far off or far aside never pushes the animal out. `floor`: the ground it is on. */
export function huntView(prey: HuntPoint, hunter: HuntPoint, eye: HuntPoint, floor: number, aside = false): HuntView {
    const distance = Math.hypot(eye.x - prey.x, eye.y - prey.y, eye.z - prey.z);
    const to = (p: HuntPoint) => {
        const x = p.x - eye.x, y = p.y - eye.y, z = p.z - eye.z;
        return {yaw: Math.atan2(x, z), tilt: Math.atan2(y, Math.hypot(x, z))};
    };
    const a = to(prey), b = to(hunter);
    const half = (v: number, most: number) => Math.min(Math.max(v / 2, -most), most);
    const yaw = a.yaw + half(wrap(b.yaw - a.yaw), aside ? ASIDE_FAR : ASIDE);
    const tilt = Math.min(a.tilt + Math.min(Math.max((b.tilt - a.tilt) / 2, -ASIDE), UNDER), 1.2);
    // (Never a target under the ground the animal is on: the scene would lift it, and turn the view.)
    const down = -Math.sin(tilt);
    const reach = down > 1e-3 ? Math.min(distance, Math.max((eye.y - floor) / down, distance * 0.4)) : distance;
    const target = {x: eye.x + Math.sin(yaw) * Math.cos(tilt) * reach, y: eye.y + Math.sin(tilt) * reach, z: eye.z + Math.cos(yaw) * Math.cos(tilt) * reach};
    return {target, distance: reach, polar: Math.acos(Math.min(Math.max((eye.y - target.y) / reach, -1), 1)), azimuth: Math.atan2(eye.x - target.x, eye.z - target.z)};
}

/** The film's moment with a hunter in it (play ms): where the two are nearest while the animal is on its way (or at all, when it stays). Null: no hunter. */
export function huntMoment(plan: Pick<OrderReplayPlan, "cut" | "duration" | "subject" | "hunter">): number | null {
    const {hunter, subject} = plan;
    if (!hunter || !subject.poses.length) return null;
    const all: Array<{at: number; gap: number; goes: boolean}> = [];
    for (let at = 200; at <= plan.duration - 500; at += 100) {
        const p = drawnPoseAt(plan, subject, at), h = drawnPoseAt(plan, hunter, at);
        if (p && h) all.push({at, gap: Math.hypot(p.x - h.x, p.y - h.y, p.z - h.z), goes: p.speed > 0.15});
    }
    if (!all.length) return Math.min(200, plan.duration);
    const going = all.filter((m) => m.goes);
    const from = going.length >= 5 ? going : all;
    const least = Math.min(...from.map((m) => m.gap));
    // (The first time it is about as near as it gets.)
    return from.find((m) => m.gap <= least * 1.15 + 0.1)!.at;
}

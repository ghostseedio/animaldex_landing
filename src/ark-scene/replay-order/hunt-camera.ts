/**
 * The camera of an order's film with a hunter in it (owner 2026-12-26: "it shows the predator in the video"): both of them in one picture.
 * It goes ahead of the animal, a little to its side, and looks back past it: the animal in front, coming on, its hunter behind it. Pure: from
 * where the two are and how big they are; the player eases it and keeps it clear of trunks and hills (`entry.ts`).
 */

import {drawnPoseAt, type OrderReplayPlan} from "@/ark-scene/replay-order/plan";

export type HuntPoint = {x: number; y: number; z: number};
/** The land they are on (m): what a camera stands over (the ground, or the water on it), and the soil itself, where grass grows. */
export type HuntGround = {floor: (x: number, z: number) => number; soil: (x: number, z: number) => number};
export type HuntView = {target: HuntPoint; distance: number; polar: number; azimuth: number};

const DEG = Math.PI / 180;
/** How far down it looks at the animal (the polar angle): low enough to see faces, high enough that the hunter stands over it in the picture. */
export const HUNT_POLAR = 75 * DEG;
/**
 * The scene's own lens (degrees, top to bottom); the longest one, that brings a hunter 20 m off near; and the widest: right in front of a crane fly the
 * heron over it is whole in the picture, and from farther off the fly would be a speck.
 */
export const HUNT_LENS = 38;
const LENS_LONG = 7;
const LENS_WIDE = 74;
/** The animal alone is never looked at through a longer one than this. */
const LENS_ALONE = 15;
/** Both are in the picture while the hunter is this near the animal (m: the distance at which it is told of), and from there on it goes back to the animal alone. */
export const HUNT_NEAR = 20;
const HUNT_GONE = 27;
/**
 * The part of the picture the two stand in (-1 to 1, of its width and its height): some room at the sides, the names over their heads, the player's bar at its foot.
 * `climbs`: its top while the animal is the higher one: on its way up it is always a little ahead of the camera.
 */
const ROOM = {side: 0.82, top: 0.8, climbs: 0.62, foot: -0.42};
/** How high in the picture either is to be at least where that can be had, and the most of it the animal itself may take. */
const SEEN = 0.13;
const FILLS = 0.3;
/** The animal alone (its hunter far off): so high in the picture. */
const ALONE = 0.2;
/** The camera's bearing off the line of the two: least and most. */
const SIDE = [7 * DEG, 62 * DEG] as const;

/** Its size: how long and how high it is (m). */
export type HuntBody = {D: number; height: number};

/** How big it looks, whichever way it is long: its height, or a good part of its length (an otter, a fish). */
const looks = (body: HuntBody) => Math.max(body.height, body.D * 0.45);

/** How far off the animal it stands when that is alone in the picture (m). */
export function huntDistance(prey: number, hunter: number): number {
    return Math.min(Math.max(prey * 4.2, Math.min(hunter * 2.4, prey * 9), 0.35) + Math.min(0.7, prey * 3 + 0.15), 40);
}

/** Whether both are to be in the picture (1), the animal alone (0), or on the way from the one to the other: by how far apart they are. */
export function huntTogether(prey: HuntPoint, hunter: HuntPoint): number {
    const k = Math.min(Math.max((HUNT_GONE - Math.hypot(prey.x - hunter.x, prey.y - hunter.y, prey.z - hunter.z)) / (HUNT_GONE - HUNT_NEAR), 0), 1);
    return k * k * (3 - 2 * k);
}

/** A place to film the two from: which side of their line, how much wider of it than `huntBearing`, how far down it looks, and what that costs beside the first. */
export type HuntAngle = {side: 1 | -1; wide: number; polar: number; dear: number; /** That share of its best distance: something stands in the way from there (a stem in front of a fly's own bird is stepped back from). */ share?: number; /** Down into the water: never lower. */ steep?: true; /** Under the sea with the animal, level with it: from over it the sea's surface hides a fish. */ dive?: true};

/** The places, best first. `under`: the animal is under water: in a lake it is looked down at (from low over it the water only mirrors the sky), in the sea the camera is under it too. */
export function huntAngles(under: "fresh" | "sea" | null = null): HuntAngle[] {
    const out: HuntAngle[] = [];
    for (const [wide, polar, share] of [[0, HUNT_POLAR, 1], [14 * DEG, HUNT_POLAR, 1], [0, 62 * DEG, 1], [0, HUNT_POLAR, 0.5], [30 * DEG, HUNT_POLAR, 1], [0, 82 * DEG, 1], [20 * DEG, 58 * DEG, 0.7], [50 * DEG, HUNT_POLAR, 0.7], [40 * DEG, 52 * DEG, 1], [75 * DEG, 66 * DEG, 0.6], [0, HUNT_POLAR, 2.2], [14 * DEG, 68 * DEG, 4], [0, HUNT_POLAR, 8]] as const)
        for (const side of [1, -1] as const) out.push({side, wide, polar, dear: 0.6 * wide + 0.8 * Math.abs(HUNT_POLAR - polar) + (share < 1 ? 0.5 * (1 - share) : 0.3 * Math.log(share)), ...(share !== 1 ? {share} : {})});
    if (under === "sea") return out.filter((angle) => angle.polar === HUNT_POLAR).map((angle) => ({...angle, polar: 92 * DEG, dive: true}));
    if (under) for (const angle of out) [angle.polar, angle.steep] = [Math.min(angle.polar, 44 * DEG), true];
    return out;
}

/** The camera's bearing from the animal, at that place. */
export function huntAzimuth(angle: HuntAngle, prey: HuntPoint, hunter: HuntPoint, distance: number, a: HuntBody, b: HuntBody): number {
    return huntBearing(prey, hunter, distance, angle.side, a, b) + angle.side * angle.wide;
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

/** Farther back it stays at a person's eye over the animal (m), not higher and higher: looking down on the two, they are apart in the picture. */
const EYE = 1.3;

/** How far down it looks from there: less, up to level with the animal, the more its hunter is over it (a hawk), or that would be out at the top. */
export function huntPolar(angle: HuntAngle, prey: HuntPoint, hunter: HuntPoint, distance: number): number {
    if (angle.steep || angle.dive) return angle.polar;
    const over = Math.atan2(hunter.y - prey.y, Math.hypot(hunter.x - prey.x, hunter.z - prey.z) + distance);
    const polar = angle.polar < HUNT_POLAR ? angle.polar : Math.max(angle.polar, Math.acos(Math.min(EYE / distance, 1)));
    return Math.min(polar + Math.max(0, over) * 1.3, Math.max(polar, 88 * DEG));
}

/** How far past the animal, toward its hunter, the leaves dissolve (m): the bush it hides in, from inside of which there would be nothing else to see. */
export function huntCover(prey: HuntPoint, hunter: HuntPoint): number {
    return Math.min(1.5, Math.hypot(prey.x - hunter.x, prey.y - hunter.y, prey.z - hunter.z) * 0.5);
}

/** How far off the picture's middle that is (radians). */
export function huntAside(view: HuntView, eye: HuntPoint, at: HuntPoint): number {
    const a = {x: view.target.x - eye.x, y: view.target.y - eye.y, z: view.target.z - eye.z}, b = {x: at.x - eye.x, y: at.y - eye.y, z: at.z - eye.z};
    const long = Math.hypot(a.x, a.y, a.z) * Math.hypot(b.x, b.y, b.z);
    return long > 0 ? Math.acos(Math.min(Math.max((a.x * b.x + a.y * b.y + a.z * b.z) / long, -1), 1)) : 0;
}

/**
 * What it costs that the animal, and its hunter, can't be seen from there (`sightOf`: one more than the points is no place for a camera).
 * `over` (huntFrame): its hunter out of the picture, worse than behind a leaf in it.
 */
export function huntHidden(prey: number, preyOf: number, hunter: number, hunterOf: number, over = 0): number {
    return prey > preyOf ? 12 : (4 * prey) / Math.max(preyOf, 1) + (3 * Math.min(hunter, hunterOf)) / Math.max(hunterOf, 1) + 5 * Math.min(over * 4, 1);
}

const wrap = (v: number) => Math.atan2(Math.sin(v), Math.cos(v));

/** The bearing (the camera's, from the animal) that has the two side by side, neither in front of the other; `side`: which side of their line. */
export function huntBearing(prey: HuntPoint, hunter: HuntPoint, distance: number, side: 1 | -1, a: HuntBody, b: HuntBody): number {
    const line = Math.atan2(prey.x - hunter.x, prey.z - hunter.z);
    const gap = Math.hypot(prey.x - hunter.x, prey.z - hunter.z);
    let off: number = SIDE[0];
    for (; off < SIDE[1]; off += 1.5 * DEG) {
        const x = gap * Math.sin(off), z = distance + gap * Math.cos(off);
        if (Math.atan2(x, z) >= Math.atan2(a.D * 0.45, distance) + Math.atan2(b.D * 0.45, Math.hypot(x, z))) break;
    }
    return line + side * off;
}

/** Where the camera is: that far off the animal, and never nearer the ground than the scene lets it (a quarter of its distance: it would lift it, and turn the view). */
export function huntEye(prey: HuntPoint, distance: number, polar: number, azimuth: number, ground: HuntGround, dive = false): HuntPoint {
    const x = prey.x + distance * Math.sin(polar) * Math.sin(azimuth), z = prey.z + distance * Math.sin(polar) * Math.cos(azimuth);
    // (Under the sea: over its floor as far as the scene keeps a diver, and so far under the surface that it stays one.)
    if (dive) return {x, y: Math.min(Math.max(prey.y + distance * Math.cos(polar), ground.floor(x, z) + 0.52), -0.22), z};
    return {x, y: Math.max(prey.y + distance * Math.cos(polar), Math.max(ground.floor(x, z), 0) + Math.min(Math.max(distance * 0.26, 0.035), 1.25)), z};
}

/** How tall the grass stands (m), how much of it one still sees through, and what is left of a hunter behind more (it may be bare ground). */
const GRASS = 0.35;
const GRASS_CLEAR = 1.8;
const GRASS_BEHIND = 0.15;

/**
 * How much of a hunter that far off can be made out over the grass, from there (1: all of it): a camera a hand over the ground looks at it through
 * metres of blades, and one at a knee's height over them; a bird overhead is clear of them from anywhere.
 */
export function huntClear(eye: HuntPoint, hunter: HuntPoint, height: number, ground: HuntGround): number {
    const from = eye.y - ground.soil(eye.x, eye.z), to = hunter.y + height * 0.25 - ground.soil(hunter.x, hunter.z);
    const low = Math.min(from, to), high = Math.max(from, to);
    if (low >= GRASS) return 1;
    const part = high <= GRASS ? 1 : (GRASS - low) / (high - low);
    return GRASS_BEHIND + (1 - GRASS_BEHIND) * Math.exp((-part * Math.hypot(eye.x - hunter.x, eye.z - hunter.z)) / GRASS_CLEAR);
}

/** Where to look from there and with what lens, so the two are in it: `seen`, how high the smaller-looking one is in the picture; `over`: how much wider they stand than any lens it has. */
export type HuntFrame = {yaw: number; tilt: number; lens: number; seen: number; over: number};

/**
 * The picture from there: the two as boxes (their length and height, as far off as they are), the least part of it that holds both with room round them,
 * and the lens that shows just that. `together` (`huntTogether`): less than 1, the hunter's box counts for less; 0, the animal alone, in the middle.
 * The animal itself is in it whatever happens to its hunter. `aspect`: the picture's width over its height. `clear`: `huntClear`. `held`: through that lens (degrees), whatever it wants.
 */
export function huntFrame(eye: HuntPoint, prey: HuntPoint, hunter: HuntPoint, a: HuntBody, b: HuntBody, together: number, aspect: number, clear = 1, held?: number): HuntFrame {
    const box = (p: HuntPoint, body: HuntBody) => {
        const x = p.x - eye.x, y = p.y - eye.y, z = p.z - eye.z, flat = Math.hypot(x, z), away = Math.max(Math.hypot(flat, y), 1e-3);
        return {yaw: Math.atan2(x, z), tilt: Math.atan2(y, flat), wide: Math.atan2(body.D * 0.45, away), tall: Math.atan2(body.height * 0.55, away), looks: 2 * Math.atan2(looks(body) / 2, away)};
    };
    const p = box(prey, a), h = box(hunter, b);
    const at = wrap(h.yaw - p.yaw);
    const to = (own: number, both: number) => own + (both - own) * together;
    const left = to(-p.wide, Math.min(-p.wide, at - h.wide)), right = to(p.wide, Math.max(p.wide, at + h.wide));
    const foot = to(p.tilt - p.tall, Math.min(p.tilt - p.tall, h.tilt - h.tall)), top = to(p.tilt + p.tall, Math.max(p.tilt + p.tall, h.tilt + h.tall));
    const across = 2 * Math.atan(Math.tan(Math.min((right - left) / 2 / ROOM.side, 1.4)) / aspect), roof = p.tilt + p.tall > h.tilt + h.tall ? to(ROOM.top, ROOM.climbs) : ROOM.top, down = ((top - foot) * 2) / (roof - ROOM.foot);
    const least = p.looks / to(ALONE, FILLS), most = to(HUNT_LENS, LENS_WIDE) * DEG;
    const wants = Math.max(across, down, least);
    const lens = held !== undefined ? held * DEG : Math.min(Math.max(wants, to(LENS_ALONE, LENS_LONG) * DEG), most);
    // (More than fits: the animal stays in, its hunter as far as it can.)
    const halfWide = Math.atan(Math.tan(lens / 2) * aspect) * ROOM.side;
    const keep = (middle: number, from: number, till: number) => (from > till ? (from + till) / 2 : Math.min(Math.max(middle, from), till));
    const yaw = p.yaw + keep((left + right) / 2, p.wide - halfWide, halfWide - p.wide);
    const lift = (to(0, roof + ROOM.foot) / 2) * (lens / 2);
    const tilt = keep((foot + top) / 2 - lift, p.tilt + p.tall - (roof * lens) / 2, p.tilt - p.tall - (ROOM.foot * lens) / 2);
    return {yaw, tilt: Math.min(tilt, 1.2), lens: lens / DEG, seen: Math.min(p.looks, together > 0.5 ? h.looks * clear : Infinity) / lens, over: Math.max(wants / most - 1, 0)};
}

/** As near as it ever goes to an animal that long (m): a bug that is to be seen beside its bird is filmed from a hand off. */
export const huntNearest = (D: number): number => Math.max(D * 2.6, 0.1);

/** How far off the animal to stand at that place: the nearest from which both are in the picture and the smaller-looking one is as big as it gets (or big enough). */
export function huntAway(angle: HuntAngle, prey: HuntPoint, hunter: HuntPoint, a: HuntBody, b: HuntBody, ground: HuntGround, aspect: number): {distance: number; seen: number; over: number} {
    const alone = huntDistance(a.D, b.D), together = huntTogether(prey, hunter);
    const gap = Math.hypot(prey.x - hunter.x, prey.y - hunter.y, prey.z - hunter.z);
    if (!(together > 0)) return {distance: alone, seen: ALONE, over: 0};
    let best = {distance: alone, seen: 0, over: Infinity}, worth = -Infinity;
    const from = (d: number) => {
        const eye = huntEye(prey, d, huntPolar(angle, prey, hunter, d), huntAzimuth(angle, prey, hunter, d, a, b), ground, angle.dive);
        return huntFrame(eye, prey, hunter, a, b, 1, aspect, angle.dive ? 1 : huntClear(eye, hunter, b.height, ground));
    };
    const farthest = Math.max(Math.min(gap * 1.8 + b.D * 4, 30), alone);
    for (let d = huntNearest(a.D); d <= farthest; d *= 1.15) {
        const f = from(d);
        const v = Math.sqrt(Math.min(f.seen / SEEN, 1)) - 1.5 * f.over;
        // (Farther off only for what can be seen of it: nearer, less stands between.)
        if (v > worth + 0.04) [worth, best] = [v, {distance: d, seen: f.seen, over: f.over}];
    }
    if (angle.share) {
        const distance = Math.min(Math.max(best.distance * angle.share, huntNearest(a.D)), farthest), f = from(distance);
        best = {distance, seen: f.seen, over: f.over};
    }
    return {...best, distance: alone + (best.distance - alone) * together};
}

/** The view from there, looking that way. `floor`: the ground the animal is on. */
export function huntView(prey: HuntPoint, eye: HuntPoint, floor: number, {yaw, tilt}: Pick<HuntFrame, "yaw" | "tilt">): HuntView {
    const distance = Math.hypot(eye.x - prey.x, eye.y - prey.y, eye.z - prey.z);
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

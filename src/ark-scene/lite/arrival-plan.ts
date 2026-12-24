/**
 * Lane ARRIVAL-SCENE, Ark Lite: how one animal comes in on Lite's small stage (`arrival-stage.ts`), as numbers only.
 *
 * Lite has no world, so there is no real place to come to and nobody else is drawn; the animal is its own model with its
 * own movement: over the ground at its walk's (or its next gait's) own pace, so its feet stay planted; down through the air
 * with its own wing beat and landing; through the water at its cruise for its size. It ends as it really is now: awake, or
 * lying down to sleep. A snail or a slug has no rig and needs none: it glides on its foot. A kind with no movement of its own to
 * show (no rig, no swim style, no creep) has no plan: Lite stays as it is.
 *
 * Lengths are the model's own (its body about 1 long), times seconds from its start.
 */

import {ARRIVAL_LIE_SECONDS, arrivalLiePhase} from "@/ark-scene/arrival-wait";
import type {SwimStyle} from "@/ark-scene/locomotion/styles";
import {swimPaces} from "@/ark-scene/locomotion/swim";

export type StageClip = {seconds: number; ground_speed?: number; rise_h?: number};
export type StageClips = Readonly<Record<string, StageClip>>;

export type LiteArrivalIn = {
    /** Its rig's clips; null: it has no rig. */
    clips: StageClips | null;
    /** Its wings carry it (its rig's flight is approved, and it is a flyer). */
    flies: boolean;
    /** Lives in the water, and how it swims there. */
    swims: boolean;
    style: SwimStyle | null;
    /** Glides over the ground on its foot, no legs (a snail, a slug): its true pace, m/s. */
    creep?: number | null;
    /** Its true length (m), for a swimmer's or a creeper's pace. */
    metres: number;
    /** Its model's height. */
    height: number;
    /** From its place to just out of the picture, along its way in. */
    out: number;
    /** Asleep now on the Ark. */
    asleep: boolean;
};

/** One clip playing: `phase` 0..1 of its cycle. */
export type StagePlay = {name: string; phase: number; weight: number};
export type StagePose = {
    /** How far it still has to go, and how high it is over its place. */
    left: number;
    up: number;
    /** Its pace now (its lengths a second) and how far it has come, for a swimmer's tail beat. */
    pace: number;
    come: number;
    /** Two at most, the first the one it is leaving; empty with no rig. */
    plays: StagePlay[];
};
export type LiteArrival = {
    way: "ground" | "air" | "water";
    /** When it has stopped (its name comes up), and when it has settled as it really is. */
    stopAt: number;
    doneAt: number;
    pose: (t: number) => StagePose;
};

/** The longest it takes to come in; one slower than that walks the last stretch, already in the picture. */
export const LITE_ARRIVAL_MOST = 4.2;
const BRAKE = 0.5;
const FADE = 0.3;
const GAITS = ["walk", "hop", "slither", "crawl", "trot", "run"] as const;

const clamp = (v: number, a: number, b: number) => Math.min(Math.max(v, a), b);
const ease = (u: number) => u * u * (3 - 2 * u);
const wrap = (u: number) => u - Math.floor(u);

/** At a steady pace, then braking to a stop over the last `brake` seconds: how far it has come at `t`, and its pace. */
function run(distance: number, pace: number, brake: number) {
    const steady = Math.max(distance - (pace * brake) / 2, 0) / pace;
    const total = steady + brake;
    const at = (t: number) => {
        if (t >= total) return {come: distance, pace: 0};
        if (t <= steady) return {come: pace * Math.max(t, 0), pace};
        const b = t - steady;
        return {come: pace * steady + pace * b - (pace * b * b) / (2 * brake), pace: pace * (1 - b / brake)};
    };
    return {total, at};
}

const first = (clips: StageClips, names: readonly string[]) => names.find((name) => clips[name]) ?? null;

/** What it does once it is there: stands a moment, then as it really is. Returns the clips playing `t` s after it stopped. */
function afterwards(clips: StageClips, asleep: boolean): {done: number; plays: (t: number) => StagePlay[]} {
    const idle = first(clips, ["idle", "perch", "scan"]);
    const sleep = asleep ? first(clips, ["sleep_one_leg", "sleep_tuck", "sleep_curl", "sleep", "lie"]) : null;
    const loop = (name: string, t: number, weight: number): StagePlay => ({name, phase: wrap(t / Math.max(clips[name].seconds, 0.1)), weight});
    if (!idle) return {done: 0, plays: () => []};
    if (!sleep) return {done: 0.6, plays: (t) => [loop(idle, t, 1)]};
    const stand = 1.5;
    const down = clips.lie_down && sleep !== "sleep_one_leg" ? Math.max(clips.lie_down.seconds, ARRIVAL_LIE_SECONDS) : 0;
    // (No way down of its own: a slow blend into its sleep.)
    const settle = down ? 0.6 : 1.2;
    return {
        done: stand + down + settle,
        plays: (t) => {
            if (t < stand) return [loop(idle, t, 1)];
            const since = t - stand;
            if (down && since < down) {
                const w = clamp(since / FADE, 0, 1);
                return [...(w < 1 ? [loop(idle, t, 1 - w)] : []), {name: "lie_down", phase: clamp(arrivalLiePhase(0, since, clips.lie_down.seconds), 0, 0.999), weight: w}];
            }
            const asleepFor = since - down;
            const w = ease(clamp(asleepFor / settle, 0, 1));
            const leaving = down ? {name: "lie_down", phase: 0.999, weight: 1 - w} : loop(idle, t, 1 - w);
            return [...(w < 1 ? [leaving] : []), loop(sleep, asleepFor, w)];
        }
    };
}

/**
 * Lite's stage for an order (`order-watch.ts`): the animal already there, as it really is, no way in. Its idle (or its
 * sleep); a swimmer holds in the water.
 */
export function liteStanding(input: LiteArrivalIn): LiteArrival {
    const clips = input.clips;
    const still = clips ? first(clips, input.asleep ? ["sleep", "sleep_curl", "sleep_tuck", "lie", "idle"] : ["idle", "perch", "scan"]) : null;
    return {
        way: input.swims ? "water" : "ground",
        stopAt: 0,
        doneAt: 0,
        pose: (t) => ({left: 0, up: 0, pace: 0, come: 0, plays: still ? [{name: still, phase: wrap(t / Math.max(clips![still].seconds, 0.1)), weight: 1}] : []})
    };
}

export function liteArrival(input: LiteArrivalIn): LiteArrival | null {
    const {clips, out, height} = input;
    if (input.swims) return waterWay(input);
    if (!clips) return input.creep ? glideWay(input.creep / input.metres, out) : null;
    const after = afterwards(clips, input.asleep);
    if (input.flies && clips.flap && clips.land) {
        // Down on its own wing beat, slowing, to where its landing takes over (that clip comes down the last of it itself).
        const flight = 1.5;
        const land = clips.land.seconds;
        const over = (clips.land.rise_h ?? 1.2) * height;
        const stop = flight + land;
        return {
            way: "air",
            stopAt: stop,
            doneAt: stop + after.done,
            pose: (t) => {
                const u = clamp(t / flight, 0, 1);
                const left = out * (1 - u) ** 2;
                const up = over * (1 + 0.4 * (1 - u) ** 1.5);
                const beat = {name: "flap", phase: wrap(t / Math.max(clips.flap.seconds, 0.12)), weight: 1};
                const base = {left, up, pace: (2 * out * (1 - u)) / flight, come: out - left};
                if (t < flight) return {...base, plays: [beat]};
                const since = t - flight;
                if (since < land) {
                    const w = clamp(since / 0.2, 0, 1);
                    return {...base, up: over * (1 - w), plays: [...(w < 1 ? [{...beat, weight: 1 - w}] : []), {name: "land", phase: clamp(since / land, 0, 0.999), weight: w}]};
                }
                const w = clamp((since - land) / FADE, 0, 1);
                return {...base, up: 0, plays: [...(w < 1 ? [{name: "land", phase: 0.999, weight: 1 - w}] : []), ...after.plays(since - land).map((play) => ({...play, weight: play.weight * w}))]};
            }
        };
    }
    // On the ground: the first of its gaits, slowest first, that is quick enough; else its quickest, for the last stretch only.
    const gaits = GAITS.filter((name) => (clips[name]?.ground_speed ?? 0) > 0).sort((a, b) => clips[a].ground_speed! - clips[b].ground_speed!);
    if (!gaits.length) return null;
    const name = gaits.find((one) => out / clips[one].ground_speed! <= LITE_ARRIVAL_MOST) ?? gaits[gaits.length - 1];
    const gait = clips[name];
    const pace = gait.ground_speed!;
    const far = Math.min(out, pace * LITE_ARRIVAL_MOST);
    const way = run(far, pace, BRAKE);
    return {
        way: "ground",
        stopAt: way.total,
        doneAt: way.total + after.done,
        pose: (t) => {
            const {come, pace: now} = way.at(t);
            // (By the distance covered: its feet stay where they are put down.)
            const step = {name: name as string, phase: wrap(come / (pace * gait.seconds)), weight: 1};
            const w = clamp((t - (way.total - FADE)) / FADE, 0, 1);
            const plays = w <= 0 ? [step] : [...(w < 1 ? [{...step, weight: 1 - w}] : []), ...after.plays(Math.max(t - way.total, 0)).map((play) => ({...play, weight: play.weight * w}))];
            return {left: far - come, up: 0, pace: now, come, plays};
        }
    };
}

/** A snail's or a slug's: already in the picture, the last stretch only at its own slow pace, its body as it is. */
function glideWay(pace: number, out: number): LiteArrival {
    const far = Math.min(out, pace * LITE_ARRIVAL_MOST);
    const way = run(far, pace, BRAKE);
    return {
        way: "ground",
        stopAt: way.total,
        doneAt: way.total,
        pose: (t) => {
            const {come, pace: now} = way.at(t);
            return {left: far - come, up: 0, pace: now, come, plays: []};
        }
    };
}

/** How much of its way in a first meeting shows (s): about as long as the photo takes to lift off it, and a step more. */
export const LITE_MEETING_LAST = 1.4;

/**
 * A first meeting (the photo lifts and the animal is there): already in the picture, only its last steps or strokes to go, never
 * an empty place. On its feet if it has any use for them: a bird's model is painted with its wings folded, and close up an
 * open wing is a smear. With no way of going, it stands there.
 */
export function liteMeeting(input: LiteArrivalIn): LiteArrival {
    const way = liteArrival({...input, flies: false});
    if (!way) return liteStanding(input);
    const skip = Math.max(way.stopAt - LITE_MEETING_LAST, 0);
    return {way: way.way, stopAt: way.stopAt - skip, doneAt: way.doneAt - skip, pose: (t) => way.pose(t + skip)};
}

function waterWay(input: LiteArrivalIn): LiteArrival | null {
    const {clips, style, out, metres} = input;
    const swim = clips ? first(clips, ["swim", "paddle"]) : null;
    if (!swim && !style) return null;
    // Its cruise for its size, never crossing the picture quicker than can be watched.
    const cruise = style ? swimPaces(metres, style).cruiseBLs : clips![swim!].ground_speed || 1;
    const pace = clamp(cruise, 0.25, out / 1.8);
    const far = Math.min(out, pace * LITE_ARRIVAL_MOST);
    const way = run(far, pace, 1);
    const seconds = swim ? Math.max(clips![swim].seconds, 0.2) : 1;
    return {
        way: "water",
        stopAt: way.total,
        doneAt: way.total + 0.6,
        pose: (t) => {
            const {come, pace: now} = way.at(t);
            const left = far - come;
            // (In on a slight rise, then holding its place with the least drift.)
            const still = Math.max(t - way.total, 0);
            const up = -0.12 * out * ease(clamp(left / far, 0, 1)) + 0.02 * Math.sin(still * 1.1) * clamp(still, 0, 1);
            return {left, up, pace: now, come, plays: swim ? [{name: swim, phase: wrap(come / Math.max((clips![swim].ground_speed || pace) * seconds, 0.05) + (still * 0.3) / seconds), weight: 1}] : []};
        }
    };
}

/** The clip's two rows and the share between them at a phase (its rows: its frames plus the closing one), as `clipRows`. */
export function stageRows(clip: {row: number; rows: number}, phase: number): [number, number, number] {
    const at = clamp(phase, 0, 1) * (clip.rows - 1);
    const a = Math.min(Math.floor(at), clip.rows - 1);
    return [clip.row + a, clip.row + Math.min(a + 1, clip.rows - 1), at - a];
}

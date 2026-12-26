/**
 * Order replays (contract Talk v2.2; the owner, 2026-12-26: "make it an actual frame from the video"): the film's own picture for
 * the card in the chat. Opened with `?frame=1` the page goes to the film's turning moment, draws it, tells the host
 * `replay:frame` {ms, image} and stands still with no controls; `replay:play` then plays the film from its start, with the
 * controls as always. Pure (no DOM, no scene), so the order of things is tested on its own.
 */

import {huntMoment} from "@/ark-scene/replay-order/hunt-camera";
import type {OrderReplayPlan} from "@/ark-scene/replay-order/plan";
import type {ReplayStory} from "@/ark-scene/replay-order/story";

/** The picture is at most this wide (px), and its JPEG quality. */
export const FRAME_WIDTH = 720;
export const FRAME_QUALITY = 0.8;
/** With no key moment: this far into the film. */
export const FRAME_SHARE = 0.4;
/** The scene has drawn this many frames at the moment before it is taken (its poses and the light at rest). */
export const FRAME_SETTLE = 12;
/** ... and this many where its animal is off on a run by then: it stands in its own height a little later. */
export const FRAME_SETTLE_HUNT = 45;
/** The film's own animal is waited for this long (none by then: no picture, never one without it), the others this long. */
export const FRAME_WAIT_MS = {animal: 15_000, others: 2_000, hunter: 9_000} as const;

/**
 * The film's turning moment (play ms): with a hunter in it, where that is nearest behind it (both in the picture); else its first key moment
 * (the host's story names it, else its first marker), else 40% in.
 */
export function turningMoment(plan: Pick<OrderReplayPlan, "duration" | "markers"> & Partial<Pick<OrderReplayPlan, "cut" | "subject" | "hunter">>, story: ReplayStory | null): number {
    const at = (plan.hunter && plan.subject ? huntMoment({...plan, cut: plan.cut ?? null, subject: plan.subject}) : null) ?? story?.moment?.at ?? plan.markers[0]?.at ?? plan.duration * FRAME_SHARE;
    return Math.round(Math.min(Math.max(at, 0), plan.duration));
}

/** The picture's size: the drawn one's shape, at most `FRAME_WIDTH` across, never enlarged. */
export function frameSize(width: number, height: number): {width: number; height: number} {
    const k = Math.min(1, FRAME_WIDTH / Math.max(width, 1));
    return {width: Math.max(1, Math.round(width * k)), height: Math.max(1, Math.round(height * k))};
}

/** Whether pixels (RGBA) are all one colour: nothing was drawn (a lost WebGL context reads as black). */
export function isBlank(pixels: ArrayLike<number>): boolean {
    for (let i = 4; i < pixels.length; i++) if (i % 4 !== 3 && Math.abs(pixels[i] - pixels[i % 4]) > 3) return false;
    return true;
}

export type FilmFrameParts = {
    moment: () => number;
    /** The film stands at this play time: the animals there at once, not walked there. */
    go: (play: number) => void;
    /** The film's own animal is there to be seen; the others too. */
    animal: () => boolean;
    others: () => boolean;
    /** How long the others are waited for (ms; absent: `FRAME_WAIT_MS.others`): longer where one of them is the danger. */
    patience?: number;
    /** How many frames it stands there before the picture (absent: `FRAME_SETTLE`). */
    settle?: number;
    /** Frames the scene has drawn so far. */
    drawn: () => number;
    /** The picture (a JPEG data URL); null: nothing was drawn. */
    take: () => string | null;
    tell: (message: {type: "replay:frame"; ms: number; image: string}) => void;
    /** There is no picture to be had. */
    fail: () => void;
    /** Standing behind the card's picture it draws nothing (a phone's battery), and wakes to play. */
    rest: (resting: boolean) => void;
    /** The controls come and it plays. */
    play: () => void;
    clock: () => number;
};

export type FilmFrame = ReturnType<typeof filmFrame>;

/** The film that makes its picture first. */
export function filmFrame(o: FilmFrameParts) {
    let state: "waits" | "poses" | "rests" | "plays" = "waits";
    let at = 0;
    let from = 0;
    let since = 0;
    let first = 0;
    let asked = false;
    const start = () => {
        if (state === "rests") o.rest(false);
        state = "plays";
        o.go(from);
        o.play();
    };
    return {
        /** Not playing yet: no controls, and the camera stands where it belongs at once. */
        holds: () => state !== "plays",
        /** The picture is made and nobody has pressed play. */
        rests: () => state === "rests",
        /** The scene's first frame is there. */
        begin: () => {
            at = o.moment();
            since = o.clock();
            state = "poses";
            o.go(at);
            first = o.drawn();
        },
        /** Asked every frame: takes the picture once, when everything in it is there. */
        step: () => {
            if (state !== "poses") return;
            const waited = o.clock() - since;
            const late = waited > FRAME_WAIT_MS.animal;
            if (!late) {
                if (!o.animal() || (!o.others() && waited < (o.patience ?? FRAME_WAIT_MS.others))) {
                    first = o.drawn();
                    return;
                }
                if (o.drawn() - first < (o.settle ?? FRAME_SETTLE)) return;
            }
            const image = o.animal() ? o.take() : null;
            if (!image && !late) {
                first = o.drawn();
                return;
            }
            if (image) o.tell({type: "replay:frame", ms: at, image});
            else o.fail();
            if (image && asked) return start();
            state = "rests";
            o.rest(true);
        },
        /** `replay:play` (asked before the picture is made: right after it). False: it plays already, not for us. */
        play: (): boolean => {
            if (state === "plays") return false;
            asked = true;
            if (state === "rests") start();
            return true;
        },
        /** `replay:seek` before it plays: where it will start. */
        seek: (play: number): boolean => {
            if (state === "plays") return false;
            from = play;
            return true;
        }
    };
}

import type {ArkMarks} from "@/lib/ark-clips/shots";

/**
 * A clip cut down to a short's length (GROWTH item 1: 12–25 s) after it is filmed. Pure.
 *
 * The camera's run is the replay's own (`replay/shot.ts`); a long walk-up or a long chase is cut, never the start (the
 * hook) or the act's last seconds (the moment itself) or what follows. Two places may give time: the wait before the
 * act (from the hook's end to just before the act), then the middle of the act. Each cut is a jump cut in the frames;
 * the marks move up so the words land where they did.
 */

export type ArkCut = {from: number; to: number};

/** Seconds kept at the start (the hook is on screen). */
const KEEP_START = 3.6;
/** Seconds kept before the act begins, and after its start. */
const KEEP_BEFORE_ACT = 1.4;
const KEEP_ACT_START = 1.6;
/** Seconds kept before the act's end (the kill, the meeting). */
const KEEP_ACT_END = 4.6;
/** Shorter cuts than this are not made (a jump of a few frames looks like a glitch). */
const MIN_CUT = 0.8;

/**
 * Moments v2's pace (coordinator 70: "a 1 s hook, the action, a payoff, then the end card"): the wait always cut, the
 * act on screen by about two seconds in, never shorter than `least` seconds in all.
 */
export type ArkTrimPace = {keepStart: number; keepBeforeAct: number; least: number};
// (v3: nothing kept of the start: its first frames are the camera finding its subject (a town animal before the town has
// joined: an empty street), so the clip opens 0.8 s before the act, the hook over the subject.)
export const ARK_MOMENT_PACE: ArkTrimPace = {keepStart: 0, keepBeforeAct: 0.8, least: 15};

export function arkTrimCuts(marks: ArkMarks, maxSeconds: number, pace: ArkTrimPace | null = null): ArkCut[] {
    let over = marks.total - maxSeconds;
    const keepStart = pace?.keepStart ?? KEEP_START;
    const cuts: ArkCut[] = [];
    const take = (from: number, to: number, most = over) => {
        const length = Math.min(to - from, most);
        if (length < MIN_CUT) return;
        cuts.push({from: round(from), to: round(from + length)});
        over -= length;
    };
    // 1. The wait before the act (with a pace: always, as far as the clip may shorten).
    if (pace) take(keepStart, marks.act - pace.keepBeforeAct, marks.total - pace.least);
    else if (over > 0.05) take(keepStart, marks.act - KEEP_BEFORE_ACT);
    // 2. The middle of the act (a long chase, a long walk to a mate).
    if (over > 0.05) take(Math.max(marks.act + KEEP_ACT_START, keepStart), marks.actEnd - KEEP_ACT_END);
    return cuts;
}

const round = (n: number) => Math.round(n * 1000) / 1000;

/** A moment's time after the cuts (a moment inside a cut lands at the cut). */
export function timeAfterCuts(t: number, cuts: readonly ArkCut[]): number {
    let shift = 0;
    for (const cut of cuts) {
        if (t >= cut.to) shift += cut.to - cut.from;
        else if (t > cut.from) shift += t - cut.from;
    }
    return round(t - shift);
}

export function marksAfterCuts(marks: ArkMarks, cuts: readonly ArkCut[]): ArkMarks {
    if (!cuts.length) return marks;
    return {start: timeAfterCuts(marks.start, cuts), act: timeAfterCuts(marks.act, cuts), actEnd: timeAfterCuts(marks.actEnd, cuts), end: timeAfterCuts(marks.end, cuts), total: timeAfterCuts(marks.total, cuts)};
}

/** ffmpeg's `select` for the frames kept (video only), then the timestamps closed up. */
export function cutsFilter(cuts: readonly ArkCut[]): string {
    const dropped = cuts.map((cut) => `between(t,${cut.from.toFixed(3)},${(cut.to - 0.001).toFixed(3)})`).join("+");
    return `select='not(${dropped})',setpts=N/FRAME_RATE/TB`;
}

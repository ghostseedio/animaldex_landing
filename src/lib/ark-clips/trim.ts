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

/**
 * One look at the star (the act's first animal) as filmed: its clip second, its share of the picture (`fill.ts`) and
 * the share of its body the drawn frame hid (0: all seen; 1: none: off the picture, or plants or a trunk drawn in
 * front). The shot samples it about five times a second from the picture's own depth (`replay/shot.ts` `looks`).
 */
export type ArkLook = [at: number, fill: number, hidden: number];

/** A look clear enough to open on and to be the still: nothing much between, and the star big enough to read. */
const SEEN_HIDDEN = 0.2;
const SEEN_FILL = 0.06;
/** How long the cold open runs (s), and from how far before the chosen look. */
export const ARK_COLD_OPEN = 1.2;
const COLD_LEAD = 0.3;
/**
 * GROWTH batch 2 (coordinator 70, 12-06: "the first 1–3 s is the payoff frame (the strike, the fan opening, the catch)"):
 * a payoff open always runs this long (s), from a little before the payoff so the strike lands in it.
 */
export const ARK_PAYOFF_OPEN = 2;
const PAYOFF_LEAD = 0.5;
/** A payoff already this early (s) is the clip's first seconds as filmed: no open (it would show twice in four seconds). */
const PAYOFF_SOON = 3;

const seenScore = (fill: number, hidden: number) => (1 - Math.min(hidden, 1)) * 2 + Math.min(fill / 0.4, 1);

/**
 * GROWTH (coordinator 70, 12-05: "make the poster and opening frame the moment the tiger is VISIBLE (the attack, or its
 * face through the leaves), and keep the stealthy stalk inside the clip. A thumbnail of leaves won't stop a scroll"):
 * the still and the opening, from the shot's looks, in the cut clip's seconds. Pure.
 *
 * - The still: the act's telling moment (`keyAt`) when the star is seen there; else the look in the act (to the end
 *   card) where it is seen best, nearest the telling moment on a tie.
 * - A cold open: when the clip's first second does not show the star, its first `ARK_COLD_OPEN` seconds are that still's
 *   moment (the strike), then the clip as filmed (the stalk, then the strike again in its place). null: open as filmed.
 * - `payoff`: the open is `ARK_PAYOFF_OPEN` seconds of the still's moment, always (unless the still is in those first
 *   three seconds already), the star seen there or not: the still is the best look the act has.
 */
export function arkStillAndOpen(looks: readonly ArkLook[] | null | undefined, cuts: readonly ArkCut[], marks: ArkMarks, keyAt: number | null, how: {payoff?: boolean} = {}): {stillAt: number | null; coldFrom: number | null} {
    const inCut = (t: number) => cuts.some((cut) => t > cut.from && t < cut.to);
    const kept = (looks ?? []).filter(([at]) => !inCut(at)).map(([at, fill, hidden]) => ({at: timeAfterCuts(at, cuts), fill, hidden, seen: hidden <= SEEN_HIDDEN && fill >= SEEN_FILL}));
    const lastAt = Math.max(marks.end - 0.3, 0.3);
    const key = keyAt === null ? null : Math.min(Math.max(keyAt, 0.3), lastAt);
    // A payoff open: always, the payoff's seconds first (the opening seen or not), unless the payoff is already that soon.
    const payoffFrom = (at: number | null) => (at === null || at <= PAYOFF_SOON ? null : round(Math.max(Math.min(at - PAYOFF_LEAD, marks.total - ARK_PAYOFF_OPEN), 0)));
    if (!kept.length) return {stillAt: key, coldFrom: how.payoff ? payoffFrom(key) : null};
    const inAct = kept.filter((look) => look.at >= marks.act - 0.2 && look.at <= lastAt);
    const near = (t: number) => kept.reduce((best, look) => (Math.abs(look.at - t) < Math.abs(best.at - t) ? look : best));
    const score = (look: {fill: number; hidden: number}) => seenScore(look.fill, look.hidden);
    const keyLook = key === null ? null : near(key);
    let still = key;
    if (!keyLook?.seen || Math.abs(keyLook.at - key!) > 0.5) {
        // (Seen best, nearest the telling moment on a near tie; the telling moment kept where nothing is seen better.)
        const best = (inAct.length ? inAct : kept).reduce((a, b) => {
            const d = score(b) - score(a);
            return d > 0.02 || (d >= -0.02 && key !== null && Math.abs(b.at - key) < Math.abs(a.at - key)) ? b : a;
        });
        if (!keyLook || score(best) > score(keyLook) + 0.02) still = best.at;
    }
    const opening = kept.filter((look) => look.at <= 1);
    const openSeen = opening.length > 0 && opening.filter((look) => look.seen).length * 2 >= opening.length;
    const stillLook = still === null ? null : near(still);
    if (how.payoff) return {stillAt: still, coldFrom: payoffFrom(still)};
    const coldFrom = !openSeen && stillLook?.seen && still! > 1.5 ? Math.max(Math.min(still! - COLD_LEAD, marks.total - ARK_COLD_OPEN), 0) : null;
    return {stillAt: still, coldFrom: coldFrom === null ? null : round(coldFrom)};
}

/** The marks after a cold open of `seconds` put before the clip (the start stays the start). */
export function marksAfterColdOpen(marks: ArkMarks, seconds: number): ArkMarks {
    return {start: marks.start, act: round(marks.act + seconds), actEnd: round(marks.actEnd + seconds), end: round(marks.end + seconds), total: round(marks.total + seconds)};
}

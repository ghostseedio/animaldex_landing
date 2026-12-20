/**
 * AUTO-STORY quality gate: how the per-shot checks of stage.mjs (stage-qc.json) are judged.
 *
 * Owner decision 2026-12-20: the daily automatic story clip PASSES with up to MAX_FRAMING_SHOTS shots that failed only on
 * FRAMING (the speaker slightly small or off-centre, a foreground animal briefly undrawn): the level the owner-approved Home
 * Alone had. Every other check stays strict, and so does a shot that has any other problem beside its framing one:
 *   - a speaker not drawn (on screen for under SPEAKER_DRAWN_MIN_PCT of its line), mouth not moving, the directed clip not
 *     playing, backwards motion, a teleport ("jumped"), a shot too dark: any of these fails the clip
 *   - (the clip-wide checks in auto-story.mjs gate(): length 40-60 s, exposure, captions in sync, honest caption, no usernames,
 *     no graphic words, end card)
 * Pure functions, no I/O: src/lib/ark-auto-story-gate.test.ts pins them.
 */

/** How many shots may fail on framing alone for the clip to still pass. */
export const MAX_FRAMING_SHOTS = 4;

/** A speaker must be drawn on screen for at least this share (percent) of its line; below it the clip fails ("drawn at all"). */
export const SPEAKER_DRAWN_MIN_PCT = 50;

// (the wording of stage.mjs checkShot(): a problem that starts like one of these is a framing problem)
const FRAMING_PROBLEMS = [
    /^speaker \w+ drawn off-centre for line \d+/,
    /^speaker \w+ too small for line \d+/,
    /^speaker \w+ cut off at the top \(no headroom\) for line \d+/,
    /^speaker \w+ too big \/ cut off for line \d+/,
    // (a foreground animal not in the picture for a stretch of its shot; the speaker's own line is the check below)
    /^\w+ not drawn on screen in the \w+ \(\d+%\)/,
];
const SPEAKER_NOT_DRAWN = /^speaker \w+ not drawn on screen for line \d+ \((\d+)%\)/;

/** Is this one problem text (from a shot's `problems`) a framing-only problem? */
export function isFramingProblem(text) {
    const t = String(text ?? "");
    const drawn = t.match(SPEAKER_NOT_DRAWN);
    if (drawn) return Number(drawn[1]) >= SPEAKER_DRAWN_MIN_PCT;
    return FRAMING_PROBLEMS.some((re) => re.test(t));
}

/** The shot, written the way the gate reports it. */
export const describeShot = (s) => `shot ${s.i} (${s.kind} on ${JSON.stringify(s.on)}, ${s.t0}-${s.t1} s): ${s.problems.join("; ")}`;

/*
 * Judge the stage's per-shot checks. `shots` is stage-qc.json's shots (i, kind, on, t0, t1, problems[]); `maxFraming` is how
 * many shots may fail on framing alone. The answer: ok, failures, accepted, framingShots, hardShots. When ok, `accepted` lists the
 * framing-only shots let through and `failures` is empty; when not, `failures` lists every failing shot (a count line first if
 * framing alone was over the limit). (Plain comment, not JSDoc: TypeScript reads JSDoc types in .mjs files the tests import.)
 */
export function judgeShotChecks(shots, maxFraming = MAX_FRAMING_SHOTS) {
    const failing = (shots ?? []).filter((s) => (s.problems ?? []).length);
    const framingOnly = failing.filter((s) => s.problems.every(isFramingProblem));
    const hard = failing.filter((s) => !framingOnly.includes(s));
    const ok = hard.length === 0 && framingOnly.length <= maxFraming;
    const failures = [];
    if (!ok) {
        if (!hard.length) failures.push(`${framingOnly.length} shots failed on framing alone (the gate lets ${maxFraming} through)`);
        for (const s of failing) failures.push(describeShot(s));
    }
    return {ok, failures, accepted: ok ? framingOnly.map(describeShot) : [], framingShots: framingOnly.length, hardShots: hard.length};
}

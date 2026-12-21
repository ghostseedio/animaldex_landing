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

/*
 * DAILY-STORY-SAFE (owner 2026-12-22, "lets do whatever you recommend"; research report "Proven animal content formats",
 * weeks 1-2): the rules that keep the daily film clips clear of YouTube's July 2025 "inauthentic content" rule (templated
 * storylines with the same outcome) and of the fake-trailer pattern (a film's own name as the title). Pure functions, pinned by
 * src/lib/ark-auto-story-variety.test.ts.
 */

/** The clip's genre, ending type and lead's animal group: each is rotated (VARIETY_GAPS). */
export const GENRES = ["comedy", "thriller", "heist", "romance", "adventure", "mystery"];
export const ENDINGS = ["triumph", "bittersweet", "twist", "open", "comic"];
export const LEAD_GROUPS = ["mammal", "bird", "reptile", "amphibian", "fish", "invertebrate"];
/** No value may repeat one of the last N posted clips' values: genre 3, biome 2, ending 2 (so any 3 in a row end 3 ways), lead
 * group 1, lead species 7. */
export const VARIETY_GAPS = {genre: 3, zone: 2, ending: 2, leadGroup: 1, leadSpecies: 7};
const VARIETY_WORDS = {genre: "genre", zone: "biome", ending: "ending type", leadGroup: "lead animal group", leadSpecies: "lead species"};

/*
 * A new clip's variety against the history (oldest first; entries {day, film, genre, zone, ending, leadGroup, leadSpecies}, only
 * the clips that were queued to post). Returns the problems, empty when the clip is different enough.
 */
export function varietyProblems(entry, history, gaps = VARIETY_GAPS) {
    const out = [];
    for (const [key, n] of Object.entries(gaps)) {
        const value = entry?.[key];
        if (!value || !n) continue;
        const recent = (history ?? []).filter((h) => h && h[key]).slice(-n);
        const hit = recent.find((h) => String(h[key]).toLowerCase() === String(value).toLowerCase());
        if (hit) out.push(`${VARIETY_WORDS[key] ?? key} "${value}" repeats one of the last ${n} clips (${hit.film ?? hit.day ?? "?"}): pick another`);
    }
    return out;
}

/** The values of each rotated key the last N clips used (what the writer must avoid today). */
export function varietyAvoid(history, gaps = VARIETY_GAPS) {
    return Object.fromEntries(Object.entries(gaps).map(([key, n]) => [key, [...new Set((history ?? []).filter((h) => h && h[key]).slice(-n).map((h) => h[key]))]]));
}

const normTitle = (t) => String(t ?? "").toLowerCase().normalize("NFKD").replace(/[’']/g, "").replace(/^the\s+/, "").replace(/[^a-z0-9]+/g, " ").trim();

/*
 * The homage title (owner 2026-12-22: "titles could be like 'finding nemo: but it's otters'"): exactly "<Film>: But It's
 * <the animals>". Never the film's own name alone, never "<Film> (in the woods)" (the fake-trailer look). Returns the problems.
 */
export const HOMAGE_TITLE = /^(.+?):\s+But It'?s\s+(\S.*)$/i;
export function homageTitleProblems(title, filmTitle) {
    const t = String(title ?? "").trim();
    const out = [];
    const m = t.match(HOMAGE_TITLE);
    if (!m) out.push(`title "${t}" must be the homage form "<Film>: But It's <the animals>" (e.g. "Finding Nemo: But It's Otters")`);
    else {
        if (normTitle(m[1]) !== normTitle(filmTitle)) out.push(`title "${t}" must start with the film's title "${filmTitle}" before ": But It's"`);
        if (normTitle(m[2]).split(" ").length > 6) out.push(`title "${t}": the animals after "But It's" in at most 6 words`);
    }
    if (t.length > 90) out.push(`title "${t}" is over 90 characters`);
    return out;
}

/*
 * The film's own words kept out (the writer lists the film's main character names and its famous lines in filmCanon; none of
 * them may appear in what the clip says or shows). `texts` are the clip's words; `skip` are words the clip may use anyway
 * (its species' names, e.g. a marlin cast in a film with a Marlin).
 */
export function canonProblems(texts, canon, skip = []) {
    const out = [];
    const names = (canon?.characterNames ?? []).map((n) => String(n).trim()).filter((n) => n.length >= 3);
    const lines = (canon?.famousLines ?? []).map((l) => normTitle(l)).filter(Boolean);
    if (names.length < 2) out.push("filmCanon.characterNames: list the film's main character names (at least 2)");
    if (lines.length < 2) out.push("filmCanon.famousLines: list the film's best-known lines (at least 2)");
    const body = ` ${normTitle((texts ?? []).join(" \n "))} `;
    const skipSet = new Set(skip.flatMap((s) => normTitle(s).split(" ")));
    for (const n of names) {
        const words = normTitle(n).split(" ").filter((w) => w.length >= 3 && !skipSet.has(w));
        for (const w of words) if (body.includes(` ${w} `)) out.push(`the film's character name "${n}" appears ("${w}"): use no character names`);
    }
    for (const l of lines) {
        const w = l.split(" ");
        const grams = w.length <= 5 ? [l] : w.slice(0, w.length - 4).map((_, i) => w.slice(i, i + 5).join(" "));
        const hit = grams.find((g) => body.includes(` ${g} `));
        if (hit) out.push(`a famous line of the film is quoted ("${hit}"): write original words only`);
    }
    return [...new Set(out)];
}

/** The two cuts (owner 2026-12-22): TikTok pays from 60 s, so its cut is 61-75 s; Shorts and Reels loop better at 30-45 s. */
export const LONG_CUT = {min: 61, max: 75};
export const SHORT_CUT = {min: 30, max: 45};

/*
 * The Shorts/Reels cut, edited from the same render: whole beats dropped. `beats` = the scene plan's beats [{i, start,
 * seconds}], `inShort` = the writer's choice per beat index (true = keep), `mustKeep` = beat indexes always kept (the opening, the
 * turn, the resolution, the close), `endCard` = seconds of the end card (always kept). If the writer's choice is out of
 * range, beats are dropped (or put back) one at a time, the one that brings the length nearest the middle of the range first.
 * Returns {ok, keep: [beat indexes], ranges: [[t0, t1]] (merged, body time), seconds}.
 */
export function shortCutPlan(beats, inShort, mustKeep = [], endCard = 0, range = SHORT_CUT) {
    const list = (beats ?? []).map((b) => ({i: b.i, start: Number(b.start), seconds: Number(b.seconds)}));
    const must = new Set(mustKeep);
    const keep = new Set(list.filter((b) => must.has(b.i) || inShort?.[b.i] === true).map((b) => b.i));
    const len = () => list.filter((b) => keep.has(b.i)).reduce((s, b) => s + b.seconds, 0) + endCard;
    const mid = (range.min + range.max) / 2;
    for (let guard = 0; guard < 64; guard++) {
        const now = len();
        if (now >= range.min && now <= range.max) break;
        const options = now > range.max ? list.filter((b) => keep.has(b.i) && !must.has(b.i)) : list.filter((b) => !keep.has(b.i));
        if (!options.length) break;
        const pick = options.reduce((best, b) => {
            const after = now + (now > range.max ? -b.seconds : b.seconds);
            return !best || Math.abs(after - mid) < best.d ? {b, d: Math.abs(after - mid)} : best;
        }, null).b;
        if (now > range.max) keep.delete(pick.i);
        else keep.add(pick.i);
    }
    const ranges = [];
    for (const b of list.filter((x) => keep.has(x.i)).sort((x, y) => x.start - y.start)) {
        const last = ranges[ranges.length - 1];
        if (last && Math.abs(last[1] - b.start) < 0.01) last[1] = +(b.start + b.seconds).toFixed(3);
        else ranges.push([b.start, +(b.start + b.seconds).toFixed(3)]);
    }
    const seconds = +len().toFixed(3);
    return {ok: seconds >= range.min && seconds <= range.max, keep: [...keep].sort((a, b) => a - b), ranges, seconds};
}

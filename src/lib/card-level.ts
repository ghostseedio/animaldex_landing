/**
 * Card levels (3.4, lane C34-LEVELS): the level chip's ring, the "How {name} levels up" sheet's rows and states, the card's
 * one next step. Pure; the reads are the server's `capture_level_v1` / `card_xp_weights_v1` / `capture_lesson_xp_v1`
 * (CONTRACT-NOTES "Card levels"), the level maths is `animal-level.ts` (unchanged, one copy per platform).
 *
 * Numbers are never hard-coded here: every XP in a row comes from the weights the server gives (read once per session,
 * `card-level-store.ts`); a weight that is missing leaves its row without numbers, never with a guess.
 */

import {MAX_ANIMAL_LEVEL, animalLevel, xpForAnimalLevel} from "@/lib/animal-level";
import {fillPluralWords} from "@/lib/plural-words";

/** The brand's neon lime (the one accent on a screen). */
export const LEVEL_NEON = "#A7F432";

// MARK: Level maths

export type LevelProgress = {
    xp: number;
    level: number;
    /** The level after this one; null at the top. */
    nextLevel: number | null;
    /** 0...1, how far from this level's XP to the next one's; 1 at the top. */
    fraction: number;
    /** XP still needed for the next level; null at the top. */
    xpToNext: number | null;
    max: boolean;
};

/** Level L = isqrt(4 XP) + 1; progress = (XP - need(L)) / (need(L+1) - need(L)). */
export function levelProgress(totalXp: number): LevelProgress {
    const xp = Math.max(0, Math.floor(Number.isFinite(totalXp) ? totalXp : 0));
    const level = animalLevel(xp);
    if (level >= MAX_ANIMAL_LEVEL) return {xp, level, nextLevel: null, fraction: 1, xpToNext: null, max: true};
    const base = xpForAnimalLevel(level);
    const next = xpForAnimalLevel(level + 1);
    const span = Math.max(1, next - base);
    return {xp, level, nextLevel: level + 1, fraction: Math.min(1, Math.max(0, (xp - base) / span)), xpToNext: Math.max(0, next - xp), max: false};
}

/** The ring: a 2-px stroke inside a square of `size`, starting at 12 o'clock (the caller rotates it -90 degrees). */
export function levelRing(fraction: number, size = 14, stroke = 2): {radius: number; center: number; circumference: number; dashOffset: number} {
    const f = Math.min(1, Math.max(0, Number.isFinite(fraction) ? fraction : 0));
    const radius = (size - stroke) / 2;
    const circumference = 2 * Math.PI * radius;
    return {radius, center: size / 2, circumference, dashOffset: circumference * (1 - f)};
}

// MARK: The server's weights

export const CARD_XP_WEIGHT_KEYS = [
    "trial_worked", "trial_partly", "trial_didnt_work", "trial_proof", "training", "power", "read_lesson", "watched_lesson_video",
    "wild_day", "wild_fed", "wild_brood", "wild_escaped", "wild_skill", "wild_day_cap", "zoo_day", "repeat_catch"
] as const;
export type CardXpWeightKey = (typeof CARD_XP_WEIGHT_KEYS)[number];
/** Only the weights the server wrote; a key it did not is absent (its row then has no number). */
export type CardXpWeights = Partial<Record<CardXpWeightKey, number>>;

function whole(value: unknown): number | null {
    const n = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : NaN;
    return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
}

/** `card_xp_weights_v1()`'s jsonb; null when it holds no weight at all. */
export function decodeCardXpWeights(raw: unknown): CardXpWeights | null {
    const row = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : null;
    if (!row) return null;
    const out: CardXpWeights = {};
    for (const key of CARD_XP_WEIGHT_KEYS) {
        const value = whole(row[key]);
        if (value !== null) out[key] = value;
    }
    return Object.keys(out).length ? out : null;
}

// MARK: capture_level_v1

export type CardLevelSteps = {
    readLesson: boolean;
    watchedLessonVideo: boolean;
    hasLessonVideo: boolean;
    hasTraining: boolean;
    trainingPassed: boolean;
    powerEarned: boolean;
    trialsDone: number;
    trialOpen: boolean;
    trialPaidToday: boolean;
    lifeToday: number;
    lifeTotal: number;
    repeatCatches: number;
};

export type CardLevelRead = {
    captureId: string;
    /** True on the reader's own card; false: the general sheet (only the weights are the server's). */
    own: boolean;
    totalXp: number | null;
    level: number | null;
    steps: CardLevelSteps | null;
    weights: CardXpWeights | null;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const isCardLevelId = (value: unknown): value is string => typeof value === "string" && UUID.test(value.toLowerCase());

/** `capture_level_v1`'s answer (the server's snake_case, or this file's camelCase as the web route hands it on). */
export function decodeCardLevel(raw: unknown): CardLevelRead | null {
    const row = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : null;
    if (!row) return null;
    const idRaw = row.capture_id ?? row.captureId;
    const captureId = typeof idRaw === "string" ? idRaw.toLowerCase() : null;
    if (!isCardLevelId(captureId)) return null;
    const weights = decodeCardXpWeights(row.weights);
    if (row.own !== true) return {captureId, own: false, totalXp: null, level: null, steps: null, weights};
    const s = (row.steps && typeof row.steps === "object" ? row.steps : {}) as Record<string, unknown>;
    const field = (snake: string, camel: string) => (s[snake] !== undefined ? s[snake] : s[camel]);
    const yes = (snake: string, camel: string) => field(snake, camel) === true;
    const total = whole(row.total_xp ?? row.totalXp);
    return {
        captureId,
        own: true,
        totalXp: total,
        level: whole(row.level),
        steps: {
            readLesson: yes("read_lesson", "readLesson"),
            watchedLessonVideo: yes("watched_lesson_video", "watchedLessonVideo"),
            hasLessonVideo: yes("has_lesson_video", "hasLessonVideo"),
            hasTraining: yes("has_training", "hasTraining"),
            trainingPassed: yes("training_passed", "trainingPassed"),
            powerEarned: yes("power_earned", "powerEarned"),
            trialsDone: whole(field("trials_done", "trialsDone")) ?? 0,
            trialOpen: yes("trial_open", "trialOpen"),
            trialPaidToday: yes("trial_paid_today", "trialPaidToday"),
            lifeToday: whole(field("life_today", "lifeToday")) ?? 0,
            lifeTotal: whole(field("life_total", "lifeTotal")) ?? 0,
            repeatCatches: whole(field("repeat_catches", "repeatCatches")) ?? 0
        },
        weights
    };
}

/** The server's "function is not there" (before the migration): the general sheet, no retry storm. */
export function isMissingCardLevelFunction(error: {code?: string | null; message?: string | null} | null | undefined): boolean {
    if (!error) return false;
    return error.code === "PGRST202" || error.code === "42883" || /capture_level_v1|card_xp_weights_v1|capture_lesson_xp_v1/.test(error.message ?? "") && /does not exist|could not find/i.test(error.message ?? "");
}

// MARK: capture_lesson_xp_v1

export const LESSON_SOURCES = ["read_lesson", "watched_lesson_video"] as const;
export type LessonSource = (typeof LESSON_SOURCES)[number];

export type LessonXpResult = {awarded: number; already: boolean; reason: "not_yours" | "no_video" | null; totalXp: number | null; level: number | null};

export function decodeLessonXp(raw: unknown): LessonXpResult | null {
    const row = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : null;
    if (!row) return null;
    const reason = row.reason === "not_yours" || row.reason === "no_video" ? row.reason : null;
    return {awarded: whole(row.awarded) ?? 0, already: row.already === true, reason, totalXp: whole(row.total_xp ?? row.totalXp), level: whole(row.level)};
}

/**
 * "2026-12-09": the reader's LOCAL day. A lesson read / watch is sent at most once per card and source per local day (C34-MISSIONS,
 * CLIENT-SPEC 5: the mission "Read an animal's lesson" counts every day); the server pays the once-ever XP only the first time.
 */
export function lessonDayKey(date: Date = new Date()): string {
    const two = (value: number) => String(value).padStart(2, "0");
    return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

/** Reading its lesson earns after the lesson band has been this long on screen in total (CLIENT-SPEC 3). */
export const LESSON_READ_DWELL_MS = 8000;
/** ...with at least this much of it in view (the whole of a band taller than the screen is never in view: half of the screen counts). */
export const LESSON_READ_VISIBLE = 0.5;
/** The lesson video earns once played this far. */
export const LESSON_VIDEO_FRACTION = 0.8;

/** Whether a piece of the page counts as "on screen" for reading: half of it, or half of the viewport when it is taller than that. */
export function countsAsVisible(ratio: number, visibleHeight: number, viewportHeight: number, threshold = LESSON_READ_VISIBLE): boolean {
    return ratio >= threshold || (viewportHeight > 0 && visibleHeight >= viewportHeight * threshold);
}

/** True once a video has played to `LESSON_VIDEO_FRACTION` of its length (unknown lengths never count). */
export function videoWatchedEnough(currentTime: number, duration: number): boolean {
    return Number.isFinite(duration) && duration > 0 && currentTime / duration >= LESSON_VIDEO_FRACTION;
}

// MARK: The card's one next step

export type CardNextStep = "lesson" | "check" | "trial" | "talk";

/**
 * The owner's card has ONE primary button that moves on as the steps are done (CLIENT-SPEC 4; the owner, 2026-12-18, as iOS:
 * one path on the bottom button): not read its lesson -> "Learn its lesson"; its lesson check not passed (when it has one, and
 * the animal can be asked for it) -> "Check what you learned"; no Trial done yet -> "Do the Trial"; else "Talk to it". The check is
 * the same server quiz as the chat's Warmup (`get_species_training` / `submit_species_training`): a pass in either marks both.
 * Without the read (or not the owner's card): Talk to it.
 */
export function cardNextStep(steps: Pick<CardLevelSteps, "readLesson" | "trialsDone"> & Partial<Pick<CardLevelSteps, "hasTraining" | "trainingPassed" | "powerEarned">> | null | undefined, canCheck = true): CardNextStep {
    if (!steps) return "talk";
    if (!steps.readLesson) return "lesson";
    if (canCheck && steps.hasTraining === true && steps.trainingPassed !== true) return "check";
    if (steps.trialsDone <= 0 && steps.powerEarned !== true) return "trial";
    return "talk";
}

/**
 * The done state, a line under "Talk to it": what this card has finished and how far its next level is ("Lesson learned · 40 XP to
 * level 6"). Null on every earlier step and while nothing is finished yet.
 */
export function cardDoneNote(step: CardNextStep, steps: Pick<CardLevelSteps, "trialsDone" | "powerEarned"> | null | undefined, xp: number | null, words: {lessonLearned: string; trialDone: string; toNext: string; maxLevel: string}): string | null {
    if (step !== "talk" || !steps) return null;
    const finished = steps.powerEarned ? words.lessonLearned : steps.trialsDone > 0 ? words.trialDone : null;
    if (!finished || xp === null) return finished;
    const progress = levelProgress(xp);
    const next = progress.xpToNext === null || progress.nextLevel === null ? words.maxLevel : words.toNext.replace("{xp}", String(progress.xpToNext)).replace("{next}", String(progress.nextLevel));
    return `${finished} \u00b7 ${next}`;
}

// MARK: The Level sheet

export type LevelRowId = "read" | "video" | "training" | "trial" | "power" | "ark" | "catch";

export type LevelWords = {
    rowRead: string;
    rowVideo: string;
    rowTraining: string;
    rowTrial: string;
    rowPower: string;
    rowArk: string;
    rowCatch: string;
    xpOnce: string;
    xp: string;
    trialDetail: string;
    doneCount: string;
    countsTomorrow: string;
    arkWild: string;
    arkZoo: string;
    today: string;
    xpDaily: string;
};

export type LevelRow = {
    id: LevelRowId;
    title: string;
    /** The numbers line (null when the server's weight for it is not known). */
    detail: string | null;
    /** Own card: this step is done (a checkmark, the title dimmed). */
    done: boolean;
    /** The first not-done row among read, training, trial (a small lime "Next"). */
    next: boolean;
    /** A right-hand note: "3 done" (trials) or "+4 today" (the Ark). */
    note: string | null;
};

export type LevelSheetInput = {
    /** The owner's card with its steps read; null renders the general sheet (others' cards, no data, PGRST202). */
    steps: CardLevelSteps | null;
    weights: CardXpWeights | null;
    /** Own card: the card's animal is alive or recovering in the Ark (S1). General sheet: ignored (the Ark row always shows). */
    alive: boolean;
    /** S7: a kept animal (zoo) earns less than a wild one; the Ark row says which. */
    zoo: boolean;
};

const w = (weights: CardXpWeights | null, key: CardXpWeightKey): number | null => weights?.[key] ?? null;

/**
 * The seven rows (CLIENT-SPEC 2). General mode (`steps` null): rows 1, 2, 4, 5, 6, 7 with their numbers, no states.
 * Row 2 shows only when the card has a lesson video; row 3 only when it has a Training; row 6 only for a living animal.
 */
export function levelSheetRows(input: LevelSheetInput, words: LevelWords, locale = "en"): LevelRow[] {
    const {steps, weights} = input;
    const own = steps !== null;
    const xpOnce = (key: CardXpWeightKey) => (w(weights, key) === null ? null : fillPluralWords(words.xpOnce, {xp: w(weights, key) as number}, locale));
    const rows: LevelRow[] = [];

    rows.push({id: "read", title: words.rowRead, detail: xpOnce("read_lesson"), done: own && steps.readLesson, next: false, note: null});
    if (!own || steps.hasLessonVideo) {
        rows.push({id: "video", title: words.rowVideo, detail: xpOnce("watched_lesson_video"), done: own && steps.watchedLessonVideo, next: false, note: null});
    }
    if (own && steps.hasTraining) {
        const training = w(weights, "training");
        rows.push({id: "training", title: words.rowTraining, detail: training === null ? null : fillPluralWords(words.xp, {xp: training}, locale), done: steps.trainingPassed, next: false, note: null});
    }
    const worked = w(weights, "trial_worked");
    const proof = w(weights, "trial_proof");
    const trialDetail = own && steps.trialPaidToday
        ? words.countsTomorrow
        : worked === null || proof === null ? null : fillPluralWords(words.trialDetail, {xp: worked, proof}, locale);
    rows.push({
        id: "trial",
        title: words.rowTrial,
        detail: trialDetail,
        done: false,
        next: false,
        note: own && steps.trialsDone > 0 ? fillPluralWords(words.doneCount, {n: steps.trialsDone}, locale) : null
    });
    rows.push({id: "power", title: words.rowPower, detail: xpOnce("power"), done: own && steps.powerEarned, next: false, note: null});
    if (!own || input.alive) {
        const cap = w(weights, "wild_day_cap");
        const day = w(weights, input.zoo ? "zoo_day" : "wild_day");
        rows.push({
            id: "ark",
            title: words.rowArk,
            detail: day === null || cap === null ? null : fillPluralWords(input.zoo ? words.arkZoo : words.arkWild, {day, cap}, locale),
            done: false,
            next: false,
            note: own && steps.lifeToday > 0 ? fillPluralWords(words.today, {xp: steps.lifeToday}, locale) : null
        });
    }
    const repeat = w(weights, "repeat_catch");
    rows.push({id: "catch", title: words.rowCatch, detail: repeat === null ? null : fillPluralWords(words.xpDaily, {xp: repeat}, locale), done: false, next: false, note: null});

    if (own) {
        // The first not-done row in the order read (1), Training (3), Trial (4): the Trial never finishes, so there is always one.
        const order: LevelRowId[] = ["read", "training", "trial"];
        const target = order.find((id) => rows.some((row) => row.id === id && !row.done));
        for (const row of rows) row.next = row.id === target;
    }
    return rows;
}

/** The earnings line for a zoo animal (CLIENT-SPEC 6): "Zoo animals earn 2 XP a day. Wild ones earn up to 25." Null without both weights. */
export function zooEarnsLine(template: string, weights: CardXpWeights | null, locale = "en"): string | null {
    const zoo = w(weights, "zoo_day");
    const wild = w(weights, "wild_day_cap");
    return zoo === null || wild === null ? null : fillPluralWords(template, {zoo, wild}, locale);
}

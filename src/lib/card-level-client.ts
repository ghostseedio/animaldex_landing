/**
 * The page's copy of each card's XP, the server's weights (read once per session) and the lesson-XP calls (C34-LEVELS).
 * Client only. A feed row, a tile or the card page SEEDS its XP; the Level sheet's read (`capture_level_v1`) and a lesson
 * award move it, and every chip on the page (the card, the chat header, a tile) shows the same number.
 */

import {
    decodeCardLevel,
    decodeCardXpWeights,
    decodeLessonXp,
    isCardLevelId,
    lessonDayKey,
    type CardLevelRead,
    type CardXpWeights,
    type LessonSource,
    type LessonXpResult
} from "@/lib/card-level";

type Entry = {xp: number | null; read: CardLevelRead | null};

const entries = new Map<string, Entry>();
const listeners = new Set<() => void>();
const inFlight = new Map<string, Promise<CardLevelRead | null>>();
let version = 0;

const idOf = (captureId: string) => captureId.toLowerCase();
function emit() {
    version += 1;
    listeners.forEach((listener) => listener());
}

export function subscribeCardLevel(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

/** Changes whenever any card's XP or read changes (a snapshot for `useSyncExternalStore`). */
export function cardLevelVersion(): number {
    return version;
}

export function getCardXp(captureId: string): number | null {
    return entries.get(idOf(captureId))?.xp ?? null;
}

export function getCardLevelRead(captureId: string): CardLevelRead | null {
    return entries.get(idOf(captureId))?.read ?? null;
}

/** The XP a feed row / tile / card already has. Kept only as the larger of what the page knows (XP only grows). */
export function seedCardXp(captureId: string, xp: number | null | undefined): void {
    if (typeof xp !== "number" || !Number.isFinite(xp)) return;
    const id = idOf(captureId);
    const entry = entries.get(id);
    if (entry && entry.xp !== null && entry.xp >= xp) return;
    entries.set(id, {xp: Math.max(0, Math.floor(xp)), read: entry?.read ?? null});
    emit();
}

/** A lesson (or the server's own total) moved the card's XP. */
export function addCardXp(captureId: string, awarded: number, total?: number | null): void {
    if (awarded <= 0 && (total === null || total === undefined)) return;
    const id = idOf(captureId);
    const entry = entries.get(id) ?? {xp: null, read: null};
    const next = typeof total === "number" && Number.isFinite(total) ? total : (entry.xp ?? 0) + awarded;
    const read = entry.read?.own && entry.read.steps ? {...entry.read, totalXp: next} : entry.read;
    entries.set(id, {xp: Math.max(entry.xp ?? 0, next), read});
    emit();
}

/** Mark steps done in the page's copy of the read (a lesson was just read / watched), so the sheet shows them at once. */
export function markCardStep(captureId: string, step: "readLesson" | "watchedLessonVideo"): void {
    const entry = entries.get(idOf(captureId));
    if (!entry?.read?.steps) return;
    entries.set(idOf(captureId), {...entry, read: {...entry.read, steps: {...entry.read.steps, [step]: true}}});
    emit();
}

// MARK: The reads

async function fetchLevel(captureId: string): Promise<CardLevelRead | null> {
    try {
        const response = await fetch(`/api/app/card-level?capture=${encodeURIComponent(captureId)}`, {credentials: "same-origin", cache: "no-store"});
        if (!response.ok) return null;
        const body = await response.json() as {available?: boolean; level?: unknown; weights?: unknown};
        if (body.available === false) return null;
        const level = decodeCardLevel(body.level);
        if (level) {
            if (!level.weights) level.weights = decodeCardXpWeights(body.weights);
            return level;
        }
        const weights = decodeCardXpWeights(body.weights);
        return weights ? {captureId: idOf(captureId), own: false, totalXp: null, level: null, steps: null, weights} : null;
    } catch {
        return null;
    }
}

/** `capture_level_v1` for the card (own: XP and steps; anyone else's: the weights), read again each time. Null: no read. */
export function readCardLevel(captureId: string): Promise<CardLevelRead | null> {
    const id = idOf(captureId);
    if (!isCardLevelId(id)) return Promise.resolve(null);
    const running = inFlight.get(id);
    if (running) return running;
    const promise = fetchLevel(id).then((read) => {
        inFlight.delete(id);
        if (!read) return null;
        if (read.weights) sessionWeights = read.weights;
        const entry = entries.get(id);
        // The server's total is the truth once it answers (own card).
        const xp = read.own && read.totalXp !== null ? read.totalXp : entry?.xp ?? null;
        entries.set(id, {xp, read: read.own ? read : entry?.read ?? null});
        emit();
        return read;
    });
    inFlight.set(id, promise);
    return promise;
}

let sessionWeights: CardXpWeights | null = null;
let weightsPromise: Promise<CardXpWeights | null> | null = null;

/** `card_xp_weights_v1`, once per session (a failure is asked again the next time; never guessed). */
export function loadCardXpWeights(): Promise<CardXpWeights | null> {
    if (sessionWeights) return Promise.resolve(sessionWeights);
    weightsPromise ??= fetch("/api/app/card-level?weights=1", {credentials: "same-origin"})
        .then((response) => (response.ok ? response.json() : null))
        .then((body: {weights?: unknown} | null) => {
            const weights = decodeCardXpWeights(body?.weights);
            if (weights) sessionWeights = weights;
            return weights;
        })
        .catch(() => null)
        .finally(() => {
            if (!sessionWeights) weightsPromise = null;
        });
    return weightsPromise;
}

export function getSessionWeights(): CardXpWeights | null {
    return sessionWeights;
}

// MARK: Lesson XP (once per card and source per local day)

// v2 (C34-MISSIONS): the mark is the LOCAL DAY it was sent, so "Read an animal's lesson" counts every day. (v1 marks said "once ever".)
const KEY = "animaldex.lessonxp.v2";
const sentThisPage = new Set<string>();
const sentKey = (captureId: string, source: LessonSource) => `${KEY}.${idOf(captureId)}.${source}`;

export function lessonXpSent(captureId: string, source: LessonSource, now: Date = new Date()): boolean {
    const key = sentKey(captureId, source);
    const day = lessonDayKey(now);
    if (sentThisPage.has(`${key}.${day}`)) return true;
    try {
        return window.localStorage.getItem(key) === day;
    } catch {
        return false;
    }
}

function rememberLessonXp(captureId: string, source: LessonSource, now: Date = new Date()) {
    const key = sentKey(captureId, source);
    const day = lessonDayKey(now);
    sentThisPage.add(`${key}.${day}`);
    try {
        window.localStorage.setItem(key, day);
    } catch {
        // Private window: it is remembered for this page only.
    }
}

/**
 * Tell the server the lesson was read / watched (fire and forget, at most once per card and source per LOCAL DAY on this device,
 * even when the level read already says it was done: the server pays the once-ever XP the first time and counts the day for the
 * mission every time). Resolves the result, or null when it was not asked or the call is missing / failed (not remembered then,
 * so a later visit asks again). `awarded` is 0 on every later day, so no toast.
 */
export async function sendLessonXp(captureId: string, source: LessonSource): Promise<LessonXpResult | null> {
    if (typeof window === "undefined" || !isCardLevelId(idOf(captureId))) return null;
    if (lessonXpSent(captureId, source)) return null;
    // Remembered before the answer, so a second trigger while it is in flight asks nothing (a failure forgets it again).
    const pending = `${sentKey(captureId, source)}.${lessonDayKey()}`;
    sentThisPage.add(pending);
    try {
        const response = await fetch("/api/app/card-level", {
            method: "POST",
            credentials: "same-origin",
            headers: {"Content-Type": "application/json"},
            body: JSON.stringify({captureId: idOf(captureId), source})
        });
        const body = await response.json().catch(() => null) as {ok?: boolean; missing?: boolean; result?: unknown} | null;
        const result = body?.ok ? decodeLessonXp(body.result) : null;
        if (!result) {
            sentThisPage.delete(pending);
            return null;
        }
        rememberLessonXp(captureId, source);
        markCardStep(captureId, source === "read_lesson" ? "readLesson" : "watchedLessonVideo");
        if (result.awarded > 0) addCardXp(captureId, result.awarded, result.totalXp);
        return result;
    } catch {
        sentThisPage.delete(pending);
        return null;
    }
}

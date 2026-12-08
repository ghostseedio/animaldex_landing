/**
 * 3.4 Companions (AnimalDex-work/app34-companions/SPEC.md): whether each of the owner's cards' animals is alive in the
 * Ark, and the dead chat's revive. The web's side of the server reads S1 and S2. Pure.
 *
 * - S1 `ark_capture_lives_v1(p_capture_ids uuid[])` (as the reader, own captures only): per capture its animal, a status
 *   (alive | recovering | gone | not_aboard), hearts, Ark day age, the death (when, how, by whom), whether a heart can
 *   revive it and at what price, whether a re-catch can (and why not), and how it came back.
 * - S2 `ark_revive_with_heart_v1(p_capture_id uuid)`: spends 1 heart (5 Credits when there is no spare), revives the
 *   animal, answers the new S1 row. Errors: not_gone, not_yours, not_revivable, insufficient_credits.
 *
 * The tag (D3): one small glass tag on the card and the chat header: "Alive in the Ark · day N" (+ hearts),
 * "Recovering", "Gone · eaten by a Lion, 2 days ago", "Not on the Ark". No read (a server without S1, a failure): no tag.
 * The dead chat (D4): the composer gives way to the revive bar. The server's own refusal (S4, HTTP 409
 * `{code: "animal_gone"}`) shows the bar too, even before S1 says so.
 */

import {fillArkWords} from "@/lib/ark-words";

export type ArkCaptureLifeStatus = "alive" | "recovering" | "gone" | "not_aboard";
export type ArkDeathKind = "eaten" | "died_old" | "starved" | "swatted" | "deforested" | "other";

export type ArkCaptureLife = {
    captureId: string;
    animalId: string | null;
    status: ArkCaptureLifeStatus;
    hearts: number | null;
    arkDayAge: number | null;
    diedAt: string | null;
    deathKind: ArkDeathKind | null;
    killerName: string | null;
    revivableByHeart: boolean;
    /** Credits a heart revive costs now: 0 when the reader has a spare heart, 5 otherwise (D5). */
    reviveCostCredits: number;
    recatchEligible: boolean;
    recatchReason: string | null;
    revivedAt: string | null;
    revivedBy: "heart" | "recatch" | null;
};

/** The price of a heart (D5: the existing `debate_heal_one_heart`), when the read does not say. */
export const ARK_REVIVE_HEART_CREDITS = 5;
/** The server takes at most this many ids per call. */
export const ARK_LIVES_SERVER_MAX = 100;
export const ARK_LIVES_MAX_BATCH = 60;
export const ARK_LIVES_DEBOUNCE_MS = 120;
/** An answer is trusted this long (an animal can die). */
export const ARK_LIVES_FRESH_MS = 300_000;
export const ARK_LIVES_BACKOFF_MS = 30_000;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function isArkLifeId(value: unknown): value is string {
    return typeof value === "string" && UUID.test(value.toLowerCase());
}

function text(value: unknown): string | null {
    return typeof value === "string" && value.trim() ? value.trim() : null;
}

function count(value: unknown): number | null {
    const n = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : NaN;
    return Number.isFinite(n) && n >= 0 ? Math.floor(n) : null;
}

function iso(value: unknown): string | null {
    const raw = text(value);
    return raw && Number.isFinite(Date.parse(raw)) ? raw : null;
}

/** The server's death kinds, as the Ark's own words name them (and a few likely spellings of the same). */
export function arkDeathKind(value: unknown): ArkDeathKind | null {
    const raw = text(value)?.toLowerCase();
    if (!raw) return null;
    if (raw === "eaten" || raw === "predation" || raw === "killed" || raw === "hunted") return "eaten";
    if (raw === "died_old" || raw === "death_old" || raw === "old_age" || raw === "old") return "died_old";
    if (raw === "starved" || raw === "starvation") return "starved";
    if (raw === "swatted") return "swatted";
    if (raw === "deforested") return "deforested";
    return "other";
}

/** One S1 row (the server's snake_case, or this file's own shape as the web's routes hand it on), or null when it is not whole. */
export function decodeArkCaptureLife(raw: unknown): ArkCaptureLife | null {
    const row = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : null;
    if (!row) return null;
    const field = (snake: string, camel: string) => (row[snake] !== undefined ? row[snake] : row[camel]);
    const captureId = text(field("capture_id", "captureId"))?.toLowerCase() ?? null;
    if (!isArkLifeId(captureId)) return null;
    const rawStatus = row.status;
    const status = rawStatus === "alive" || rawStatus === "recovering" || rawStatus === "gone" || rawStatus === "not_aboard" ? rawStatus : null;
    if (!status) return null;
    const animalId = text(field("animal_id", "animalId"))?.toLowerCase() ?? null;
    const cost = count(field("revive_heart_cost_credits", "reviveCostCredits"));
    const by = field("revived_by", "revivedBy");
    const revivedBy = by === "heart" || by === "recatch" ? by : null;
    return {
        captureId,
        animalId: isArkLifeId(animalId) ? animalId : null,
        status,
        hearts: count(row.hearts),
        arkDayAge: count(field("ark_day_age", "arkDayAge")),
        diedAt: iso(field("died_at", "diedAt")),
        deathKind: arkDeathKind(field("death_kind", "deathKind")),
        killerName: text(field("killer_species_name", "killerName")),
        revivableByHeart: field("revivable_by_heart", "revivableByHeart") === true,
        reviveCostCredits: cost ?? ARK_REVIVE_HEART_CREDITS,
        recatchEligible: field("recatch_eligible", "recatchEligible") === true,
        recatchReason: text(field("recatch_reason_if_not", "recatchReason")),
        revivedAt: iso(field("revived_at", "revivedAt")),
        revivedBy
    };
}

/** The read's rows by capture id, kept to the captures asked about. */
export function decodeArkCaptureLives(raw: unknown, asked: readonly string[]): Record<string, ArkCaptureLife> {
    const wanted = new Set(asked.map((id) => id.toLowerCase()));
    const rows = Array.isArray(raw) ? raw : raw && typeof raw === "object" && Array.isArray((raw as {lives?: unknown}).lives) ? (raw as {lives: unknown[]}).lives : [];
    const out: Record<string, ArkCaptureLife> = {};
    for (const item of rows) {
        const life = decodeArkCaptureLife(item);
        if (life && wanted.has(life.captureId)) out[life.captureId] = life;
    }
    return out;
}

// MARK: Words

export type ArkLifeWords = {
    alive: string;
    aliveDay: string;
    recovering: string;
    notAboard: string;
    gone: string;
    goneEaten: string;
    goneEatenBy: string;
    /** "eaten by an Eagle": the same before a vowel (English; other languages say it once, in both). */
    goneEatenByAn: string;
    goneOld: string;
    goneStarved: string;
    goneSwatted: string;
    goneDeforested: string;
    heartsLabel: string;
    revivedRecatch: string;
    revivedHeart: string;
    /** The dead chat (D4). */
    deadTitle: string;
    reviveButton: string;
    reviveButtonFree: string;
    recatchLine: string;
    recatchButton: string;
    recatchNoLocation: string;
    recatchHint: string;
    /** The revive sheet. */
    reviveTitle: string;
    reviveBody: string;
    reviveBodyFree: string;
    reviveBalance: string;
    reviveConfirm: string;
    reviveCancel: string;
    reviving: string;
    reviveShort: string;
    reviveFailed: string;
    reviveNotRevivable: string;
    /** Story and farewell messages (C5). */
    fromArk: string;
    lastMessage: string;
};

/** English, key by key under any language's missing words (the same as en.json's `companions.ark.lives`, a test says). */
export const ARK_LIFE_WORDS_EN: ArkLifeWords = {
    alive: "Alive in the Ark",
    aliveDay: "Alive in the Ark · day {n}",
    recovering: "Recovering",
    notAboard: "Not on the Ark",
    gone: "Gone · {ago}",
    goneEaten: "Gone · eaten, {ago}",
    goneEatenBy: "Gone · eaten by a {killer}, {ago}",
    goneEatenByAn: "Gone · eaten by an {killer}, {ago}",
    goneOld: "Gone · old age, {ago}",
    goneStarved: "Gone · starved, {ago}",
    goneSwatted: "Gone · swatted, {ago}",
    goneDeforested: "Gone · lost its home, {ago}",
    heartsLabel: "{n} of 3 hearts",
    revivedRecatch: "Revived by your {date} photo",
    revivedHeart: "Revived with a heart",
    deadTitle: "{name} is gone.",
    reviveButton: "Revive · 1 heart ({cost} Credits)",
    reviveButtonFree: "Revive · 1 heart",
    recatchLine: "Or catch another {kind}: a different day, somewhere else",
    recatchButton: "Catch another",
    recatchNoLocation: "Catching another can't revive {name}: its photo has no location.",
    recatchHint: "Catch a {kind} on another day, at least 50 m away, and {name} comes back.",
    reviveTitle: "Revive {name}?",
    reviveBody: "{name} comes back to its island with 1 heart. It costs {cost} Credits.",
    reviveBodyFree: "{name} comes back to its island with 1 heart.",
    reviveBalance: "Your Credits: {balance}",
    reviveConfirm: "Revive",
    reviveCancel: "Not now",
    reviving: "Reviving…",
    reviveShort: "You need {cost} Credits to revive {name}.",
    reviveFailed: "That didn't go through. Try again in a moment.",
    reviveNotRevivable: "{name} can't be revived with a heart.",
    fromArk: "From the Ark",
    lastMessage: "Last message"
};

export function arkLifeWords(raw: unknown): ArkLifeWords {
    const out = {...ARK_LIFE_WORDS_EN};
    if (raw && typeof raw === "object") for (const key of Object.keys(out) as Array<keyof ArkLifeWords>) {
        const value = (raw as Record<string, unknown>)[key];
        if (typeof value === "string" && value.trim()) out[key] = value;
    }
    return out;
}

/** "2 days ago", "3 hours ago", "yesterday" in the reader's language (Intl), from now. */
export function arkLifeAgo(at: string, locale: string, now = Date.now()): string {
    const ms = now - (Date.parse(at) || now);
    const minutes = Math.round(ms / 60_000);
    const rtf = (() => {
        try {
            return new Intl.RelativeTimeFormat(locale || "en", {numeric: "auto"});
        } catch {
            return new Intl.RelativeTimeFormat("en", {numeric: "auto"});
        }
    })();
    if (Math.abs(minutes) < 60) return rtf.format(-Math.max(1, minutes), "minute");
    const hours = Math.round(minutes / 60);
    if (hours < 24) return rtf.format(-hours, "hour");
    const days = Math.round(hours / 24);
    if (days < 60) return rtf.format(-days, "day");
    return rtf.format(-Math.round(days / 30), "month");
}

export type ArkLifeTag = {tone: "alive" | "recovering" | "gone" | "off"; text: string; hearts: number | null};

/** The tag's words for a life (D3). */
export function arkLifeTag(life: ArkCaptureLife, words: ArkLifeWords, locale: string, now = Date.now()): ArkLifeTag {
    switch (life.status) {
        case "alive":
            return {
                tone: "alive",
                text: life.arkDayAge !== null ? fillArkWords(words.aliveDay, {n: life.arkDayAge.toLocaleString(locale || "en")}) : words.alive,
                hearts: life.hearts
            };
        case "recovering":
            return {tone: "recovering", text: words.recovering, hearts: life.hearts};
        case "not_aboard":
            return {tone: "off", text: words.notAboard, hearts: null};
        case "gone": {
            const ago = arkLifeAgo(life.diedAt ?? new Date(now).toISOString(), locale, now);
            const template = life.deathKind === "eaten"
                ? life.killerName ? (/^[aeiou]/i.test(life.killerName) ? words.goneEatenByAn : words.goneEatenBy) : words.goneEaten
                : life.deathKind === "died_old" ? words.goneOld
                    : life.deathKind === "starved" ? words.goneStarved
                        : life.deathKind === "swatted" ? words.goneSwatted
                            : life.deathKind === "deforested" ? words.goneDeforested
                                : words.gone;
            return {tone: "gone", text: fillArkWords(template, {ago, killer: life.killerName ?? ""}), hearts: null};
        }
    }
}

/** "Revived by your 9 Dec photo" / "Revived with a heart" on the card that came back, or null. */
export function arkRevivedNote(life: ArkCaptureLife, words: ArkLifeWords, locale: string): string | null {
    if (life.status === "gone" || !life.revivedBy) return null;
    if (life.revivedBy === "heart") return words.revivedHeart;
    const at = life.revivedAt ? new Date(life.revivedAt) : null;
    let date = "";
    try {
        date = at ? at.toLocaleDateString(locale || "en", {day: "numeric", month: "short"}) : "";
    } catch {
        date = at ? at.toISOString().slice(0, 10) : "";
    }
    return fillArkWords(words.revivedRecatch, {date}).replace(/\s{2,}/g, " ");
}

/** Whether the chat is read-only: S1 says gone, or the server refused a turn with `animal_gone`. */
export function arkChatLocked(life: ArkCaptureLife | null | undefined, refused: boolean): boolean {
    return refused || life?.status === "gone";
}

/** The re-catch line under the bar (D6): the rule, or why it cannot work (no location on either photo). */
export function arkRecatchNote(life: ArkCaptureLife | null | undefined, words: ArkLifeWords, name: string, kind: string): string {
    const reason = life?.recatchReason?.toLowerCase() ?? "";
    if (life && !life.recatchEligible && /location|gps|place/.test(reason)) return fillArkWords(words.recatchNoLocation, {name});
    return fillArkWords(words.recatchHint, {name, kind});
}

// MARK: The revive (S2)

export type ArkReviveCode = "not_gone" | "not_yours" | "not_revivable" | "insufficient_credits" | "unavailable" | "failed";

/** The S2 error a message names, else failed. */
export function arkReviveCode(message: unknown): ArkReviveCode {
    const raw = typeof message === "string" ? message.toLowerCase() : "";
    for (const code of ["insufficient_credits", "not_revivable", "not_yours", "not_gone"] as const) if (raw.includes(code)) return code;
    return "failed";
}

/** A missing function (the read or the revive before its migration): PostgREST's 404 / Postgres 42883. */
export function isMissingArkLivesFunction(error: {code?: string | null; message?: string | null} | null | undefined): boolean {
    if (!error) return false;
    if (error.code === "PGRST202" || error.code === "42883") return true;
    return /could not find the function|does not exist/i.test(error.message ?? "");
}

// MARK: The 409 (S4)

/** The chat server's refusal of a turn to a dead animal (`{code: "animal_gone"}`, HTTP 409). */
export function isAnimalGoneResponse(status: number, body: unknown): boolean {
    if (status !== 409) return false;
    const row = body && typeof body === "object" ? body as Record<string, unknown> : null;
    return row?.code === "animal_gone" || row?.error === "animal_gone";
}

// MARK: Story and farewell messages (C5)

export type ArkMessageKind = "ark_story" | "ark_farewell";

export function arkMessageKind(kind: unknown): ArkMessageKind | null {
    return kind === "ark_story" || kind === "ark_farewell" ? kind : null;
}

/** The stat chip's text ("+2 Speed on your card"), from the row when the server gives one. */
export function arkMessageStatLine(row: unknown): string | null {
    const value = row && typeof row === "object" ? row as Record<string, unknown> : null;
    const direct = text(value?.stat_line);
    if (direct) return direct.slice(0, 80);
    const meta = value?.meta && typeof value.meta === "object" ? value.meta as Record<string, unknown> : null;
    return text(meta?.stat_line)?.slice(0, 80) ?? null;
}

/** Ark Lite, focused on the animal when known (C5: the label's tap). */
export function arkLiteHref(animalId: string | null | undefined, localePrefix = ""): string {
    const id = isArkLifeId(animalId) ? animalId.toLowerCase() : null;
    return `${localePrefix}/ark?view=lite${id ? `&focus=${encodeURIComponent(id)}` : ""}`;
}

// MARK: The store

export type ArkLivesStore = {
    /** undefined: not answered yet; null: no tag (not the reader's, or no read). */
    get(captureId: string): ArkCaptureLife | null | undefined;
    request(captureId: string): void;
    /** A life answered elsewhere (S2's new row): kept as fresh. */
    put(life: ArkCaptureLife): void;
    /** Asked again at the next request (after a revive, a 409). */
    forget(captureId: string): void;
    subscribe(listener: () => void): () => void;
    flush(): Promise<void>;
};

type StoreOptions = {
    /** One call: the lives answered, or null when the call failed or the read is missing. */
    fetchBatch: (ids: string[]) => Promise<Record<string, ArkCaptureLife> | null>;
    now?: () => number;
    setTimer?: (run: () => void, ms: number) => unknown;
};

/** The lives of the cards on screen, asked a page at a time (as `createArkAboardStore`). */
export function createArkLivesStore(options: StoreOptions): ArkLivesStore {
    const now = options.now ?? (() => Date.now());
    const setTimer = options.setTimer ?? ((run: () => void, ms: number) => setTimeout(run, ms));
    const lives = new Map<string, ArkCaptureLife | null>();
    const answeredAt = new Map<string, number>();
    const pending = new Set<string>();
    const inFlight = new Set<string>();
    const listeners = new Set<() => void>();
    let timer = false;
    let backoffUntil = 0;
    const emit = () => listeners.forEach((listener) => listener());
    async function flush() {
        timer = false;
        if (now() < backoffUntil) return;
        const ids = Array.from(pending).slice(0, ARK_LIVES_MAX_BATCH);
        if (!ids.length) return;
        for (const id of ids) {
            pending.delete(id);
            inFlight.add(id);
        }
        const answer = await options.fetchBatch(ids).catch(() => null);
        for (const id of ids) inFlight.delete(id);
        if (!answer) {
            backoffUntil = now() + ARK_LIVES_BACKOFF_MS;
            for (const id of ids) if (!lives.has(id)) lives.set(id, null);
            emit();
            return;
        }
        const at = now();
        for (const id of ids) {
            lives.set(id, answer[id] ?? null);
            answeredAt.set(id, at);
        }
        emit();
        if (pending.size) schedule();
    }
    function schedule() {
        if (timer) return;
        timer = true;
        setTimer(() => void flush(), ARK_LIVES_DEBOUNCE_MS);
    }
    return {
        get: (captureId) => lives.get(captureId.toLowerCase()),
        request(captureId) {
            const id = captureId.toLowerCase();
            if (!isArkLifeId(id) || pending.has(id) || inFlight.has(id)) return;
            const at = answeredAt.get(id);
            if (at !== undefined && now() - at < ARK_LIVES_FRESH_MS) return;
            pending.add(id);
            schedule();
        },
        put(life) {
            lives.set(life.captureId, life);
            answeredAt.set(life.captureId, now());
            emit();
        },
        forget(captureId) {
            answeredAt.delete(captureId.toLowerCase());
        },
        subscribe(listener) {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
        flush
    };
}

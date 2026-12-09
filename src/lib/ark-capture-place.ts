import {ARK_DAYS_PER_REAL_DAY} from "@/lib/ark-time-left-constants";
import {fillPluralWords} from "@/lib/plural-words";
import {arkAgeText, isArkLifeId, type ArkCaptureLife, type ArkLifeWords} from "@/lib/ark-capture-lives";

/**
 * Where a card's animal lives on the Ark and why it is not aboard (3.4 round 3 R4, server S7 `ark_capture_place_v1`,
 * CONTRACT-NOTES "Round 3 server (S7, S8)"). The alive tag's sheet reads it beside S1 for the card it opens on; without
 * it (PGRST202, signed out, a failure) the sheet keeps S1's lines only.
 */

export type ArkPlace = "wild" | "zoo";
export type ArkNotAboardReason = "upkeep_lapsed" | "photo_rule" | "pair_full" | "no_model" | "released_never" | "unknown";

export type ArkCapturePlace = {
    captureId: string;
    animalId: string | null;
    place: ArkPlace | null;
    /** The raw kept area: only "zoo" can be released; "house" / "farm" say "with people". */
    area: "zoo" | "house" | "farm" | null;
    notAboardReason: ArkNotAboardReason | null;
    upkeepCredits: number | null;
    upkeepFreeDays: number | null;
    upkeepPeriodDays: number | null;
    upkeepDueAt: string | null;
    upkeepRenews: boolean | null;
    restoreCredits: number | null;
    releaseCredits: number | null;
    releaseAvailable: boolean | null;
    releaseReasons: string[];
    pro: boolean;
    /** The Ark's clock (S7 reads `voyage_ark_day`: 365 / 14). */
    arkDaysPerRealDay: number;
};

const REASONS: readonly ArkNotAboardReason[] = ["upkeep_lapsed", "photo_rule", "pair_full", "no_model", "released_never", "unknown"];

function int(value: unknown): number | null {
    const n = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : NaN;
    return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
}

function iso(value: unknown): string | null {
    return typeof value === "string" && Number.isFinite(Date.parse(value)) ? value : null;
}

/** One S7 row; null for anything that isn't one. */
export function decodeArkCapturePlace(raw: unknown): ArkCapturePlace | null {
    const row = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : null;
    if (!row) return null;
    const captureId = typeof row.capture_id === "string" ? row.capture_id.toLowerCase() : null;
    if (!isArkLifeId(captureId)) return null;
    const animalId = typeof row.animal_id === "string" && isArkLifeId(row.animal_id.toLowerCase()) ? row.animal_id.toLowerCase() : null;
    const place = row.place === "wild" || row.place === "zoo" ? row.place : null;
    const area = row.area === "zoo" || row.area === "house" || row.area === "farm" ? row.area : null;
    const reason = REASONS.find((value) => value === row.not_aboard_reason) ?? (typeof row.not_aboard_reason === "string" && row.not_aboard_reason ? "unknown" : null);
    const clock = typeof row.ark_days_per_real_day === "number" ? row.ark_days_per_real_day : Number(row.ark_days_per_real_day);
    return {
        captureId,
        animalId,
        place,
        area,
        notAboardReason: reason,
        upkeepCredits: int(row.upkeep_credits),
        upkeepFreeDays: int(row.upkeep_free_days),
        upkeepPeriodDays: int(row.upkeep_period_days),
        upkeepDueAt: iso(row.upkeep_due_at),
        upkeepRenews: typeof row.upkeep_renews === "boolean" ? row.upkeep_renews : null,
        restoreCredits: int(row.restore_credits),
        releaseCredits: int(row.release_credits),
        releaseAvailable: typeof row.release_available === "boolean" ? row.release_available : null,
        releaseReasons: Array.isArray(row.release_reasons) ? row.release_reasons.filter((value): value is string => typeof value === "string") : [],
        pro: row.pro === true,
        arkDaysPerRealDay: Number.isFinite(clock) && clock > 1 ? clock : ARK_DAYS_PER_REAL_DAY
    };
}

/** The rows for the asked ids (others dropped). */
export function decodeArkCapturePlaces(raw: unknown, asked: readonly string[]): Record<string, ArkCapturePlace> {
    const wanted = new Set(asked.map((id) => id.toLowerCase()));
    const out: Record<string, ArkCapturePlace> = {};
    for (const row of Array.isArray(raw) ? raw : []) {
        const place = decodeArkCapturePlace(row);
        if (place && wanted.has(place.captureId)) out[place.captureId] = place;
    }
    return out;
}

/** "One real day is about 26 Ark days" (R12): the server's clock, else the engine's own constant. */
export function arkDaysPerRealDayRounded(place: Pick<ArkCapturePlace, "arkDaysPerRealDay"> | null | undefined): number {
    return Math.round(place?.arkDaysPerRealDay ?? ARK_DAYS_PER_REAL_DAY);
}

/** R12's one line. */
export function arkAgeExplainText(words: Pick<ArkLifeWords, "ageExplain">, place?: Pick<ArkCapturePlace, "arkDaysPerRealDay"> | null, locale = "en"): string {
    return fillPluralWords(words.ageExplain, {n: arkDaysPerRealDayRounded(place)}, locale);
}

/** A date in the reader's language ("12 Dec"). */
export function arkPlaceDate(at: string, locale: string): string {
    const format = (tag: string) => new Intl.DateTimeFormat(tag, {day: "numeric", month: "short"}).format(new Date(at));
    try {
        return format(locale || "en");
    } catch {
        return format("en");
    }
}

export type ArkSheetLines = {
    /** "Lives in the wild" + its body, or null (not living, or no S7). */
    place: {title: string; body: string} | null;
    /** The zoo's upkeep lines. */
    upkeep: string[];
    /** "2 years old", tappable for R12; null when S1 has no age. */
    age: string | null;
    /** Not aboard: why, and what to do. */
    why: string | null;
    action: "restore" | "catch" | "catch_other" | null;
};

/** The sheet's words for a life and (maybe) its place (R4). */
export function arkSheetLines(life: ArkCaptureLife, place: ArkCapturePlace | null, words: ArkLifeWords, locale: string, now = Date.now()): ArkSheetLines {
    const living = life.status === "alive" || life.status === "recovering";
    const age = living && life.arkDayAge !== null ? fillPluralWords(words.ageOld, {age: arkAgeText(life.arkDayAge, locale, "long")}) : null;
    const out: ArkSheetLines = {place: null, upkeep: [], age, why: null, action: null};
    if (living && place?.place) {
        if (place.place === "wild") out.place = {title: words.placeWild, body: words.placeWildBody};
        else if (place.area === "house" || place.area === "farm") out.place = {title: words.placeHome, body: words.placeHomeBody};
        else out.place = {title: words.placeZoo, body: words.placeZooBody};
        if (place.place === "zoo" && place.upkeepCredits !== null) {
            if (place.pro || place.upkeepCredits === 0) out.upkeep.push(words.upkeepPro);
            else {
                out.upkeep.push(fillPluralWords(words.upkeepLine, {credits: place.upkeepCredits, days: place.upkeepPeriodDays ?? 30, free: place.upkeepFreeDays ?? 7}, locale));
                if (place.upkeepDueAt) {
                    const date = arkPlaceDate(place.upkeepDueAt, locale);
                    const due = Date.parse(place.upkeepDueAt) > now;
                    if (place.upkeepRenews) out.upkeep.push(fillPluralWords(words.upkeepNext, {date}));
                    else if (due) out.upkeep.push(fillPluralWords(words.upkeepLeaves, {date}));
                }
            }
        }
    }
    if (life.status === "not_aboard") {
        const reason = place?.notAboardReason ?? null;
        if (reason === "upkeep_lapsed") {
            out.why = words.whyUpkeep;
            out.action = place?.restoreCredits !== null && place?.restoreCredits !== undefined && place.animalId ? "restore" : "catch";
        } else if (reason === "photo_rule") {
            out.why = words.whyPhoto;
            out.action = "catch";
        } else if (reason === "pair_full") {
            out.why = words.whyPairFull;
            out.action = "catch_other";
        } else if (reason === "no_model") {
            out.why = words.whyNoModel;
        } else if (reason === "released_never") {
            out.why = words.whyNever;
            out.action = "catch";
        } else {
            out.why = words.whyUnknown;
            out.action = place ? "catch" : null;
        }
    }
    return out;
}

/** The server's "function is not there" (before S7 is applied): no sheet extras, no retry storm. */
export function isMissingArkPlaceFunction(error: {code?: string | null; message?: string | null} | null | undefined): boolean {
    if (!error) return false;
    return error.code === "PGRST202" || error.code === "42883" || /ark_capture_place_v1/.test(error.message ?? "") && /does not exist|could not find/i.test(error.message ?? "");
}

/** R3: "My animals" opens alive first, then recovering, then gone, then not aboard; unread lives keep their place last. */
export function arkLifeRank(status: ArkCaptureLife["status"] | null | undefined): number {
    return status === "alive" ? 0 : status === "recovering" ? 1 : status === "gone" ? 2 : status === "not_aboard" ? 3 : 4;
}

/** The cards in R3's order, newest first within a status (a stable sort over the newest-first list). */
export function sortByArkLife<T>(items: readonly T[], statusOf: (item: T) => ArkCaptureLife["status"] | null | undefined): T[] {
    return items.map((item, index) => ({item, index, rank: arkLifeRank(statusOf(item))}))
        .sort((a, b) => a.rank - b.rank || a.index - b.index)
        .map((entry) => entry.item);
}

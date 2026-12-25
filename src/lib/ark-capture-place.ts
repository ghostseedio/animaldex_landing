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
    /** `ark_capture_place_v2` (C34-LEVELS): set while this card's living WILD animal came out of the zoo by a release. Null from v1. */
    releasedAt: string | null;
    releasedFrom: "zoo" | null;
    /**
     * `ark_capture_place_v2` (AnimalDex migration 20270225100000, the owner's DECISIONS 684): "extinct_wild" when the Ark itself moved this
     * animal into the zoo because its kind's last wild animal died; null for every other animal and from an older server.
     */
    careReason: string | null;
    /** When that care ends: until then its upkeep is covered, nothing to pay. */
    careUntil: string | null;
};

/** In the zoo's care right now: the Ark put it there (its kind ran out in the wild), not its owner, and the care has not ended. */
export function arkInCare(place: Pick<ArkCapturePlace, "place" | "careReason" | "careUntil"> | null | undefined, now = Date.now()): boolean {
    if (!place || place.place !== "zoo" || place.careReason !== "extinct_wild") return false;
    return place.careUntil === null || Date.parse(place.careUntil) > now;
}

const REASONS: readonly ArkNotAboardReason[] = ["upkeep_lapsed", "photo_rule", "pair_full", "no_model", "released_never", "unknown"];

function int(value: unknown): number | null {
    const n = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : NaN;
    return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
}

function iso(value: unknown): string | null {
    return typeof value === "string" && Number.isFinite(Date.parse(value)) ? value : null;
}

/**
 * One S7 row (the server's snake_case, or this file's own camelCase as `/api/app/ark/place` hands it on: the sheet and
 * the lines decode what the route already decoded, so both spellings are read); null for anything that isn't one.
 */
export function decodeArkCapturePlace(raw: unknown): ArkCapturePlace | null {
    const row = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : null;
    if (!row) return null;
    const field = (snake: string, camel: string) => (row[snake] !== undefined ? row[snake] : row[camel]);
    const captureRaw = field("capture_id", "captureId");
    const captureId = typeof captureRaw === "string" ? captureRaw.toLowerCase() : null;
    if (!isArkLifeId(captureId)) return null;
    const animalRaw = field("animal_id", "animalId");
    const animalId = typeof animalRaw === "string" && isArkLifeId(animalRaw.toLowerCase()) ? animalRaw.toLowerCase() : null;
    const place = row.place === "wild" || row.place === "zoo" ? row.place : null;
    const area = row.area === "zoo" || row.area === "house" || row.area === "farm" ? row.area : null;
    const reasonRaw = field("not_aboard_reason", "notAboardReason");
    const reason = REASONS.find((value) => value === reasonRaw) ?? (typeof reasonRaw === "string" && reasonRaw ? "unknown" : null);
    const clockRaw = field("ark_days_per_real_day", "arkDaysPerRealDay");
    const clock = typeof clockRaw === "number" ? clockRaw : Number(clockRaw);
    const reasons = field("release_reasons", "releaseReasons");
    const renews = field("upkeep_renews", "upkeepRenews");
    const available = field("release_available", "releaseAvailable");
    return {
        captureId,
        animalId,
        place,
        area,
        notAboardReason: reason,
        upkeepCredits: int(field("upkeep_credits", "upkeepCredits")),
        upkeepFreeDays: int(field("upkeep_free_days", "upkeepFreeDays")),
        upkeepPeriodDays: int(field("upkeep_period_days", "upkeepPeriodDays")),
        upkeepDueAt: iso(field("upkeep_due_at", "upkeepDueAt")),
        upkeepRenews: typeof renews === "boolean" ? renews : null,
        restoreCredits: int(field("restore_credits", "restoreCredits")),
        releaseCredits: int(field("release_credits", "releaseCredits")),
        releaseAvailable: typeof available === "boolean" ? available : null,
        releaseReasons: Array.isArray(reasons) ? reasons.filter((value): value is string => typeof value === "string") : [],
        pro: row.pro === true,
        arkDaysPerRealDay: Number.isFinite(clock) && clock > 1 ? clock : ARK_DAYS_PER_REAL_DAY,
        releasedAt: iso(field("released_at", "releasedAt")),
        releasedFrom: field("released_from", "releasedFrom") === "zoo" ? "zoo" : null,
        careReason: typeof field("care_reason", "careReason") === "string" ? String(field("care_reason", "careReason")).trim().toLowerCase() || null : null,
        careUntil: iso(field("care_until", "careUntil"))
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

/** A date in the reader's language ("Dec 12" / "12 Dec"), in the reader's own time zone unless one is given. */
export function arkPlaceDate(at: string, locale: string, timeZone?: string): string {
    const format = (tag: string) => new Intl.DateTimeFormat(tag, {day: "numeric", month: "short", ...(timeZone ? {timeZone} : {})}).format(new Date(at));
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
    /** C34-LEVELS: "Released to the wild on Dec 9", under the Wild line of a released animal. */
    releasedOn: string | null;
};

/** The sheet's words for a life and (maybe) its place (R4). */
export function arkSheetLines(life: ArkCaptureLife, place: ArkCapturePlace | null, words: ArkLifeWords, locale: string, now = Date.now()): ArkSheetLines {
    const living = life.status === "alive" || life.status === "recovering";
    const age = living && life.arkDayAge !== null ? fillPluralWords(words.ageOld, {age: arkAgeText(life.arkDayAge, locale, "long")}) : null;
    const out: ArkSheetLines = {place: null, upkeep: [], age, why: null, action: null, releasedOn: null};
    if (living && place?.place) {
        if (place.place === "wild") {
            out.place = {title: words.placeWild, body: words.placeWildBody};
            if (arkIsReleased(place) && place.releasedAt) out.releasedOn = fillPluralWords(words.releasedOn, {date: arkPlaceDate(place.releasedAt, locale)});
        }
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

/**
 * With `survival_economy` on, zoo upkeep is gone: the place with no price, date or renewal, so every line, tile and
 * choice built from it says only where the animal lives. (`pro` off too: "upkeep free with Pro" is an upkeep line.)
 */
export function withoutZooUpkeep<T extends ArkCapturePlace | null | undefined>(place: T): T {
    return place ? {...place, upkeepCredits: null, upkeepDueAt: null, upkeepRenews: null, pro: false} : place;
}

// MARK: Zoo upkeep, said where it matters (C34-UPKEEPUI, owner 12-09: "is there upcost for keeping zoo animals in the ark? if yes
// why can't i see it being mentioned anywhere"). Every number below is S7's (the price, the free days, the period, the date,
// Pro): nothing is hard-coded. Same wording and rules as the iOS and Android lines (DESIGN.md of the lane).

export type ArkPlaceWords = Pick<ArkLifeWords,
    "placeLineZoo" | "placeLineHome" | "placeLineFarm" | "placeLineWild" | "placeLineCare" | "freeForDays" | "creditsPerMonth" | "creditsEveryDays"
    | "upkeepFreeWithPro" | "freeThenPrice" | "keptUntilThen" | "priceNext" | "tileUpkeepIn" | "tileLeavesIn" | "tileAlive" | "tileZoo" | "tilePet" | "tileFarm" | "tileWild" | "zooToWild">;

/** A fresh capture (its free week, no date) or a card / a chat (with its next date). */
export type ArkPlaceMoment = "reveal" | "dated";

/** A living wild animal that came out of the zoo by a release (S7 v2): its tag says "Zoo → Wild". */
export function arkIsReleased(place: Pick<ArkCapturePlace, "place" | "releasedFrom"> | null | undefined): boolean {
    return place?.place === "wild" && place.releasedFrom === "zoo";
}

/** Pro, or an owner whose upkeep S7 says is nothing: it costs them nothing. */
export function arkUpkeepIsFree(place: Pick<ArkCapturePlace, "upkeepCredits" | "pro">): boolean {
    return place.upkeepCredits === 0 || place.pro;
}

/** "8 Credits a month", or "8 Credits every 14 days" when the period is not a month. */
export function arkPlacePrice(credits: number, periodDays: number | null, words: Pick<ArkPlaceWords, "creditsPerMonth" | "creditsEveryDays">, locale: string): string {
    if (periodDays !== null && periodDays !== 30) return fillPluralWords(words.creditsEveryDays, {credits, days: periodDays}, locale);
    return fillPluralWords(words.creditsPerMonth, {credits}, locale);
}

/** Where a kept animal lives: the zoo, at home or on a farm. */
export function arkPlacePrefix(area: ArkCapturePlace["area"], words: Pick<ArkPlaceWords, "placeLineZoo" | "placeLineHome" | "placeLineFarm">): string {
    return area === "house" ? words.placeLineHome : area === "farm" ? words.placeLineFarm : words.placeLineZoo;
}

/**
 * The one line (reveal, card, chat header), or null while S7 has no place for the card (not living, the read missing).
 * Wild: "Lives in the wild · finds its own food". Zoo: where, then Pro ("upkeep free with Pro"), or the free week and
 * the price on the reveal, or on a card with a date: "8 Credits a month · next Dec 16" when renewal is on, else "kept
 * until Dec 16, then 8 Credits a month" (the animal leaves at the date unless renewed; nothing is charged without it).
 * Upkeep switched off (no price): where it lives and nothing about a price.
 */
export function arkPlaceLine(place: ArkCapturePlace | null | undefined, words: ArkPlaceWords, locale: string, moment: ArkPlaceMoment): string | null {
    if (!place?.place) return null;
    if (place.place === "wild") return words.placeLineWild;
    // The Ark moved it into the zoo (its kind's last wild animal died): say why, and no price while the care runs.
    if (arkInCare(place)) return words.placeLineCare;
    const prefix = arkPlacePrefix(place.area, words);
    if (arkUpkeepIsFree(place) && (place.upkeepCredits !== null || place.pro)) return `${prefix} · ${words.upkeepFreeWithPro}`;
    if (place.upkeepCredits === null) return prefix;
    const price = arkPlacePrice(place.upkeepCredits, place.upkeepPeriodDays, words, locale);
    if (moment === "dated" && place.upkeepDueAt) {
        const date = arkPlaceDate(place.upkeepDueAt, locale);
        return `${prefix} · ${fillPluralWords(place.upkeepRenews === true ? words.priceNext : words.keptUntilThen, {price, date})}`;
    }
    if (place.upkeepFreeDays === null || place.upkeepFreeDays <= 0) return `${prefix} · ${price}`;
    const free = fillPluralWords(words.freeForDays, {days: place.upkeepFreeDays}, locale);
    return `${prefix} · ${fillPluralWords(words.freeThenPrice, {free, price})}`;
}

export type ArkZooHome = "pro" | "choose" | "kept" | "none";

/**
 * The tag sheet's zoo section for a living animal in the ZOO (never at home or on a farm), CLIENT-SPEC 6:
 * `pro` (upkeep free: one line and the release below), `kept` (renewal is on: the "Renews every month" switch), `choose`
 * (renewal off and its date still ahead: "Choose its home", three options, none picked: nothing is ever charged by
 * default), else `none` (upkeep switched off, or past its date).
 */
export function arkZooHome(place: ArkCapturePlace | null | undefined, now = Date.now()): ArkZooHome {
    if (!place || place.place !== "zoo" || place.area !== "zoo") return "none";
    if (arkUpkeepIsFree(place) && (place.upkeepCredits !== null || place.pro)) return "pro";
    if (place.upkeepCredits === null) return "none";
    if (place.upkeepRenews === true) return "kept";
    return place.upkeepDueAt && Date.parse(place.upkeepDueAt) > now ? "choose" : "none";
}

/** The release row's detail: free, the reason it cannot go now, or (the switch off) its price. */
export function arkReleaseDetail(place: Pick<ArkCapturePlace, "releaseCredits" | "releaseAvailable">, words: Pick<ArkLifeWords, "releaseFreeDetail" | "releaseNotNow" | "releaseConfirm">, locale: string): string {
    if (place.releaseAvailable !== true) return words.releaseNotNow;
    if (!place.releaseCredits) return words.releaseFreeDetail;
    return fillPluralWords(words.releaseConfirm, {credits: place.releaseCredits}, locale);
}

/** The reveal's "Release to the wild": a zoo animal (not one at home or on a farm) the server says can go now, with its price read. */
export function arkCanOfferRelease(place: ArkCapturePlace | null | undefined): boolean {
    return Boolean(place && place.place === "zoo" && place.area === "zoo" && place.releaseAvailable === true && place.releaseCredits !== null && place.animalId);
}

/** Within this many days of its date a zoo animal's tile warns. */
export const ARK_TILE_WARN_DAYS = 3;

export type ArkPlaceTile = {text: string; warns: boolean};

/**
 * Where it lives in one word: "Wild", "Zoo", "Zoo → Wild" once released. One kept in a house or on a farm is no zoo animal:
 * "Pet" and "Farm", the companions list's words (26 December: a cat on its sofa read "Zoo"). Null: no place known.
 */
export function arkPlaceWord(place: Pick<ArkCapturePlace, "place" | "area" | "releasedFrom"> | null | undefined, words: Pick<ArkLifeWords, "tileZoo" | "tilePet" | "tileFarm" | "tileWild" | "zooToWild">): string | null {
    if (!place?.place) return null;
    if (arkIsReleased(place)) return words.zooToWild;
    if (place.place === "wild") return words.tileWild;
    return place.area === "house" ? words.tilePet : place.area === "farm" ? words.tileFarm : words.tileZoo;
}

/**
 * The My animals tile's short tag, for an alive card with a place: "Alive · Zoo", "Pet", "Farm" or "Wild", or (a zoo animal that
 * costs upkeep, within 3 days of its date; whole days rounded up, at least 1) "Upkeep in 2 days" when renewal is on, else
 * "Leaves in 2 days": amber. Null keeps the plain compact tag.
 */
export function arkPlaceTile(place: ArkCapturePlace | null | undefined, status: ArkCaptureLife["status"] | null | undefined, words: ArkPlaceWords, locale: string, now = Date.now()): ArkPlaceTile | null {
    if (status !== "alive" || !place?.place) return null;
    // A released animal says where it came from (C34-LEVELS): "Alive · Zoo → Wild".
    if (arkIsReleased(place)) return {text: `${words.tileAlive} · ${arkPlaceWord(place, words)}`, warns: false};
    if (place.place === "zoo" && !arkInCare(place) && !arkUpkeepIsFree(place) && place.upkeepCredits !== null && place.upkeepDueAt) {
        const ms = Date.parse(place.upkeepDueAt) - now;
        if (ms <= ARK_TILE_WARN_DAYS * 86_400_000) {
            const days = Math.max(1, Math.ceil(ms / 86_400_000));
            return {text: fillPluralWords(place.upkeepRenews === true ? words.tileUpkeepIn : words.tileLeavesIn, {n: days}, locale), warns: true};
        }
    }
    return {text: `${words.tileAlive} · ${arkPlaceWord(place, words)}`, warns: false};
}

/** The owner's living zoo animals that cost upkeep, and the earliest date any is due. */
export type ArkZooUpkeepSummary = {animals: number; nextDueAt: string};

/** Profile's row: living zoo animals with upkeep and a date (S7's place is set only while living); null for Pro or none. */
export function arkZooUpkeepSummary(places: readonly ArkCapturePlace[]): ArkZooUpkeepSummary | null {
    let animals = 0;
    let next: string | null = null;
    for (const place of places) {
        if (place.place !== "zoo" || arkInCare(place) || arkUpkeepIsFree(place) || place.upkeepCredits === null || !place.upkeepDueAt) continue;
        animals += 1;
        if (next === null || Date.parse(place.upkeepDueAt) < Date.parse(next)) next = place.upkeepDueAt;
    }
    return animals > 0 && next ? {animals, nextDueAt: next} : null;
}

/** "Zoo upkeep: 3 animals · next due Dec 16". */
export function arkZooUpkeepRow(summary: ArkZooUpkeepSummary | null | undefined, words: {zooUpkeep: string; zooUpkeepNext: string}, locale: string, timeZone?: string): string | null {
    if (!summary || summary.animals <= 0) return null;
    return `${fillPluralWords(words.zooUpkeep, {n: summary.animals}, locale)} · ${fillPluralWords(words.zooUpkeepNext, {date: arkPlaceDate(summary.nextDueAt, locale, timeZone)})}`;
}

/** The server's "function is not there" (before S7 is applied): no sheet extras, no retry storm. */
export function isMissingArkPlaceFunction(error: {code?: string | null; message?: string | null} | null | undefined): boolean {
    if (!error) return false;
    return error.code === "PGRST202" || error.code === "42883" || /ark_capture_place_v[12]/.test(error.message ?? "") && /does not exist|could not find/i.test(error.message ?? "");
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

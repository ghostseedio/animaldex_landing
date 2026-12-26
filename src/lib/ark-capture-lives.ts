/**
 * 3.4 Companions (AnimalDex-work/app34-companions/SPEC.md): whether each of the owner's cards' animals is alive in the
 * Ark, and the dead chat's revive. The web's side of the server reads S1 and S2. Pure.
 *
 * Shapes as live on production (AnimalDex migrations 20270119100000–20270119140000, CONTRACT-NOTES.md):
 * - S1 `ark_capture_lives_v1(p_capture_ids uuid[])`, signed in only (the reader's own captures among the ids, at most
 *   500): status alive | recovering | gone | not_aboard, hearts / hearts_max, ark_day_age, died_at, death_kind (eaten,
 *   starved, died_old, deforested, swatted), killer_species_name, revivable_by_heart, revive_heart_cost_credits (5),
 *   recatch_eligible + recatch_reason_if_not (not_gone | not_revivable | hearts_off | no_location), the latest revive
 *   (revived_at, revived_by heart | recatch, revived_by_capture_id, revived_by_captured_at), recover_cause + returns_at.
 * - S2 `ark_revive_with_heart_v1(p_capture_id uuid)`: spends the card's spare heart, else 5 Credits; answers the card's
 *   new S1 row. Errors (the message is the code): not_authenticated, not_yours, not_gone, not_revivable,
 *   insufficient_credits.
 * - C5 `ark_story_meta_v1(p_message_ids uuid[])` (at most 200): per `ark_story` / `ark_farewell` message its animal,
 *   card, worth and stat_gains [{stat, points}]: one chip per stat, "+1 Speed on your card".
 *
 * The tag (D3): "Alive in the Ark · 2 years old" (+ hearts), "Recovering", "Gone · eaten by a Lion, 2 days ago", "Not
 * on the Ark"; the short form where room is tight ("Alive · 2 yrs", "Gone"), the full line on tap. The age is always in
 * words (round 2): under 60 Ark days "N days old", under 730 "N months old" (days / 30), else "N years old"
 * (days / 365); never the raw Ark day. No read (a failure, signed out): no tag.
 * The dead chat (D4): the composer gives way to the revive bar. The server's own refusal (S4, HTTP 409
 * `{code: "animal_gone"}`) shows the bar too, even before S1 says so.
 */

import {survival36Words} from "@/lib/survival-36-words";
import {heldHearts} from "@/lib/heart-numbers";
import {fillPluralWords} from "@/lib/plural-words";

export type ArkCaptureLifeStatus = "alive" | "recovering" | "gone" | "not_aboard";
export type ArkDeathKind = "eaten" | "died_old" | "died_unknown" | "starved" | "swatted" | "deforested" | "other";
/** Why a re-catch cannot revive it (S1 `recatch_reason_if_not`); null when it can. */
export type ArkRecatchReason = "not_gone" | "not_revivable" | "hearts_off" | "no_location";

export type ArkCaptureLife = {
    captureId: string;
    animalId: string | null;
    status: ArkCaptureLifeStatus;
    hearts: number | null;
    /** One of `hearts` is a half now: a serious wound is still open. Absent: whole hearts. */
    half?: boolean;
    heartsMax: number;
    /** The Ark day of its life aboard (1 on arrival; a gone one's, on the day it died). Shown only as words. */
    arkDayAge: number | null;
    diedAt: string | null;
    deathKind: ArkDeathKind | null;
    killerName: string | null;
    revivableByHeart: boolean;
    /** The price of the heart when there is no spare one (S1 says 5); `arkReviveCharge` is what it costs now. */
    reviveCostCredits: number;
    recatchEligible: boolean;
    recatchReason: ArkRecatchReason | null;
    revivedAt: string | null;
    revivedBy: "heart" | "recatch" | null;
    revivedByCaptureId: string | null;
    /** When the re-catch photo was taken: "Revived by your [date] photo". */
    revivedByCapturedAt: string | null;
    recoverCause: string | null;
    /** A recovering animal's return, as wall-clock time. */
    returnsAt: string | null;
    speciesProfileId: string | null;
};

/** The price of a heart (D5: the existing `debate_heal_one_heart`), when the read does not say. */
export const ARK_REVIVE_HEART_CREDITS = 5;
/** The web route takes at most this many ids per call (the server's own limit is 500). */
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

/** The server's death kinds (S1 `death_kind`); one it does not have yet reads as "other" (the plain "Gone"). */
export function arkDeathKind(value: unknown): ArkDeathKind | null {
    const raw = text(value)?.toLowerCase();
    if (!raw) return null;
    return raw === "eaten" || raw === "died_old" || raw === "died_unknown" || raw === "starved" || raw === "swatted" || raw === "deforested" ? raw : "other";
}

/** S1 `recatch_reason_if_not`: one of the four, or null (none, or a reason this client does not know). */
export function arkRecatchReason(value: unknown): ArkRecatchReason | null {
    return value === "not_gone" || value === "not_revivable" || value === "hearts_off" || value === "no_location" ? value : null;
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
    const id = (value: unknown) => {
        const raw = text(value)?.toLowerCase() ?? null;
        return isArkLifeId(raw) ? raw : null;
    };
    const hearts = count(row.hearts);
    const heartsMax = count(field("hearts_max", "heartsMax")) || 3;
    return {
        captureId,
        animalId: isArkLifeId(animalId) ? animalId : null,
        status,
        hearts: hearts === null ? null : Math.min(hearts, heartsMax),
        ...(status === "alive" && row.half === true ? {half: true} : {}),
        heartsMax,
        arkDayAge: count(field("ark_day_age", "arkDayAge")),
        diedAt: iso(field("died_at", "diedAt")),
        deathKind: arkDeathKind(field("death_kind", "deathKind")),
        killerName: text(field("killer_species_name", "killerName")),
        revivableByHeart: field("revivable_by_heart", "revivableByHeart") === true,
        reviveCostCredits: cost ?? ARK_REVIVE_HEART_CREDITS,
        recatchEligible: field("recatch_eligible", "recatchEligible") === true,
        recatchReason: arkRecatchReason(field("recatch_reason_if_not", "recatchReason")),
        revivedAt: iso(field("revived_at", "revivedAt")),
        revivedBy,
        revivedByCaptureId: id(field("revived_by_capture_id", "revivedByCaptureId")),
        revivedByCapturedAt: iso(field("revived_by_captured_at", "revivedByCapturedAt")),
        recoverCause: text(field("recover_cause", "recoverCause")),
        returnsAt: iso(field("returns_at", "returnsAt")),
        speciesProfileId: id(field("species_profile_id", "speciesProfileId"))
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
    /** "Alive in the Ark · {age}", the age as `ageOld` ("2 years old"). */
    aliveAge: string;
    /** "{age} old" around the reader's language's own "2 years" (Intl, which knows each language's plurals). */
    ageOld: string;
    /** The short tag (a chat header): "Alive · {age}" with the short age ("2 yrs"), "Gone", "Not aboard". */
    aliveShort: string;
    goneShort: string;
    notAboardShort: string;
    recovering: string;
    /** "Recovering · back {when}" ("in 5 hours", "tomorrow"). */
    recoveringBack: string;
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
    /** Why neither a heart nor a re-catch can bring it back (`not_revivable`), or reviving is off (`hearts_off`). */
    reasonNotRevivable: string;
    reasonHeartsOff: string;
    /** The revive sheet. */
    reviveTitle: string;
    reviveBody: string;
    reviveBodyFree: string;
    reviveBalance: string;
    /** R6: one line under a paid revive, about the monthly plan only (the yearly plan's 42 come once a year). */
    reviveProMonthly: string;
    reviveConfirm: string;
    reviveCancel: string;
    reviving: string;
    reviveShort: string;
    reviveFailed: string;
    reviveNotRevivable: string;
    /** Each bundle's own `ark.hearts.getCredits` (the existing string): opens the Credit store when short. */
    getCredits: string;
    /** Story and farewell messages (C5). */
    fromArk: string;
    lastMessage: string;
    /** One chip per stat the moment earned: "+{n} {stat} on your card". */
    statChip: string;
    statDominance: string;
    statSpeed: string;
    statSize: string;
    statIntelligence: string;
    /** Round 3 (R4/R12): the tag's sheet. */
    sheetClose: string;
    placeWild: string;
    placeWildBody: string;
    placeZoo: string;
    placeZooBody: string;
    placeHome: string;
    placeHomeBody: string;
    upkeepLine: string;
    upkeepPro: string;
    upkeepNext: string;
    upkeepLeaves: string;
    ageHow: string;
    ageExplain: string;
    whyUpkeep: string;
    whyPhoto: string;
    whyPairFull: string;
    whyNoModel: string;
    whyNever: string;
    whyUnknown: string;
    restoreButton: string;
    restoreButtonFree: string;
    restoreTitle: string;
    restoreBody: string;
    restoreConfirm: string;
    restoreDone: string;
    restoreShort: string;
    catchOther: string;
    releaseButton: string;
    releaseTitle: string;
    releaseBody: string;
    releaseConfirm: string;
    releaseDone: string;
    releaseNotNow: string;
    releaseShort: string;
    /** R2 (the reveal's last screen) and R3 (Collection opens on My animals). */
    revealAlive: string;
    revealTalk: string;
    collectionMine: string;
    collectionSpecies: string;
    collectionEmpty: string;
    collectionCatch: string;
    /** C34-UPKEEPUI: where it lives and what it costs, said on the reveal, the card, the chat header and My animals. Numbers are S7's. */
    placeLineZoo: string;
    placeLineHome: string;
    placeLineFarm: string;
    placeLineWild: string;
    /** The Ark line on a card whose animal the Ark moved into zoo care (its kind's last wild animal died; no upkeep while it lasts). */
    placeLineCare: string;
    /** "free for {days} days" (a plural on `days`). */
    freeForDays: string;
    /** "{credits} Credits a month" (a plural on `credits`). */
    creditsPerMonth: string;
    /** "{credits} Credits every {days} days": for a period that is not a month. */
    creditsEveryDays: string;
    upkeepFreeWithPro: string;
    /** "{free}, then {price}" */
    freeThenPrice: string;
    /** "kept until {date}, then {price}" */
    keptUntilThen: string;
    /** "{price} · next {date}" */
    priceNext: string;
    releaseWild: string;
    /** The My animals tile within 3 days of the date: "Upkeep in {n} days" (renewing) / "Leaves in {n} days" (not). */
    tileUpkeepIn: string;
    tileLeavesIn: string;
    /** The tile's "Alive · Zoo" / "Alive · Wild". */
    tileAlive: string;
    tileZoo: string;
    /** Kept in a house or on a farm (the companions list's and Stats' words). */
    tilePet: string;
    tileFarm: string;
    tileWild: string;
    /** C34-LEVELS: a released animal's tag says "Alive · Zoo → Wild", its sheet "Released to the wild on {date}". */
    zooToWild: string;
    releasedOn: string;
    /** C34-LEVELS: the zoo choices in the tag's sheet (a living zoo animal; CLIENT-SPEC 6). */
    chooseHome: string;
    freeWeekEnds: string;
    keepZoo: string;
    /** "{price} after its free week. Stop any time." ({price} = "8 Credits a month"). */
    keepZooDetail: string;
    /** The release row's detail while the release is free. */
    releaseFreeDetail: string;
    releaseForFree: string;
    leaveArk: string;
    leaveArkDetail: string;
    leavesOnToast: string;
    renewsMonthly: string;
    /** "Next: {date} · {price}" */
    renewNext: string;
    /** C34-PROFILE: why a zoo animal can't be released, one line in place of the button (lib/ark-release-refusal.ts). */
    releaseAlone: string;
    releaseLater: string;
    releaseRecovering: string;
    releaseCareWait: string;
    releasePairFull: string;
    releaseKindFull: string;
    releasePredatorsFull: string;
    releaseCooldownDay: string;
    releaseCooldownKind: string;
    releaseInTrade: string;
    releaseUnder13: string;
    releaseWithPeople: string;
    /** C34-FOLLOWUPS 4: "Back into the zoo" for a released animal. The button (a plural on `credits`), its title (also the Pro button's label), the two bodies (Pro says upkeep is free) and the done line. */
    zooReturnButton: string;
    zooReturnTitle: string;
    zooReturnBody: string;
    zooReturnBodyPro: string;
    zooReturnDone: string;
};

/** English, key by key under any language's missing words (the same as en.json's `companions.ark.lives`, a test says). */
export const ARK_LIFE_WORDS_EN: ArkLifeWords = {
    alive: "Alive in the Ark",
    aliveAge: "Alive in the Ark · {age}",
    ageOld: "{age} old",
    aliveShort: "Alive · {age}",
    goneShort: "Gone",
    notAboardShort: "Not aboard",
    recovering: "Recovering",
    recoveringBack: "Recovering · back {when}",
    notAboard: "Not on the Ark",
    gone: "Gone · {ago}",
    goneEaten: "Gone · eaten, {ago}",
    goneEatenBy: "Gone · eaten by a {killer}, {ago}",
    goneEatenByAn: "Gone · eaten by an {killer}, {ago}",
    goneOld: "Gone · old age, {ago}",
    goneStarved: "Gone · starved, {ago}",
    goneSwatted: "Gone · swatted, {ago}",
    goneDeforested: "Gone · lost its home, {ago}",
    heartsLabel: "{n} of {max} hearts",
    revivedRecatch: "Revived by your {date} photo",
    revivedHeart: "Revived with a heart",
    deadTitle: "{name} is gone.",
    reviveButton: "Revive · 1 heart ({cost, plural, one {# Credit} other {# Credits}})",
    reviveButtonFree: "Revive · 1 heart",
    recatchLine: "Or catch another {kind}: a different day, somewhere else",
    recatchButton: "Catch another",
    recatchNoLocation: "Catching another can't revive {name}: its photo has no location.",
    recatchHint: "Catch a {kind} on another day, at least 50 m away, and {name} comes back.",
    reasonNotRevivable: "{name} can't come back from this card.",
    reasonHeartsOff: "Bringing animals back is paused right now.",
    reviveTitle: "Revive {name}?",
    reviveBody: "{name} comes back to its island with 1 heart. It costs {cost, plural, one {# Credit} other {# Credits}}.",
    reviveBodyFree: "{name} comes back to its island with 1 heart.",
    reviveBalance: "Your Credits: {balance}",
    reviveProMonthly: "Pro monthly includes {credits, plural, one {# Credit} other {# Credits}} every month.",
    reviveConfirm: "Revive",
    reviveCancel: "Not now",
    reviving: "Reviving…",
    reviveShort: "You need {cost, plural, one {# Credit} other {# Credits}} to revive {name}.",
    reviveFailed: "That didn't go through. Try again in a moment.",
    reviveNotRevivable: "{name} can't be revived with a heart.",
    getCredits: "Get Credits",
    fromArk: "From the Ark",
    lastMessage: "Last message",
    statChip: "+{n} {stat} on your card",
    statDominance: "Dominance",
    statSpeed: "Speed",
    statSize: "Size",
    statIntelligence: "Intelligence",
    sheetClose: "Close",
    placeWild: "Lives in the wild",
    placeWildBody: "It finds its own food, and it can be hunted.",
    placeZoo: "Lives in the zoo",
    placeZooBody: "Keepers feed it, and it is safe.",
    placeHome: "Lives with people",
    placeHomeBody: "People feed it, and it is safe.",
    upkeepLine: "Upkeep: {credits, plural, one {# Credit} other {# Credits}} every {days, plural, one {# day} other {# days}}, after {free, plural, one {# free day} other {# free days}}.",
    upkeepPro: "Upkeep is free with Pro.",
    upkeepNext: "Next upkeep: {date}.",
    upkeepLeaves: "It leaves the Ark on {date} unless its upkeep is paid.",
    ageHow: "How Ark ages work",
    ageExplain: "The Ark runs faster than real life: one real day is about {n, plural, one {# Ark day} other {# Ark days}}, so animals live whole lives in weeks.",
    whyUpkeep: "It left the Ark when its upkeep wasn't paid. Its card is still yours.",
    whyPhoto: "Only animals whose photo can show on the Ark live there, and this photo can't.",
    whyPairFull: "You already have a pair of its kind on the Ark. Catch a different animal to add a new one.",
    whyNoModel: "Its kind isn't on the Ark yet. It comes aboard by itself once it is.",
    whyNever: "This photo couldn't bring an animal aboard. Catch another to add one.",
    whyUnknown: "It isn't living on the Ark right now.",
    restoreButton: "Bring it back · {credits, plural, one {# Credit} other {# Credits}}",
    restoreButtonFree: "Bring it back · free with Pro",
    restoreTitle: "Bring {name} back to the Ark?",
    restoreBody: "It stays on the Ark for {days, plural, one {# day} other {# days}}, and its upkeep renews after that. You can stop it any time.",
    restoreConfirm: "Bring it back",
    restoreDone: "{name} is back on the Ark.",
    restoreShort: "You need {credits, plural, one {# Credit} other {# Credits}} to bring {name} back.",
    catchOther: "Catch a different animal",
    releaseButton: "Release to the wild · {credits, plural, one {# Credit} other {# Credits}}",
    releaseTitle: "Release {name} to the wild?",
    releaseBody: "It leaves the zoo and lives free. Zoo-raised animals struggle at first, and there is no refund once it is released.",
    releaseConfirm: "Release · {credits, plural, one {# Credit} other {# Credits}}",
    releaseDone: "{name} lives free in the wild now.",
    releaseNotNow: "It can't be released right now.",
    releaseShort: "You need {credits, plural, one {# Credit} other {# Credits}} to release {name}.",
    revealAlive: "{name} is now alive in the Ark",
    revealTalk: "Talk to it",
    collectionMine: "My animals",
    collectionSpecies: "All species",
    collectionEmpty: "No animals yet. Catch your first one, and it comes to life in the Ark.",
    collectionCatch: "Catch an animal",
    placeLineZoo: "Lives in the Ark zoo",
    placeLineHome: "Lives at home in the Ark",
    placeLineFarm: "Lives on a farm in the Ark",
    placeLineWild: "Lives in the wild · finds its own food",
    placeLineCare: "In the zoo's care · its kind ran out in the wild",
    freeForDays: "{days, plural, one {free for # day} other {free for # days}}",
    creditsPerMonth: "{credits, plural, one {# Credit a month} other {# Credits a month}}",
    creditsEveryDays: "{credits} Credits every {days} days",
    upkeepFreeWithPro: "upkeep free with Pro",
    freeThenPrice: "{free}, then {price}",
    keptUntilThen: "kept until {date}, then {price}",
    priceNext: "{price} · next {date}",
    releaseWild: "Release to the wild",
    tileUpkeepIn: "{n, plural, one {Upkeep in # day} other {Upkeep in # days}}",
    tileLeavesIn: "{n, plural, one {Leaves in # day} other {Leaves in # days}}",
    tileAlive: "Alive",
    tileZoo: "Zoo",
    tilePet: "Pet",
    tileFarm: "Farm",
    tileWild: "Wild",
    zooToWild: "Zoo → Wild",
    releasedOn: "Released to the wild on {date}",
    chooseHome: "Choose its home",
    freeWeekEnds: "Its free days end on {date}.",
    keepZoo: "Keep in the zoo",
    keepZooDetail: "{price} after its free days. Stop any time.",
    releaseFreeDetail: "Free · it finds its own food and earns more XP",
    releaseForFree: "Release for free",
    leaveArk: "Let it leave the Ark",
    leaveArkDetail: "On {date}. Its card stays, and you can bring it back.",
    leavesOnToast: "It leaves the Ark on {date}.",
    renewsMonthly: "Renews every month",
    renewNext: "Next: {date} · {price}",
    releaseAlone: "It's the only {animal} in the Ark, so it can't be released yet. Once another arrives, you can.",
    releaseLater: "It can't be released right now. Try again in a few days.",
    releaseRecovering: "It's recovering. Once it's well again, you can release it.",
    releaseCareWait: "It's still settling in after coming back. You can release it from {date}.",
    releasePairFull: "You already have two {animal} in the wild, the most one player can have.",
    releaseKindFull: "The wild has as many {animal} as it can feed. Once there's room, you can release it.",
    releasePredatorsFull: "The wild has as many hunters as it can feed right now. Try again later.",
    releaseCooldownDay: "One release a day. You can release again {time}.",
    releaseCooldownKind: "One release of each kind a week. Next one {date}.",
    releaseInTrade: "It's part of a trade right now.",
    releaseUnder13: "Releasing animals needs an account for 13 and over.",
    releaseWithPeople: "It lives with people, so it stays in town.",
    zooReturnButton: "{credits, plural, one {Back into the zoo · # Credit} other {Back into the zoo · # Credits}}",
    zooReturnTitle: "Back into the zoo",
    zooReturnBody: "It leaves the wild and goes back into a zoo enclosure. This pays its first month of zoo upkeep.",
    zooReturnBodyPro: "It leaves the wild and goes back into a zoo enclosure. Zoo upkeep is free with Pro.",
    zooReturnDone: "Back in the zoo"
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

/** The age rule (round 2): under 60 Ark days in days, under 730 in months (days / 30), else in years (days / 365). */
export function arkAgeUnit(days: number): {unit: "day" | "month" | "year"; n: number} {
    const d = Math.max(1, Math.floor(days));
    if (d < 60) return {unit: "day", n: d};
    if (d < 730) return {unit: "month", n: Math.floor(d / 30)};
    return {unit: "year", n: Math.floor(d / 365)};
}

/** "2 years" / "2 yrs" in the reader's language (Intl's units carry each language's plural forms). */
export function arkAgeText(days: number, locale: string, display: "long" | "short"): string {
    const {unit, n} = arkAgeUnit(days);
    const format = (tag: string) => new Intl.NumberFormat(tag, {style: "unit", unit, unitDisplay: display}).format(n);
    try {
        return format(locale || "en");
    } catch {
        return format("en");
    }
}

/** "in 5 hours", "tomorrow" (Intl), from now. */
function arkLifeIn(at: string, locale: string, now: number): string {
    const minutes = Math.max(1, Math.round(((Date.parse(at) || now) - now) / 60_000));
    const rtf = (() => {
        try {
            return new Intl.RelativeTimeFormat(locale || "en", {numeric: "auto"});
        } catch {
            return new Intl.RelativeTimeFormat("en", {numeric: "auto"});
        }
    })();
    if (minutes < 60) return rtf.format(minutes, "minute");
    const hours = Math.round(minutes / 60);
    if (hours < 24) return rtf.format(hours, "hour");
    return rtf.format(Math.round(hours / 24), "day");
}

/** `hearts` as drawn: 2.5 is two and a half. */
export type ArkLifeTag = {tone: "alive" | "recovering" | "gone" | "off"; text: string; short: string; hearts: number | null};

/**
 * The tag's words for a life (D3): the full line and the short form. `released` (C34-LEVELS: S7 says its living wild animal
 * came out of the zoo by a release) reads "Alive · Zoo → Wild" + " · " + the age words; the short form drops the age.
 */
export function arkLifeTag(life: ArkCaptureLife, words: ArkLifeWords, locale: string, now = Date.now(), released = false): ArkLifeTag {
    switch (life.status) {
        case "alive": {
            const days = life.arkDayAge;
            const hearts = life.hearts === null ? null : heldHearts(life.hearts, life.half);
            if (released) {
                const lead = `${words.tileAlive} · ${words.zooToWild}`;
                return {
                    tone: "alive",
                    text: days !== null && days > 0 ? `${lead} · ${fillPluralWords(words.ageOld, {age: arkAgeText(days, locale, "long")})}` : lead,
                    short: lead,
                    hearts
                };
            }
            return {
                tone: "alive",
                text: days !== null && days > 0 ? fillPluralWords(words.aliveAge, {age: fillPluralWords(words.ageOld, {age: arkAgeText(days, locale, "long")})}) : words.alive,
                short: days !== null && days > 0 ? fillPluralWords(words.aliveShort, {age: arkAgeText(days, locale, "short")}) : words.alive,
                hearts
            };
        }
        case "recovering": {
            const back = life.returnsAt && Date.parse(life.returnsAt) > now ? fillPluralWords(words.recoveringBack, {when: arkLifeIn(life.returnsAt, locale, now)}) : words.recovering;
            return {tone: "recovering", text: back, short: words.recovering, hearts: life.hearts};
        }
        case "not_aboard":
            return {tone: "off", text: words.notAboard, short: words.notAboardShort, hearts: null};
        case "gone": {
            const ago = arkLifeAgo(life.diedAt ?? new Date(now).toISOString(), locale, now);
            const template = life.deathKind === "eaten"
                ? life.killerName ? (/^[aeiou]/i.test(life.killerName) ? words.goneEatenByAn : words.goneEatenBy) : words.goneEaten
                : life.deathKind === "died_old" ? words.goneOld
                    : life.deathKind === "starved" ? words.goneStarved
                        : life.deathKind === "swatted" ? words.goneSwatted
                            : life.deathKind === "deforested" ? words.goneDeforested
                                : words.gone;
            // "Cause not known" is said in the two languages it is written in; elsewhere the plain "Gone".
            const unsaid = life.deathKind === "died_unknown" && /^(en|id)\b/i.test(locale);
            return {tone: "gone", text: unsaid ? survival36Words(locale).goneUnknown : fillPluralWords(template, {ago, killer: life.killerName ?? ""}), short: words.goneShort, hearts: null};
        }
    }
}

/** "Revived by your 9 Dec photo" (the re-catch photo's date) / "Revived with a heart" on the card that came back, or null. */
export function arkRevivedNote(life: ArkCaptureLife, words: ArkLifeWords, locale: string): string | null {
    if (life.status === "gone" || !life.revivedBy) return null;
    if (life.revivedBy === "heart") return words.revivedHeart;
    const when = life.revivedByCapturedAt ?? life.revivedAt;
    const at = when ? new Date(when) : null;
    let date = "";
    try {
        date = at ? at.toLocaleDateString(locale || "en", {day: "numeric", month: "short"}) : "";
    } catch {
        date = at ? at.toISOString().slice(0, 10) : "";
    }
    return fillPluralWords(words.revivedRecatch, {date}).replace(/\s{2,}/g, " ");
}

/** Whether the chat is read-only: S1 says gone, or the server refused a turn with `animal_gone`. */
export function arkChatLocked(life: ArkCaptureLife | null | undefined, refused: boolean): boolean {
    return refused || life?.status === "gone";
}

/**
 * The re-catch line under the bar (D6), by S1's reason: eligible (or no read): the rule and "Catch another";
 * `no_location`: the photo has no location; `not_revivable`: this card cannot bring it back; `hearts_off`: reviving is
 * paused. Only the eligible case (or an unknown one) offers "Catch another".
 */
export function arkRecatchNote(life: ArkCaptureLife | null | undefined, words: ArkLifeWords, name: string, kind: string): {note: string; offer: boolean} {
    if (!life || life.recatchEligible || !life.recatchReason || life.recatchReason === "not_gone") {
        return {note: fillPluralWords(words.recatchHint, {name, kind}), offer: true};
    }
    if (life.recatchReason === "no_location") return {note: fillPluralWords(words.recatchNoLocation, {name}), offer: false};
    if (life.recatchReason === "hearts_off") return {note: words.reasonHeartsOff, offer: false};
    return {note: fillPluralWords(words.reasonNotRevivable, {name}), offer: false};
}

/** What a heart revive costs now (S2): nothing with a spare heart on the card, else the heart's price. */
export function arkReviveCharge(life: ArkCaptureLife | null | undefined): number {
    if (!life) return ARK_REVIVE_HEART_CREDITS;
    return (life.hearts ?? 0) >= 1 ? 0 : life.reviveCostCredits;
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

/** The chat's refusal body, exactly as the server's (`supabase/functions/_shared/ark-chat-lock.ts` `animalGoneBody`). */
export function arkAnimalGoneBody(captureId: string): {code: "animal_gone"; error: "animal_gone"; capture_id: string} {
    return {code: "animal_gone", error: "animal_gone", capture_id: captureId};
}

/** The chat server's refusal of a turn to a dead animal (`{code: "animal_gone"}`, HTTP 409). */
export function isAnimalGoneResponse(status: number, body: unknown): boolean {
    if (status !== 409) return false;
    const row = body && typeof body === "object" ? body as Record<string, unknown> : null;
    return row?.code === "animal_gone" || row?.error === "animal_gone";
}

// MARK: Story and farewell messages (C5)

/** `ark_peril` (ARK-PERIL): it is in danger now, or how that danger ended; its warning card comes from `ark_peril_cards_v1`. */
export type ArkMessageKind = "ark_story" | "ark_farewell" | "ark_peril";

export function arkMessageKind(kind: unknown): ArkMessageKind | null {
    return kind === "ark_story" || kind === "ark_farewell" || kind === "ark_peril" ? kind : null;
}

export type ArkStatGain = {stat: "dominance" | "speed" | "size" | "intelligence"; points: number};
export type ArkStoryMeta = {messageId: string; kind: ArkMessageKind; animalId: string | null; captureId: string | null; worth: string | null; statGains: ArkStatGain[]};

/** The server takes at most this many message ids per `ark_story_meta_v1` call. */
export const ARK_STORY_META_MAX = 200;

/** `ark_story_meta_v1` rows (or this file's own shape, as the web route hands them on), by message id. */
export function decodeArkStoryMeta(raw: unknown): Record<string, ArkStoryMeta> {
    const rows = Array.isArray(raw) ? raw : raw && typeof raw === "object" && Array.isArray((raw as {meta?: unknown}).meta) ? (raw as {meta: unknown[]}).meta : [];
    const out: Record<string, ArkStoryMeta> = {};
    for (const item of rows) {
        const row = item && typeof item === "object" ? item as Record<string, unknown> : null;
        if (!row) continue;
        const field = (snake: string, camel: string) => (row[snake] !== undefined ? row[snake] : row[camel]);
        const messageId = text(field("message_id", "messageId"))?.toLowerCase() ?? null;
        const kind = arkMessageKind(row.kind);
        if (!isArkLifeId(messageId) || !kind) continue;
        const id = (value: unknown) => {
            const v = text(value)?.toLowerCase() ?? null;
            return isArkLifeId(v) ? v : null;
        };
        const gains = field("stat_gains", "statGains");
        const statGains = (Array.isArray(gains) ? gains : []).flatMap((gain): ArkStatGain[] => {
            const g = gain && typeof gain === "object" ? gain as Record<string, unknown> : null;
            const stat = g?.stat;
            const points = count(g?.points);
            if ((stat !== "dominance" && stat !== "speed" && stat !== "size" && stat !== "intelligence") || !points) return [];
            return [{stat, points}];
        });
        out[messageId] = {messageId, kind, animalId: id(field("animal_id", "animalId")), captureId: id(field("capture_id", "captureId")), worth: text(row.worth), statGains};
    }
    return out;
}

/** One chip per stat: "+1 Speed on your card". */
export function arkStatChips(gains: readonly ArkStatGain[], words: ArkLifeWords, locale = "en"): string[] {
    const names: Record<ArkStatGain["stat"], string> = {dominance: words.statDominance, speed: words.statSpeed, size: words.statSize, intelligence: words.statIntelligence};
    return gains.map((gain) => fillPluralWords(words.statChip, {n: gain.points, stat: names[gain.stat]}, locale || "en"));
}

/** Ark Lite, focused on the animal when known (C5: the label's tap). */
export function arkLiteHref(animalId: string | null | undefined, localePrefix = ""): string {
    const id = isArkLifeId(animalId) ? animalId.toLowerCase() : null;
    return `${localePrefix}/ark?view=lite${id ? `&focus=${encodeURIComponent(id)}` : ""}`;
}

// MARK: The store

/** What a batched, kept-fresh read per card looks like (the lives, and C34-UPKEEPUI's places). */
export type ArkBatchStore<T> = {
    /** undefined: not answered yet; null: no tag (not the reader's, or no read). */
    get(captureId: string): T | null | undefined;
    request(captureId: string): void;
    /** A row answered elsewhere (S2's new life row): kept as fresh. */
    put(row: T): void;
    /** Asked again at the next request (after a revive, a 409). */
    forget(captureId: string): void;
    subscribe(listener: () => void): () => void;
    flush(): Promise<void>;
};

export type ArkLivesStore = ArkBatchStore<ArkCaptureLife>;

type BatchStoreOptions<T> = {
    /** One call: the rows answered, or null when the call failed or the read is missing. */
    fetchBatch: (ids: string[]) => Promise<Record<string, T> | null>;
    now?: () => number;
    setTimer?: (run: () => void, ms: number) => unknown;
};
type StoreOptions = BatchStoreOptions<ArkCaptureLife>;

/** The lives of the cards on screen, asked a page at a time (as `createArkAboardStore`). */
export function createArkLivesStore(options: StoreOptions): ArkLivesStore {
    return createArkBatchStore<ArkCaptureLife>(options);
}

/** Any per-card read (S1's lives, S7's places) asked a page at a time, kept for a few minutes. */
export function createArkBatchStore<T extends {captureId: string}>(options: BatchStoreOptions<T>): ArkBatchStore<T> {
    const now = options.now ?? (() => Date.now());
    const setTimer = options.setTimer ?? ((run: () => void, ms: number) => setTimeout(run, ms));
    const lives = new Map<string, T | null>();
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
        put(row) {
            lives.set(row.captureId, row);
            answeredAt.set(row.captureId, now());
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

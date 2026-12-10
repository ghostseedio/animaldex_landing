/**
 * C34-PROFILE (CONTRACT §6): why a zoo animal can't be released, as ONE line in the tag sheet instead of a missing
 * button. Reasons come from `release_quote_v1` (`reasons[]`, `next_at`) or S7's `release_reasons`; S-P2
 * (`ark_release_alone_v1`) says whether it is the only one of its kind. First match in the contract's order wins; a
 * reason not listed gives no line.
 */

import type {ArkLifeWords} from "@/lib/ark-capture-lives";
import {arkPlaceDate} from "@/lib/ark-capture-place";
import {fillPluralWords} from "@/lib/plural-words";

export type ArkReleaseRefusalWords = Pick<ArkLifeWords,
    "releaseAlone" | "releaseLater" | "releaseRecovering" | "releaseCareWait" | "releasePairFull" | "releaseKindFull" |
    "releasePredatorsFull" | "releaseCooldownDay" | "releaseCooldownKind" | "releaseInTrade" | "releaseUnder13" | "releaseWithPeople">;

const ORDER = ["not_now", "recovering", "care_wait", "pair_full", "kind_full", "predators_full", "cooldown_day", "cooldown_kind", "card_in_trade", "under_13", "lives_with_people"] as const;

/** "in 5 hours" / "in 20 minutes" / "tomorrow", in the reader's language. */
export function arkReleaseWhen(at: string, locale: string, now = Date.now()): string {
    const ms = Date.parse(at) - now;
    const make = (tag: string) => new Intl.RelativeTimeFormat(tag, {numeric: "auto"});
    let format: Intl.RelativeTimeFormat;
    try {
        format = make(locale || "en");
    } catch {
        format = make("en");
    }
    const minutes = Math.max(1, Math.ceil(ms / 60_000));
    if (minutes < 60) return format.format(minutes, "minute");
    const hours = Math.ceil(minutes / 60);
    if (hours < 24) return format.format(hours, "hour");
    return format.format(Math.ceil(hours / 24), "day");
}

export function arkReleaseRefusalLine(input: {
    reasons: readonly string[];
    alone: boolean | null | undefined;
    nextAt: string | null | undefined;
    animal: string;
    locale: string;
    now?: number;
}, words: ArkReleaseRefusalWords): string | null {
    const reason = ORDER.find((value) => input.reasons.includes(value));
    if (!reason) return null;
    const nextAt = input.nextAt && !Number.isNaN(Date.parse(input.nextAt)) && Date.parse(input.nextAt) > (input.now ?? Date.now()) ? input.nextAt : null;
    const animal = input.animal;
    switch (reason) {
        case "not_now":
            return input.alone === true ? fillPluralWords(words.releaseAlone, {animal}) : words.releaseLater;
        case "recovering":
            return words.releaseRecovering;
        case "care_wait":
            return nextAt ? fillPluralWords(words.releaseCareWait, {date: arkPlaceDate(nextAt, input.locale)}) : words.releaseLater;
        case "pair_full":
            return fillPluralWords(words.releasePairFull, {animal});
        case "kind_full":
            return fillPluralWords(words.releaseKindFull, {animal});
        case "predators_full":
            return words.releasePredatorsFull;
        case "cooldown_day":
            return nextAt ? fillPluralWords(words.releaseCooldownDay, {time: arkReleaseWhen(nextAt, input.locale, input.now)}) : words.releaseLater;
        case "cooldown_kind":
            return nextAt ? fillPluralWords(words.releaseCooldownKind, {date: arkPlaceDate(nextAt, input.locale)}) : words.releaseLater;
        case "card_in_trade":
            return words.releaseInTrade;
        case "under_13":
            return words.releaseUnder13;
        case "lives_with_people":
            return words.releaseWithPeople;
    }
}

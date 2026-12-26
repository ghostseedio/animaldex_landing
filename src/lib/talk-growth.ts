/**
 * What stands beside "Growing on the Ark" and under it (the owner, 2026-12-26; iOS `AnimalTalkGrowth`): the animal's level with what a level
 * is for, and the Credits its days on the Ark have earned. Pure.
 */

import {fillPluralWords} from "@/lib/plural-words";
import type {SurvivalCard} from "@/lib/survival";

export type TalkGrowth = {
    level: number | null;
    /** Null while its days earn nothing for this person: then nothing is said of it, never a zero. */
    earned: number | null;
};

/** From its survival card; without one the level is the chat's own (the bond's). */
export function talkGrowth(card: Pick<SurvivalCard, "level" | "earned"> | null, bondLevel: number | null | undefined): TalkGrowth {
    const earned = card?.earned ?? null;
    return {level: card?.level ?? bondLevel ?? null, earned: earned && (earned.total > 0 || earned.perDay > 0) ? earned.total : null};
}

/** [advised] (advice just paid) when it is the higher level; none appears where none was. */
export function atLeastLevel(growth: TalkGrowth, advised: number | null): TalkGrowth {
    return advised !== null && growth.level !== null && advised > growth.level ? {...growth, level: advised} : growth;
}

/** What a level is for: the first sentence of "Looks after itself" (`perkAloneDetail`). Thai has no full stop: its first two parts. */
export function levelMeans(detail: string): string {
    return /^[^.。।۔]+[.。।۔]/.exec(detail)?.[0] ?? detail.split(" ").slice(0, 2).join(" ");
}

/** "3.4 Credits", with the language's own plural: the amount at the end of the zoo bar's "Release now · {n} Credits". */
export function creditsAmount(releaseNow: string, value: number, locale: string): string {
    return fillPluralWords(releaseNow, {credits: Math.round(value * 100) / 100}, locale).split(" · ").pop() ?? "";
}

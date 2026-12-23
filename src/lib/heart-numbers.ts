/**
 * A heart's price and an animal's most hearts are the reader's own (`survival_config_v1`): they differ for testers and
 * change at launch, so no text has them written in. The words carry `{credits}` and `{max}`; until the server has said,
 * the sentence drops the number rather than guess one.
 */
// Types only: the Ark page imports this, and the companion words must not ride along (ark-page-weight.test.ts).
import type {CompanionWords} from "@/lib/companion-bond";

function fillWords(template: string, values: Record<string, string | number>): string {
    return template.replace(/\{(\w+)\}/g, (match, key: string) => (key in values ? String(values[key]) : match));
}

export type HeartNumbers = {credits: number | null; max: number | null};

export const NO_HEART_NUMBERS: HeartNumbers = {credits: null, max: null};

let known: HeartNumbers = NO_HEART_NUMBERS;

/** The last answer read on this page (`readSurvivalConfig` keeps it). */
export function knownHeartNumbers(): HeartNumbers {
    return known;
}

export function keepHeartNumbers(numbers: HeartNumbers): void {
    known = numbers;
}

export function heartNumber(value: unknown): number | null {
    return typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.round(value) : null;
}

/** "Restore a heart · 10 Credits", or "Restore a heart" while the price is not known. */
export function pricedButton(template: string, credits: number | null): string {
    return credits === null ? template.split(/\s*[·:：]\s*/)[0].trim() : fillWords(template, {credits});
}

/** "2 of 5 hearts" for a screen reader, or "2 ♥" while the most is not known. */
export function heartsAria(template: string, hearts: number, max: number | null): string {
    return max === null ? `${hearts} ♥` : fillWords(template, {n: hearts, max: Math.max(max, hearts)});
}

/** The first sentence only: the one that names no price. */
function firstSentence(text: string): string {
    return /^[\s\S]*?[.!?。।۔؟]/.exec(text)?.[0] ?? text;
}

/** The debate and card heart words with the reader's numbers in them (or left out). */
export function withHeartNumbers(words: CompanionWords, {credits, max}: HeartNumbers): CompanionWords {
    const noCredits = (text: string) => (credits === null ? words.debateWeb.problems.generic : fillWords(text, {credits}));
    return {
        ...words,
        roster: {...words.roster, offRoster: credits === null ? firstSentence(words.roster.offRoster) : fillWords(words.roster.offRoster, {credits})},
        heal: {
            ...words.heal,
            one: pricedButton(words.heal.one, credits),
            // "All hearts full", or under Ark lives "5 lives in the Ark" (nothing while the most is not known).
            full: words.heal.full.includes("{max}") ? (max === null ? "" : fillWords(words.heal.full, {max})) : words.heal.full
        },
        debateWeb: {...words.debateWeb, problems: {...words.debateWeb.problems, noCredits: noCredits(words.debateWeb.problems.noCredits)}}
    };
}

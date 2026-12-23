import {ARK_REVIVE_HEART_CREDITS} from "@/lib/ark-capture-lives";
import {PRO_MONTHLY_CREDITS, type WebStoreBenefit, type WebStoreBenefitKey} from "@/lib/web-store-catalog";
import {survival36Words} from "@/lib/survival-36-words";

/**
 * The Credits page's words (`appCredits` in the locale files), as iOS
 * `CreditsAndProStoreView` and `CreditHistoryView` word them.
 */
export const CREDITS_WORD_KEYS = [
    "eyebrow", "titlePro", "titleFree", "bodyPro", "bodyFree", "yourAnimalDex", "balanceOne", "balanceMany",
    "subscribedWeb", "subscribedApple", "subscribedGoogle", "subscribedOther", "creditsNote", "refresh", "refreshed",
    "manage", "manageWeb", "opening", "manageApple", "manageGoogle", "purchaseDone", "purchaseCancelled",
    "signedInAs", "purchasesGoHere", "nothingOnSale", "membership", "recommended", "yourMembership", "membershipActive",
    "choosePlan", "yearly", "monthly", "save", "unavailable", "openingCheckout", "startTrial", "goPro", "trialTerms",
    "packsTitle", "creditPack", "buy", "yourAccount", "history", "historyDetail",
    "historyEmptyTitle", "historyEmptyDetail", "historyFailed", "tryAgain", "credits",
    // Pro's lines (3.4 round 3, R6), in `web-store-catalog.ts` WEB_STORE_PRO_BENEFITS's order.
    "proDetailMonthly", "proDetailYearly", "benefitCaptures", "benefitCapturesDetail", "benefitCredits", "benefitCreditsDetail",
    "benefitUpkeep", "benefitUpkeepDetail", "benefitMessages", "benefitVoice", "benefitVoiceDetail", "benefitVideos", "benefitVideosDetail"
] as const;

export type CreditsWordKey = (typeof CREDITS_WORD_KEYS)[number];
export type CreditsWords = Record<CreditsWordKey, string>;

const BENEFIT_WORDS: Record<WebStoreBenefitKey, {title: CreditsWordKey; detail?: CreditsWordKey}> = {
    captures: {title: "benefitCaptures", detail: "benefitCapturesDetail"},
    credits: {title: "benefitCredits", detail: "benefitCreditsDetail"},
    upkeep: {title: "benefitUpkeep", detail: "benefitUpkeepDetail"},
    messages: {title: "benefitMessages"},
    voice: {title: "benefitVoice", detail: "benefitVoiceDetail"},
    videos: {title: "benefitVideos", detail: "benefitVideosDetail"}
};

/** A word, or null when the page has no such word (a translator answers with the key itself). */
function given(words: Partial<CreditsWords>, key: CreditsWordKey): string | null {
    const value = words[key];
    return typeof value === "string" && value.trim() && value !== key ? value : null;
}

/** Pro's benefit lines in the reader's words (the catalog's English where a word is missing), numbers filled in. */
export function proBenefitLines(benefits: readonly WebStoreBenefit[], words: Partial<CreditsWords>): WebStoreBenefit[] {
    const fill = (text: string) => text.replace("{credits}", String(PRO_MONTHLY_CREDITS)).replace("{cost}", String(ARK_REVIVE_HEART_CREDITS));
    return benefits.map((benefit) => {
        const keys = BENEFIT_WORDS[benefit.key];
        const title = given(words, keys.title);
        const detail = keys.detail ? given(words, keys.detail) : null;
        return {key: benefit.key, title: fill(title ?? benefit.title), ...(benefit.detail ? {detail: fill(detail ?? benefit.detail)} : {})};
    });
}

/** A Pro plan's one-line summary in the reader's words, else the catalog's English. */
export function proPlanDetail(code: "pro_upgrade" | "pro_annual", words: Partial<CreditsWords>, english: string): string {
    const value = given(words, code === "pro_annual" ? "proDetailYearly" : "proDetailMonthly");
    return (value ?? english).replace("{credits}", String(PRO_MONTHLY_CREDITS));
}

/**
 * Pro once it no longer covers upkeep (`survival_pro_upkeep`): the free-upkeep line and clause are gone and the monthly
 * Credits lead their own line. `lines` are `proBenefitLines`'.
 */
export function proBenefitsWithUpkeepCharged(lines: readonly WebStoreBenefit[], locale: string): WebStoreBenefit[] {
    const words = survival36Words(locale);
    return lines.filter((line) => line.key !== "upkeep").map((line) => (line.key === "credits"
        ? {key: line.key, title: words.proCredits.replace("{credits}", String(PRO_MONTHLY_CREDITS)), detail: words.proCreditsDetail}
        : line));
}

/** "{count} Credits" with the count in, "1 Credit" for one. */
export function creditBalanceLine(words: Pick<CreditsWords, "balanceOne" | "balanceMany">, balance: number) {
    return balance === 1 ? words.balanceOne : words.balanceMany.replace("{count}", String(balance));
}

/**
 * The plain-text copies of the two Ark lists (/tier-list/ark-survival.md, /tier-list/ark-fastest-breeders.md). Only since the weekly Ark: one is made
 * from the weeks that are over, the other from the sources of its numbers. Before it they were counted live, and a copy is kept for a day. Server only.
 */
import {fastestBreeders} from "@/data/fastest-breeders";
import {isArkRankingSlug, type ArkRankingSlug} from "@/data/ark-ranking-pages";
import {fillArkWords} from "@/lib/ark-words";
import {ARK_WEEK_WRITTEN, arkWeekIsOn} from "@/lib/ark-week/on";
import {ARK_PAGE_WORDS_EN} from "@/lib/ark-week/page-words";
import {ARK_HEART_CAUSES, readArkResults, type ArkKindResult} from "@/lib/ark-week/results";
import {pageUrl, quoteLine} from "@/lib/machine-copies/links";
import {day, facts, link, list, markdownDocument, plain, section, sentence, table} from "@/lib/machine-copies/markdown";
import {shortAnswers, sourcedSection, sourcesInText} from "@/lib/machine-copies/sourced";
import {ARK_HOW_IT_WORKS_PATH, ARK_PATH} from "@/lib/seo/ark-pages";

const {lasts, how} = ARK_PAGE_WORDS_EN;
const HELPS = ["big", "fast", "armour", "claws", "burrow", "friends", "dry", "anything", "lesson", "luck"] as const;
const urlOf = (slug: ArkRankingSlug) => pageUrl(`/tier-list/${slug}`);
const source = (url: string) => section("Source", `Text: AnimalDex. ${quoteLine(url)}`);

/** The names of the two lists, for the copy of the hub ("/tier-list.md"); none before the weekly Ark. */
export function arkListsInCopies(): Array<{title: string; url: string; about: string}> {
    if (!arkWeekIsOn()) return [];
    const {text} = fastestBreeders("en");
    return [{title: lasts.title, url: urlOf("ark-survival"), about: lasts.description}, {title: text.title, url: urlOf("ark-fastest-breeders"), about: text.description}];
}

async function lastsCopy(): Promise<string> {
    const url = urlOf("ark-survival"), results = await readArkResults(), kinds = results?.kinds ?? [];
    const daysOf = (kind: ArkKindResult) => fillArkWords(lasts.days, {n: kind.days.toFixed(1)});
    const allHearts = results ? ARK_HEART_CAUSES.reduce((sum, cause) => sum + results.hearts[cause], 0) : 0;
    const count = (value: number) => value.toLocaleString("en");
    return markdownDocument(
        {title: lasts.title, url, type: "tier list", updated: results ? day(new Date(results.endsAt).toISOString()) : ARK_WEEK_WRITTEN},
        lasts.title,
        plain(lasts.description),
        results ? facts([[lasts.weeks, count(results.weeks)], [lasts.started, count(results.entered)]]) : plain(lasts.empty),
        section(lasts.listTitle, plain(lasts.listIntro), table(["Rank", "Kind", lasts.stays, "Animals that started", "Among the last ten", "Crowns"], kinds.map((kind, index) =>
            [String(index + 1), kind.href ? link(kind.kind, pageUrl(kind.href)) : plain(kind.kind), daysOf(kind), count(kind.animals), count(kind.ten), count(kind.crowns)]))),
        section(lasts.helpsTitle, plain(lasts.helpsIntro), facts(HELPS.map((key) => [plain(lasts[key]), sentence(lasts[`${key}Line`])]))),
        section(lasts.costsTitle, plain(lasts.costsIntro), list(ARK_HEART_CAUSES.map((cause) =>
            allHearts && results ? `${plain(lasts[cause])}: ${Math.round((results.hearts[cause] / allHearts) * 100)}%` : plain(lasts[cause])))),
        section(lasts.methodTitle, ...[lasts.method1, lasts.method2, lasts.method3].map(plain)),
        shortAnswers("Questions and answers", [
            {question: lasts.q1, answer: kinds[0] ? fillArkWords(lasts.a1, {kind: kinds[0].kind, days: daysOf(kinds[0])}) : lasts.a1Empty},
            {question: lasts.q2, answer: lasts.a2}, {question: lasts.q3, answer: lasts.a3}
        ]),
        section("Links", list([link(how.watch, pageUrl(ARK_PATH)), link(how.linkRules, pageUrl(ARK_HOW_IT_WORKS_PATH))])),
        source(url)
    );
}

function breedersCopy(): string {
    const url = urlOf("ark-fastest-breeders"), {text, ranked, slowest, whySources, questions} = fastestBreeders("en");
    return markdownDocument(
        {title: text.title, url, type: "tier list", updated: ARK_WEEK_WRITTEN},
        text.title,
        plain(text.description),
        ...ranked.map(sourcedSection),
        section(text.whyTitle, plain(text.why1), `${plain(text.why2)} Source: ${sourcesInText(whySources)}.`),
        sourcedSection(slowest),
        section(text.methodTitle, ...[text.method1, text.method2, text.method3].map(plain)),
        section(text.arkTitle, plain(text.ark), link(how.linkRules, `${pageUrl(ARK_HOW_IT_WORKS_PATH)}#young`)),
        shortAnswers("Questions and answers", questions),
        source(url)
    );
}

/** The copy of one of the two, or null: for every other list, and for both while the Ark is the one of 2026. */
export async function arkListCopy(slug: string): Promise<string | null> {
    if (!arkWeekIsOn() || !isArkRankingSlug(slug)) return null;
    return slug === "ark-survival" ? lastsCopy() : breedersCopy();
}

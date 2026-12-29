/**
 * The plain-text copy of a tier list (/tier-list/<slug>.md): the ranks people have written a reason for. The page's
 * table goes on to rank 100 with animals placed by AnimalDex game scores. Read without the page around them those rows
 * would look like measurements, so the copy says how they are made and leaves them out. Rows with a source of their own
 * (sourced-rankings.ts) are in.
 */
import {getChallenge} from "@/data/challenges";
import {getListExtras} from "@/data/list-extras";
import type {ListBlock} from "@/data/list-extras/types";
import {rankingLifeLessons} from "@/data/ranking-life-lessons";
import {getExpandedRankingEntries, getRankingHeadline, getRankingPage, getRelatedRankings, type RankingPage} from "@/data/rankings";
import {getSourcedRanking, sourcedRankCopy} from "@/data/sourced-rankings";
import {isPublishedClosedSeoSlug} from "@/lib/closed-seo-namespaces";
import {animalLink, animalName} from "@/lib/machine-copies/catalogue";
import {pageUrl, quoteLine} from "@/lib/machine-copies/links";
import {blocks, day, facts, link, list, markdownDocument, plain, section, sentence, table} from "@/lib/machine-copies/markdown";
import {photoInText, shortAnswers, sourcedSection} from "@/lib/machine-copies/sourced";

export function tierListCopy(slug: string): string | null {
    const ranking = getRankingPage(slug);
    if (!ranking) return null;

    const url = pageUrl(`/tier-list/${ranking.slug}`);
    const title = getRankingHeadline(ranking);
    const extras = getListExtras(ranking.slug);
    const {rows, left} = writtenRows(ranking, extras.before);
    const lead = ranking.entries.find((entry) => entry.rank === 1);
    const questions = [...ranking.faq ?? [], ...(ranking.lifeLessons ?? rankingLifeLessons[ranking.slug])?.faq ?? []]
        .filter((item, index, all) => all.findIndex((other) => other.question.toLowerCase() === item.question.toLowerCase()) === index);
    const matchups = (ranking.relatedChallengeSlugs ?? []).filter((other) => isPublishedClosedSeoSlug("comparisons", other)).flatMap((other) => getChallenge(other) ?? []);

    return markdownDocument(
        {title, url, type: "tier list", updated: day(ranking.updatedAt)},
        title,
        extras.answer ? sentence(extras.answer) : lead && `Number one is the ${plain(animalName(lead.speciesSlug))}: ${sentence(lead.shortReason)}`,
        plain(ranking.quickAnswer),
        ...(extras.first ?? []).map(blockCopy),
        ...(extras.before ?? []).map(blockCopy),
        section(left > 0 ? `The first ${rows.length}` : "The ranking", table(["Rank", "Animal", "Measure", "Why"], rows)),
        left > 0 && `The table on the page goes on for ${left} more animals. ${ranking.qualityRanking
            ? "They are placed by the lesson AnimalDex gives them, not by a measurement"
            : "They are placed by AnimalDex game scores, not by measurements"}, so they are not repeated here.`,
        ...(extras.after ?? []).map(blockCopy),
        section("How the list is made", ...introductionOf(ranking).map(plain), list(methodologyOf(ranking).map(sentence))),
        section("In more detail", ...ranking.breakdown.map(plain)),
        section("Questions and answers", ...questions.map((item) => `**${plain(item.question)}** ${sentence(item.answer)}`)),
        section("Related guides", facts([
            ["Tier lists", getRelatedRankings(ranking.slug, 3).map((other) => link(getRankingHeadline(other), pageUrl(`/tier-list/${other.slug}`))).join(", ")],
            ["Side by side", matchups.map((entry) => link(`${animalName(entry.animalASlug)} and ${animalName(entry.animalBSlug)}`, pageUrl(`/comparisons/${entry.slug}`))).join(", ")],
            ["Articles", (ranking.blogLinks ?? []).map((post) => link(post.title, pageUrl(`/blog/${post.slug}`))).join(", ")]
        ])),
        section("Source", `Text: AnimalDex. ${quoteLine(url)}`)
    );
}

function blockCopy(block: ListBlock): string | null {
    if (block.kind === "photos") return photoSection(block);
    if (block.kind !== "table") return shortAnswers(block.title, block.items, block.intro);
    const more = block.more && link(block.more.text, pageUrl(block.more.href));
    return [sourcedSection(block.table), more].filter(Boolean).join("\n\n");
}

/** The photos of a list, each under its animal: the address, what it shows, who took it and under which licence. */
function photoSection(block: Extract<ListBlock, {kind: "photos"}>): string | null {
    return section(block.title, block.intro && sentence(block.intro), ...block.items.map((item, index) => blocks(
        `### ${index + 1}. ${link(item.heading, pageUrl(`/animals/${item.speciesSlug}`))}`,
        `${sentence(item.text)} Source: ${item.sources.map((source) => link(source.name, source.url)).join(", ")}.`,
        photoInText(item.photo)
    )));
}

/** The studies an animal's row links cell by cell in a table above the ranking. */
function linkedAbove(blocks: ListBlock[], speciesSlug: string) {
    const rows = blocks.flatMap((block) => (block.kind === "table" ? block.table.rows : [])).filter((row) => row.speciesSlug === speciesSlug);
    return new Set(rows.flatMap((row) => row.cells.flatMap((cell) => (typeof cell === "string" ? [] : cell.href ?? []))));
}

/** The rows with a reason of their own, and how many more the page shows. A study linked above is not linked again. */
function writtenRows(ranking: RankingPage, above: ListBlock[] = []): {rows: string[][]; left: number} {
    const all = getExpandedRankingEntries(ranking);
    const curated = new Map(ranking.entries.map((entry) => [entry.speciesSlug, entry.shortReason]));
    const written = all.filter((entry) => entry.sourced || curated.has(entry.speciesSlug));
    const rows = written.map((entry) => {
        const sourced = entry.sourced && sourcedRankCopy(entry.sourced, "en");
        const linked = linkedAbove(above, entry.speciesSlug);
        const sources = (sourced ? sourced.sources : []).filter((source) => !linked.has(source.url)).map((source) => link(source.name, source.url));
        const reason = sourced
            ? [curated.get(entry.speciesSlug), sourced.reason].filter(Boolean).map(sentence).join(" ")
            : sentence(entry.shortReason);
        return [
            String(entry.rank),
            animalLink(entry.speciesSlug),
            plain(sourced ? sourced.metric : entry.primaryMetric),
            sources.length > 0 ? `${reason} Source: ${sources.join(", ")}.` : reason
        ];
    });
    return {rows, left: all.length - written.length};
}

/** With sourced rows the page drops its second paragraph, which explains the game scores. */
function introductionOf(ranking: RankingPage): string[] {
    return getSourcedRanking(ranking.slug) ? ranking.introduction.slice(0, 1) : ranking.introduction;
}

/** … and its line about how the later ranks are filled becomes the one about the sources. */
function methodologyOf(ranking: RankingPage): string[] {
    const sourced = getSourcedRanking(ranking.slug);
    if (!sourced) return ranking.methodology;
    const replaced = ranking.methodology.length - sourced.replacesFromEnd;
    return ranking.methodology.map((line, index) => index === replaced ? sourced.method.en : line);
}

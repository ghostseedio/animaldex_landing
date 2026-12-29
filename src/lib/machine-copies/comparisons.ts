/**
 * The plain-text copy of two animals side by side (/comparisons/<slug>.md). Like the page it names no winner in its
 * title and says for every trait and setting who has the edge. Votes and comments are other people's and stay out.
 */
import {getChallenge, type ChallengeEntry} from "@/data/challenges";
import {getMatchupGuide, type MatchupGuide} from "@/data/matchup-guides";
import {isPublishedClosedSeoSlug} from "@/lib/closed-seo-namespaces";
import {animalLink, animalName} from "@/lib/machine-copies/catalogue";
import {pageUrl, quoteLine} from "@/lib/machine-copies/links";
import {photoInText, shortAnswers, sourcedSection} from "@/lib/machine-copies/sourced";
import {day, facts, link, list, markdownDocument, plain, section, sentence, table} from "@/lib/machine-copies/markdown";
import {getSnapshotComparisonBySlug} from "@/lib/published-seo-page-data";

type Side = ChallengeEntry["statCategories"][number]["advantage"] | ChallengeEntry["scenarioBreakdown"][number]["winner"];

function comparisonOf(slug: string): ChallengeEntry | null {
    return getChallenge(slug) ?? getSnapshotComparisonBySlug(slug) ?? null;
}

const nameA = (entry: ChallengeEntry) => animalName(entry.animalASlug, entry.animalADisplayName);
const nameB = (entry: ChallengeEntry) => animalName(entry.animalBSlug, entry.animalBDisplayName);

/** The top of a rebuilt page, in the page's order. */
export function matchupGuideInText(guide: MatchupGuide): (string | null)[] {
    return [
        section(guide.photosTitle, sentence(guide.photosIntro), ...guide.photos.map(photoInText)),
        guide.closeUps ? section(guide.closeUps.title, guide.closeUps.intro && sentence(guide.closeUps.intro), ...guide.closeUps.photos.map(photoInText)) : null,
        sourcedSection(guide.table),
        shortAnswers(guide.meetingTitle, guide.meeting),
        shortAnswers(guide.fightTitle, guide.fight),
        shortAnswers(guide.changesTitle, guide.changes)
    ];
}

export function comparisonCopy(slug: string): string | null {
    const entry = isPublishedClosedSeoSlug("comparisons", slug) ? comparisonOf(slug) : null;
    if (!entry) return null;

    const url = pageUrl(`/comparisons/${entry.slug}`);
    const [a, b] = [nameA(entry), nameB(entry)];
    const title = `${a} and ${b}, side by side`;
    const edge = (side: Side) => side === "animalA" ? a : side === "animalB" ? b : side === "depends" ? "It depends" : "Even";
    const guide = getMatchupGuide(entry.slug);
    const related = (entry.relatedChallengeSlugs ?? []).filter((other) => isPublishedClosedSeoSlug("comparisons", other)).flatMap((other) => comparisonOf(other) ?? []);

    return markdownDocument(
        {title, url, type: "comparison", updated: day(entry.updatedAt)},
        title,
        plain(entry.quickVerdict),
        // A rebuilt page leaves the older blocks out, and so does its copy.
        ...(guide ? matchupGuideInText(guide) : [
            list(entry.shortAnswer.map(sentence)),
            section("Trait by trait", table(
                ["Trait", a, b, "Edge", "Why it matters"].map(plain),
                entry.statCategories.map((row) => [plain(row.label), plain(row.animalAValue), plain(row.animalBValue), plain(edge(row.advantage)), plain(row.takeaway)])
            )),
            section("Setting by setting", list(entry.scenarioBreakdown.map((row) =>
                `**${plain(row.title)}** (edge: ${plain(edge(row.winner))}). ${sentence(row.verdict)} ${sentence(row.explanation)}`))),
            section("Why people disagree", list(entry.whyThisMatchupIsInteresting.map(sentence))),
            section("Final take", ...entry.finalTake.map(sentence))
        ]),
        section("Questions and answers", ...entry.faq.map((item) => `**${plain(item.question)}** ${sentence(item.answer)}`)),
        section("Related guides", facts([
            ["The two animals", [animalLink(entry.animalASlug, a), animalLink(entry.animalBSlug, b)].join(", ")],
            ["Side by side", related.slice(0, 4).map((other) => link(`${nameA(other)} and ${nameB(other)}`, pageUrl(`/comparisons/${other.slug}`))).join(", ")],
            ["Articles", (entry.relatedArticles ?? []).map((post) => link(post.title, pageUrl(`/blog/${post.slug}`))).join(", ")]
        ])),
        section("Source", `Text: AnimalDex. ${quoteLine(url)}`)
    );
}

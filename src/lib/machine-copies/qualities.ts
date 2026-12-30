/** The plain-text copy of an animal quality (/qualities/<slug>.md): the animals whose way of life shows it. */
import {getLocalPrincipleHubBySlug} from "@/data/species-behavior-lessons";
import {isPublishedClosedSeoSlug} from "@/lib/closed-seo-namespaces";
import {addressRule, guideNames, pageUrl, quoteLine} from "@/lib/machine-copies/links";
import {link, list, markdownDocument, plain, section, sentence} from "@/lib/machine-copies/markdown";
import {isPublishedLessonSlug} from "@/lib/published-seo-slugs";
import {appWordsOfQualityPage} from "@/lib/quality-pages";

/** The page shows as many cards; "Stealth" has more than a hundred animals. */
const DESCRIBED = 18;

export function qualityCopy(slug: string): string | null {
    const quality = isPublishedClosedSeoSlug("qualities", slug) ? getLocalPrincipleHubBySlug(slug) : null;
    if (!quality) return null;

    const url = pageUrl(`/qualities/${quality.principleSlug}`);
    const lessons = quality.lessons.filter((lesson) => isPublishedLessonSlug(lesson.slug));
    const described = lessons.slice(0, DESCRIBED);
    const others = lessons.slice(DESCRIBED).map((lesson) => ({slug: lesson.slug, name: lesson.displayName}));
    const count = lessons.length === 1 ? "One animal on AnimalDex has" : `${lessons.length} animals on AnimalDex have`;
    const appWords = appWordsOfQualityPage(slug, quality.principle);

    return markdownDocument(
        {title: `${quality.principle}: animals that show it`, url, type: "animal quality", animals: lessons.length},
        `${quality.principle}: animals that show it`,
        `${count} ${plain(quality.principle)} among the qualities of ${lessons.length === 1 ? "its" : "their"} lesson.`,
        appWords.length > 0 && `The AnimalDex app's own ${appWords.length === 1 ? "word" : "words"} for it: ${appWords.map(plain).join(", ")}.`,
        "A quality is AnimalDex's own reading of real behaviour, not a scientific class of animals.",
        section(others.length > 0 ? "The first animals, with their lessons" : "The animals and their lessons", list(described.map((lesson) =>
            `**${link(lesson.displayName, pageUrl(`/animal-powers/${lesson.slug}`))}:** ${sentence(lesson.coreLesson)}`)),
            "The guide behind each link says which behaviour the lesson comes from."),
        section(`${others.length} more animals`, others.length > 0 && guideNames("/animal-powers", others), others.length > 0 && addressRule("/animal-powers", others)),
        section("Source", `Text: AnimalDex. ${quoteLine(url)}`)
    );
}

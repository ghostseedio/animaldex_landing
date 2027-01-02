/** The plain-text copy of an animal's lesson (/animal-powers/<slug>.md): what people take from how it lives. */
import {getBlogPost} from "@/data/blog";
import {getLessonBreakdown} from "@/data/lesson-breakdowns";
import {symbolismArticleOf} from "@/data/symbolism-articles";
import {getBehaviorLessonBySlug, getLocalRelatedBehaviorLessons, getSharedQuality} from "@/data/species-behavior-lessons";
import {biologyBeside, lessonIsOfCase, lessonWithCase, plainWordsTell} from "@/lib/animal-cases";
import {fetchAnimalCase} from "@/lib/animal-cases-server";
import {lessonSymbolism} from "@/lib/lesson-symbolism";
import {caseInText} from "@/lib/machine-copies/cases";
import {animalLink, isLegendary, isPublishedAnimal} from "@/lib/machine-copies/catalogue";
import {distinct, facts, link, markdownDocument, plain, section, sentence} from "@/lib/machine-copies/markdown";
import {breakdownInText} from "@/lib/machine-copies/breakdowns";
import {pageUrl, quoteLine} from "@/lib/machine-copies/links";
import {picture} from "@/lib/machine-copies/species";
import {isPublishedLessonSlug} from "@/lib/published-seo-slugs";
import {qualityPageSlug} from "@/lib/quality-pages";
import {originalLessonSlug} from "@/lib/same-animal-pages";

export async function lessonCopy(slug: string): Promise<string | null> {
    const found = isPublishedLessonSlug(slug) ? await getBehaviorLessonBySlug(slug) : null;
    if (!found) return null;
    const animalCase = await fetchAnimalCase(found.slug, {revalidate: 86400});
    const lesson = lessonWithCase(found, animalCase);
    const isStory = Boolean(animalCase?.story.length);

    const url = pageUrl(`/animal-powers/${originalLessonSlug(lesson.slug)}`);
    const animal = plain(lesson.displayName);
    const title = `What Can We Learn from the ${lesson.displayName}?`;
    const [motto, expression] = distinct([lesson.shortMotto, lesson.principleExpression]);
    const qualities = distinct(lesson.bestUseCases).map((quality) => {
        const page = qualityPageSlug(quality);
        return page ? link(quality, pageUrl(`/qualities/${page}`)) : plain(quality);
    });
    const related = getLocalRelatedBehaviorLessons(slug, 3, found).filter((other) => isPublishedLessonSlug(other.slug));
    const sharedQuality = getSharedQuality(lesson);
    const article = symbolismArticleOf(lesson.slug);
    const breakdown = getLessonBreakdown(lesson.slug);
    const symbolism = lessonSymbolism(lesson, animalCase, breakdown);

    return markdownDocument(
        {title, url, type: "animal lesson", animal: lesson.displayName, lesson: lesson.principleName},
        title,
        `The ${animal}'s lesson is ${sentence(lesson.principleName)} ${sentence(lesson.coreLesson)}`,
        picture(slug, lesson.displayName),
        symbolism && section(plain(symbolism.question), plain(symbolism.ours), symbolism.believed && `**What people have believed:** ${sentence(symbolism.believed)}`),
        isStory ? null : section("The behaviour behind it", sentence(biologyBeside(lesson.biologicalBasis, animalCase, [animalCase?.plain ?? null]))),
        ...(animalCase ? caseInText(animalCase, lessonIsOfCase(lesson, animalCase)) : breakdown ? breakdownInText(breakdown) : []),
        section("The lesson in use", facts([
            ["In a few words", isStory ? null : sentence(motto)],
            ["Said another way", sentence(expression)],
            ["For example", isStory || plainWordsTell(animalCase, lesson.applicationExample) ? null : sentence(lesson.applicationExample)],
            ["Useful for", qualities.join(", ")]
        ])),
        isLegendary(slug)
            ? `The ${animal} is a rock or a place, not a living species. The behaviour above is that of the real animal it looks like, and the lesson is AnimalDex's own reading of it.`
            : "The behaviour is real. The lesson for your own life is AnimalDex's own reading of it, not a scientific claim about people.",
        section("Related guides", facts([
            ["The animal", isPublishedAnimal(slug) && animalLink(slug)],
            [sharedQuality ? `Other lessons for ${plain(sharedQuality.toLowerCase())}` : "Other lessons", related.map((other) => link(other.displayName, pageUrl(`/animal-powers/${other.slug}`))).join(", ")],
            ["What it stands for", article && link(getBlogPost(article)?.title ?? `${lesson.displayName} symbolism`, pageUrl(`/blog/${article}`))]
        ])),
        section("Source", `Text: AnimalDex. ${quoteLine(url)}`)
    );
}

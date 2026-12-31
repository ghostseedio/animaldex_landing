/**
 * The article about an animal's symbolism (/blog/<animal>-symbolism) and the animal's lesson page (/animal-powers/<animal>)
 * point to each other. Of an animal with two pages, the article of either belongs to the original. Server only.
 */
import {blogPosts} from "@/data/blog";
import {getBehaviorLessonBySlug} from "@/data/species-behavior-lessons";
import {lessonWithCase} from "@/lib/animal-cases";
import {fetchAnimalCase} from "@/lib/animal-cases-server";
import {animalInSentence} from "@/lib/animal-name";
import {lessonWord} from "@/lib/lesson-symbolism";
import {isPublishedLessonSlug} from "@/lib/published-seo-slugs";
import {originalLessonSlug} from "@/lib/same-animal-pages";

const ENDING = "-symbolism";
/** Written in the admin, so not in this repository: a page that is built ahead does not ask the database for them. */
const WRITTEN_IN_THE_ADMIN = ["honey-badger-symbolism", "peacock-butterfly-symbolism"];

/** The lesson of the animal a symbolism article is about; nothing for any other article. */
export function lessonOfSymbolismArticle(articleSlug: string): string | null {
    const animal = articleSlug.endsWith(ENDING) ? articleSlug.slice(0, -ENDING.length) : null;
    return animal && isPublishedLessonSlug(animal) ? originalLessonSlug(animal) : null;
}

const articleOfLesson = new Map([...blogPosts.map((post) => post.slug), ...WRITTEN_IN_THE_ADMIN].flatMap((article) => {
    const lesson = lessonOfSymbolismArticle(article);
    return lesson ? [[lesson, article] as const] : [];
}));

export type ArticleLesson = {slug: string; title: string; text: string};

/** What a symbolism article says of its animal's lesson page, on the page and in its text copy. */
export async function lessonForArticle(articleSlug: string): Promise<ArticleLesson | null> {
    const slug = lessonOfSymbolismArticle(articleSlug);
    const found = slug ? await getBehaviorLessonBySlug(slug) : null;
    if (!slug || !found) return null;
    const animalCase = await fetchAnimalCase(slug, {revalidate: 86400});
    const lesson = lessonWithCase(found, animalCase);
    const animal = animalInSentence(lesson.displayName);
    return animalCase
        ? {slug, title: `The case of the ${animal}`, text: `What it does, what people have believed, and the lesson we took from it: “${lessonWord(lesson, animalCase)}”.`}
        : {slug, title: `What can we learn from the ${animal}?`, text: `“${lesson.principleName}”: ${lesson.coreLesson}`};
}

/** The article about the symbolism of a lesson's animal, by its address in the blog. */
export function symbolismArticleOf(lessonSlug: string): string | null {
    return articleOfLesson.get(originalLessonSlug(lessonSlug)) ?? null;
}

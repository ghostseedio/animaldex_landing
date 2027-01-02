import "server-only";
import {getLegendaryEarthBeast} from "@/data/legendary-earth-beasts";
import {getLessonBreakdown} from "@/data/lesson-breakdowns";
import {getBehaviorLessonBySlug} from "@/data/species-behavior-lessons";
import {lessonWithCase} from "@/lib/animal-cases";
import {fetchAnimalCase} from "@/lib/animal-cases-server";
import {showableLines} from "@/lib/ask-animaldex/cards";
import {lessonSlugOfPath} from "@/lib/ask-animaldex/lesson-page";
import {currentAddress} from "@/lib/current-address";
import {lessonPageBrief} from "@/lib/lesson-page-brief";
import {isPublishedLessonSlug} from "@/lib/published-seo-slugs";

/** What the lesson page at this address says, for its animal to answer from; nothing on any other page, nor when it cannot be read. */
export async function askLessonPageText(path: string): Promise<string | null> {
    const slug = currentAddress(lessonSlugOfPath(path) ?? "");
    if (!slug || !isPublishedLessonSlug(slug)) return null;
    try {
        const lesson = await getBehaviorLessonBySlug(slug);
        if (!lesson) return null;
        const animalCase = await fetchAnimalCase(lesson.slug, {revalidate: 86400});
        const brief = lessonPageBrief(lessonWithCase(lesson, animalCase), animalCase, getLessonBreakdown(lesson.slug));
        const place = getLegendaryEarthBeast(lesson.slug);
        // (The sections it may show as a card: listed after the page's words, which are never cut for them.)
        const shown = showableLines(animalCase);
        // (On such a page the real animal behind the place speaks: @/lib/lesson-speaker.)
        return place ? `What the page is about: the ${place.legendaryFormName}, a rock or a place, not an animal and not you. You are the real animal behind it, and the lesson comes from how you live. The place's own stories belong to the people there: leave them to them.\n${brief}` : [brief, ...shown].join("\n");
    } catch {
        return null;
    }
}

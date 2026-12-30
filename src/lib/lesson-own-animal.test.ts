import assert from "node:assert/strict";
import test from "node:test";
import {getBehaviorLessonBySlug, getLocalPrincipleHubBySlug, getLocalPrincipleSlugs, getLocalRelatedBehaviorLessons, getSharedQuality, resolveSpeciesBehaviorProfileForPage} from "@/data/species-behavior-lessons";
import closedSlugs from "@/data/closed-seo-namespace-slugs.json";
import {legendaryEarthBeastEntries} from "@/data/legendary-earth-beasts";
import publishedSeoSlugs from "@/data/published-seo-slugs.json";
import {appWordsOfQualityPage} from "@/lib/quality-pages";

// The rock formation "Naga Snake" is named after the king cobra. /animal-powers/king-cobra once showed the rock, and named the rock's page as its original.
test("every published lesson is about the animal at its address", async () => {
    const wrong: string[] = [];
    for (const slug of publishedSeoSlugs.lessons) {
        const lesson = await getBehaviorLessonBySlug(slug);
        if (lesson?.slug !== slug) wrong.push(`${slug}: ${lesson?.slug ?? "none"}`);
    }
    assert.deepEqual(wrong, []);
});

test("an animal a rock formation is named after keeps its own lesson, and so does the rock", async () => {
    for (const beast of legendaryEarthBeastEntries.filter((entry) => entry.speciesSlug)) {
        const [animal, rock] = await Promise.all([getBehaviorLessonBySlug(beast.speciesSlug!), getBehaviorLessonBySlug(beast.slug)]);
        assert.equal(rock?.slug, beast.slug);
        assert.equal(animal?.slug, beast.speciesSlug);
        assert.notEqual(animal?.displayName, rock?.displayName, beast.speciesSlug!);
    }
});

// WEB-7: one Power per animal. The lesson pages of 942 animals once said a shared word ("Precision") where the animal's page and the chat say "Claw Boundary".
test("a lesson page and its animal's page tell the same lesson", async () => {
    const differ: string[] = [];
    for (const slug of publishedSeoSlugs.lessons) {
        const lesson = await getBehaviorLessonBySlug(slug);
        const profile = resolveSpeciesBehaviorProfileForPage(slug);
        if (lesson?.principleName !== profile?.principle || lesson?.coreLesson !== profile?.coreLesson) differ.push(`${slug}: ${lesson?.principleName} / ${profile?.principle}`);
    }
    assert.deepEqual(differ, []);
});

test("no lesson is a sentence from the template", async () => {
    const template: string[] = [];
    for (const slug of publishedSeoSlugs.lessons) {
        const lesson = await getBehaviorLessonBySlug(slug);
        if (/repeatable survival edge/.test(lesson?.coreLesson ?? "")) template.push(slug);
    }
    assert.deepEqual(template, []);
});

test("related lessons name the quality they share, and never the lesson itself", async () => {
    for (const slug of ["brown-bear", "red-fox", "osprey", "kangal", "african-forest-buffalo"]) {
        const lesson = (await getBehaviorLessonBySlug(slug))!;
        const quality = getSharedQuality(lesson)!;
        const related = getLocalRelatedBehaviorLessons(slug, 3, lesson);
        assert.equal(related.length, 3, slug);
        assert.ok(related.every((other) => other.slug !== slug && other.bestUseCases.some((use) => use.toLowerCase() === quality.toLowerCase())), slug);
    }
});

test("no lesson's name becomes a quality with a page", () => {
    assert.deepEqual(getLocalPrincipleSlugs(), [...closedSlugs.powers].sort((left, right) => left.localeCompare(right)));
});

// No lesson of ours says "Healing". The app calls it "Renewal", and its animals keep the page open.
test("a quality page that only the app's word fills keeps its address and its animals, and goes by that word", () => {
    const hub = getLocalPrincipleHubBySlug("healing")!;
    assert.equal(hub.principle, "Renewal");
    assert.ok(hub.lessons.length >= 30, String(hub.lessons.length));
    assert.deepEqual(appWordsOfQualityPage("healing", hub.principle), [], "the page does not explain its own name");
    assert.deepEqual(getLocalPrincipleSlugs().filter((page) => appWordsOfQualityPage(page).includes(getLocalPrincipleHubBySlug(page)!.principle)), ["healing"], "every other page goes by its own word");
});

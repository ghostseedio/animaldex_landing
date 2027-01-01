import assert from "node:assert/strict";
import {test} from "node:test";
import closedSlugs from "@/data/closed-seo-namespace-slugs.json";
import publishedSeoSlugs from "@/data/published-seo-slugs.json";
import {getBehaviorLessonBySlug, getLocalPrincipleHubBySlug, getQualityHubIndex, getQualityPageNeighbours} from "@/data/species-behavior-lessons";
import {appWordsOfQualityPage, qualityPageSlug, toQualitySlug} from "@/lib/quality-pages";
import {originalLessonSlug} from "@/lib/same-animal-pages";

test("every word of the app stands for a quality of some lesson, has no page of its own and leads to one there is", async () => {
    const used = new Set<string>();
    for (const slug of publishedSeoSlugs.lessons) (await getBehaviorLessonBySlug(slug))?.bestUseCases.forEach((quality) => used.add(quality));
    const pages = new Set(closedSlugs.powers);
    const words = closedSlugs.powers.flatMap((page) => appWordsOfQualityPage(page).map((word) => ({page, word})));
    assert.ok(words.length > 25);
    assert.deepEqual(words.filter(({page, word}) => !used.has(word) || pages.has(toQualitySlug(word)) || qualityPageSlug(word) !== page), []);
    assert.equal(qualityPageSlug("Night Work"), "night-work");
    assert.equal(qualityPageSlug("Grace"), null);
});

test("a quality's page lists the animals with its word or the app's, each once", () => {
    for (const [page, word, appWord] of [["patience", "Patience", "Patient Progress"], ["collaboration", "Collaboration", "Partnership"]]) {
        const quality = getLocalPrincipleHubBySlug(page)!;
        assert.ok(quality.speciesCount > 40, page);
        assert.deepEqual(quality.lessons.filter((lesson) => !lesson.bestUseCases.some((name) => name === word || name === appWord)).map((lesson) => lesson.slug), []);
        assert.equal(new Set(quality.speciesSlugs.map(originalLessonSlug)).size, quality.speciesCount);
        assert.ok(quality.speciesSlugs.every((slug) => originalLessonSlug(slug) === slug));
    }
});

test("the hub lists every quality some lesson names, the largest first, and an animal's neighbours are on the page they come from", () => {
    const hub = getQualityHubIndex();
    assert.ok(hub.length > 50);
    assert.deepEqual(hub.map((quality) => quality.speciesCount), hub.map((quality) => quality.speciesCount).sort((left, right) => right - left));
    assert.ok(!hub.some((quality) => quality.principleSlug === "armored-direction"));
    const teamwork = getLocalPrincipleHubBySlug("teamwork")!.speciesSlugs;
    const animal = [...teamwork].sort()[Math.floor(teamwork.length / 2)]; // any animal from the middle of the list: lessons are rewritten, so no name is fixed here
    const neighbours = getQualityPageNeighbours("teamwork", animal);
    assert.equal(neighbours.length, teamwork.length - 1);
    assert.ok(neighbours[0] > animal && !neighbours.includes(animal) && neighbours.every((slug) => teamwork.includes(slug)));
});

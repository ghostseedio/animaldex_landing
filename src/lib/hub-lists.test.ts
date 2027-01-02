/** The compact lists behind the hub pages: what is packed for the page comes out the same, and nothing published is left out. */
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {dirname, join} from "node:path";
import test from "node:test";
import {fileURLToPath} from "node:url";
import {lessonIndex, newestLessons, publishedLessonCount, publishedLessons} from "@/data/lesson-index";
import publishedSlugs from "@/data/published-seo-slugs.json";
import {countIndexedSpecies, speciesIndexGroups, speciesSummary} from "@/data/species-index";
import {packNames, slugFromName, unpackNames, type NamedSlug} from "@/lib/compact-names";
import {fillHubIndex, hubIndexWords} from "@/lib/hub-index-words";
import {originalAnimalSlug, originalLessonSlug} from "@/lib/same-animal-pages";
import {getPublishedSpeciesForContent} from "@/lib/static-species-overlay";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const hubs = join(root, "app/[locale]/(composited)");

test("packed names come out as they went in", () => {
    const names: NamedSlug[] = [["lion", "Lion"], ["red-fox", "Red Fox"], ["malayan-box-turtle", "Malayan Box Turtle"], ["pallas-cat", "Pallas's Cat"]];
    assert.deepEqual(unpackNames(packNames(names)), names);
    assert.equal(packNames([["red-fox", "Red Fox"]]), "Red Fox", "a slug the name already gives is not written twice");
    assert.equal(slugFromName("Red Fox"), "red-fox");
    assert.deepEqual(unpackNames(packNames([])), []);
});

test("the species index holds every published guide exactly once", () => {
    const groups = speciesIndexGroups();
    const slugs = groups.flatMap((group) => group.animals.map(([slug]) => slug));
    assert.equal(new Set(slugs).size, slugs.length, "no guide stands in two groups");
    // An animal with two pages stands here once (src/lib/same-animal-pages.ts).
    assert.deepEqual([...slugs].sort(), publishedSlugs.animals.filter((slug) => originalAnimalSlug(slug) === slug).sort());
    assert.ok(countIndexedSpecies() <= slugs.length);

    for (const group of groups) {
        assert.ok(group.animals.length > 0, `${group.id} is not empty`);
        assert.deepEqual(unpackNames(packNames(group.animals)), group.animals.map(([slug, name]) => [slug, name]), `${group.id} survives packing`);
    }
});

test("the summary on /animals links to guides that exist", () => {
    const published = new Set(publishedSlugs.animals);
    const summary = speciesSummary();
    assert.ok(summary.length >= 5);
    for (const group of summary) {
        assert.ok(group.count > 0);
        for (const [slug] of group.examples) assert.ok(published.has(slug), `${slug} is a published guide`);
    }
});

test("the lesson index holds every published lesson once, under its main address, with an animal and a title", async () => {
    const lessons = await lessonIndex();
    assert.equal(lessons.length, publishedLessonCount);
    assert.deepEqual(lessons.map(([slug]) => slug).sort(), publishedSlugs.lessons.filter((slug) => originalLessonSlug(slug) === slug).sort());
    for (const [slug, animal, lesson] of lessons) {
        assert.ok(animal.trim(), `${slug} has an animal`);
        assert.ok(lesson.trim(), `${slug} has a lesson title`);
    }
    assert.deepEqual(unpackNames(packNames(lessons.map(([slug, animal]) => [slug, animal] as const))), lessons.map(([slug, animal]) => [slug, animal]));
    const animals = lessons.map(([, animal]) => animal);
    assert.deepEqual(animals, [...animals].sort((left, right) => left.localeCompare(right, "en")), "A to Z by animal");
});

test("the lesson hub shows the lessons of the lesson pages, and the newest animals as the newest", async () => {
    const lessons = await publishedLessons();
    assert.deepEqual(lessons.map(({slug, displayName, principleName}) => [slug, displayName, principleName]), await lessonIndex());
    const newest = newestLessons(lessons, 3);
    assert.equal(new Set(newest.map(({slug}) => slug)).size, 3);
    const day = (slug: string) => getPublishedSpeciesForContent(slug)?.publishedAt ?? "";
    assert.ok(newest.every(({slug}, place) => day(slug) && (place === 0 || day(slug) <= day(newest[place - 1].slug))));
    assert.ok(lessons.every(({slug}) => day(slug) <= day(newest[0].slug)));
    // The database would say something else until its first reading after a release.
    assert.match(readFileSync(join(hubs, "(answers)/animal-powers/page.tsx"), "utf8"), /const lessons = await publishedLessons\(\);/);
});

test("the search on /animal-powers goes to the list, and nothing links to a filtered hub", () => {
    const hub = readFileSync(join(hubs, "(answers)/animal-powers/page.tsx"), "utf8");
    assert.match(hub, /const LESSON_INDEX_PATH = "\/animal-powers\/a-z";/);
    assert.match(hub, /<form action=\{LESSON_INDEX_PATH\} method="get"/);
    for (const file of ["(answers)/animal-powers/page.tsx", "(answers)/animal-powers/lesson-cards.tsx", "(answers)/animal-powers/a-z/page.tsx"]) {
        assert.doesNotMatch(readFileSync(join(hubs, file), "utf8"), /\?(q|tag)=/, `${file} writes no filtered address`);
    }
});

test("the big lists stay on the server: no browser file imports them", () => {
    const browserFiles = [
        "comparisons/_components/comparisons-directory.tsx",
        "animals/a-z/species-index-list.tsx",
        "animals/species-directory.tsx",
        "animals/_components/universal-search-field.tsx",
        "pokemon-animals/pokemon-animal-index.tsx",
        "animal-trials/trial-cards.tsx",
        "qualities/qualities-library-client.tsx",
        "(answers)/animal-powers/lesson-cards.tsx",
        "(answers)/animal-powers/a-z/lesson-index-list.tsx"
    ];
    for (const file of browserFiles) {
        const source = readFileSync(join(hubs, file), "utf8");
        assert.match(source, /^"use client";/, `${file} runs in the browser`);
        assert.doesNotMatch(source, /import (?!type)[^;]*from "@\/data\/(comparison-library|species-index|lesson-index|species-behavior-lessons|pokemon-animal-matches|place-animals|published-seo-[a-z-]+\.json)"/, `${file} must not pull a whole list into the bundle`);
    }
});

test("the hub words are the same set in both languages and leave no gap", () => {
    const en = hubIndexWords("en");
    const id = hubIndexWords("id");
    assert.deepEqual(Object.keys(en).sort(), Object.keys(id).sort());
    for (const words of [en, id]) {
        for (const [key, text] of Object.entries(words)) assert.ok(String(text).trim(), `${key} is not empty`);
    }
    const holes = (text: string) => (text.match(/\{[a-zA-Z]+\}/g) ?? []).sort();
    for (const key of Object.keys(en) as Array<keyof typeof en>) assert.deepEqual(holes(String(en[key])), holes(String(id[key])), `${key} has the same gaps`);
    assert.doesNotMatch(fillHubIndex(en.lessonsIndexMetaTitle, {count: "2,758"}), /\{/);
    assert.ok(`${fillHubIndex(en.lessonsIndexMetaTitle, {count: "2,758"})} | AnimalDex`.length <= 60);
    assert.ok(fillHubIndex(en.lessonsIndexDescription, {count: "2,758"}).length <= 155, `${fillHubIndex(en.lessonsIndexDescription, {count: "2,758"}).length}`);
    assert.ok(`${en.trialsMetaTitle} | AnimalDex`.length <= 60 && `${id.trialsMetaTitle} | AnimalDex`.length <= 60);
});

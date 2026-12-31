import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import React, {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {blogPosts} from "@/data/blog";
import {legendaryEarthBeastEntries} from "@/data/legendary-earth-beasts";
import {lessonBreakdowns} from "@/data/lesson-breakdowns";
import {publishedLessons} from "@/data/lesson-index";
import {lessonOfSymbolismArticle, symbolismArticleOf} from "@/data/symbolism-articles";
import {decodeAnimalCase} from "@/lib/animal-cases";
import {TITLE_MAX} from "@/lib/brand-title";
import {lessonSymbolism, symbolismMeta} from "@/lib/lesson-symbolism";
import {articleCopy} from "@/lib/machine-copies/articles";
import {isPublishedLessonSlug} from "@/lib/published-seo-slugs";

/** "What does the fox symbolize?": the lesson pages answer it, and the pages about symbolism lead to them. */

(globalThis as {React?: typeof React}).React = React;
const serverOnly = require.resolve("server-only");
require.cache[serverOnly] = {id: serverOnly, filename: serverOnly, loaded: true, exports: {}} as unknown as NodeModule;
const read = (file: string) => fs.readFileSync(file, "utf8");
const LESSON_PAGE = "src/app/[locale]/(composited)/(answers)/animal-powers/[slug]/page.tsx";

const LESSON = {slug: "test-lizard", displayName: "Komodo Dragon", principleName: "Patience", shortMotto: "Wait well.", bestUseCases: ["Patience", "Right Timing", "Focus", "Calm"]};
const source = {s1: {title: "A page", url: "https://example.org/a"}};
const story = decodeAnimalCase({
    slug: "test-lizard", animal_name: "test lizard", word: "Waiting", sentence: "It grows into waiting.", motto: "Climb first.",
    sections: {story: [{key: "does", title: "Up a tree", paragraphs: [{text: "It climbs.", sources: ["s1"]}]}, {key: "beliefs", title: "Two of a kind", paragraphs: [{text: "Islanders told of twins.", sources: ["s1"]}]}]}, sources: source
});
const fullCase = decodeAnimalCase({
    slug: "test-lizard", animal_name: "test lizard", word: "Tasting", sentence: "It tastes before it bites.", motto: "Taste first.",
    sections: {beliefs: {blocks: [
        {id: "f1", clue: "The twin", label: "Belief", people: "Islanders", text: "The dragon is a sister.", sources: ["s1"]},
        {id: "f2", clue: "The guest", label: "Belief", people: "Sailors", text: "It came by ship.", sources: ["s1"]},
        {id: "f3", clue: "Two tales", label: "Our reading", text: "Both are about family.", sources: []}
    ], tells_us: "Near it, people call it family."}}, sources: source
});

test("every animal's lesson page says what the animal symbolizes, as our own reading; a rock or a place does not", async () => {
    const places = new Set(legendaryEarthBeastEntries.map(({slug}) => slug));
    const lessons = await publishedLessons();
    assert.ok(lessons.length > 2_700);
    for (const lesson of lessons) {
        const answer = lessonSymbolism(lesson, null, null);
        if (places.has(lesson.slug)) {
            assert.equal(answer, null, lesson.slug);
            continue;
        }
        assert.match(answer!.question, /^What (?:does the \S.*|do \S.* (?:cattle|oysters)) symbolize\?$/, lesson.slug);
        assert.ok(new RegExp(`symbolizes? “${lesson.principleName.replace(/[()?.*+]/g, "\\$&")}”`).test(answer!.ours), lesson.slug);
        assert.match(answer!.ours, /That is our own reading of how (?:it lives|they live)\. It isn't an ancient teaching or a scientific finding\.$/, lesson.slug);
        assert.doesNotMatch(answer!.answer, /undefined|null|  /, lesson.slug);
    }
});

test("the answer names the lesson once, and a full case its own word", () => {
    assert.equal(lessonSymbolism(LESSON, null, null)!.ours.split(". ")[0], "To us, the Komodo dragon symbolizes “Patience”, and with it right timing, focus and calm");
    const cattle = lessonSymbolism({...LESSON, slug: "jersey-cattle", displayName: "Jersey Cattle"}, null, null)!;
    assert.equal(cattle.question, "What do Jersey cattle symbolize?");
    assert.match(cattle.ours, /^To us, Jersey cattle symbolize “Patience”, .* our own reading of how they live\./);
    const own = lessonSymbolism(LESSON, fullCase, null)!;
    assert.match(own.ours, /^To us, the Komodo dragon symbolizes “Tasting”\. It tastes before it bites\. That is our own reading/);
    // The case whose lesson the animal has taken over speaks of the one lesson.
    assert.match(lessonSymbolism({...LESSON, shortMotto: "Taste first."}, fullCase, null)!.ours, /symbolizes “Patience”/);
});

test("what people have believed is where the page tells it, and every marked-up word is on the page", async () => {
    const ofStory = lessonSymbolism(LESSON, story, null)!;
    assert.deepEqual(ofStory.beliefs, {href: "#case-beliefs", label: "Two of a kind"});
    assert.ok(ofStory.answer.endsWith("What people have believed: Islanders told of twins."));
    const ofCase = lessonSymbolism(LESSON, fullCase, null)!;
    assert.deepEqual(ofCase.beliefs, {href: "#case-beliefs", label: "2 beliefs, each with its people, place and time"});
    assert.ok(ofCase.answer.endsWith("What people have believed: Near it, people call it family."));
    for (const breakdown of lessonBreakdowns) {
        const older = lessonSymbolism(LESSON, null, breakdown)!;
        assert.equal(older.beliefs!.href, "#what-people-have-believed");
        assert.ok(older.answer.endsWith(breakdown.article ? `What people have believed: ${breakdown.article.summary}` : "a scientific finding."), breakdown.slug);
    }

    const {default: SymbolismSection} = await import("@/app/[locale]/(composited)/(answers)/animal-powers/[slug]/_components/symbolism-section");
    const {default: AnimalStory} = await import("@/app/[locale]/(composited)/_components/animal-story");
    const shown = (data: NonNullable<ReturnType<typeof lessonSymbolism>>) => renderToStaticMarkup(createElement(SymbolismSection, {data, article: null})).replace(/&#x27;/g, "'");
    assert.ok(shown(ofCase).includes(ofCase.ours) && shown(ofCase).includes(ofCase.believed!));
    const told = renderToStaticMarkup(createElement(AnimalStory, {data: story!}));
    assert.ok(told.includes("id=\"case-beliefs\"") && told.includes("Islanders told of twins."));
    assert.doesNotMatch(shown(lessonSymbolism(LESSON, null, null)!), /<dl/);

    const page = read(LESSON_PAGE);
    assert.ok(page.includes("mainEntity: [...(symbolism ? [symbolism] : []), ...faqItems]") && page.includes("{symbolism ? <SymbolismSection data={symbolism}"));
});

test("only a page that tells what people have believed is called symbolism in search results, and not beside an article of that name", async () => {
    const question = "What Can We Learn from the Komodo Dragon?";
    assert.equal(symbolismMeta(LESSON, null, {question}), null);
    assert.deepEqual(symbolismMeta(LESSON, story, {question}), {
        title: "Komodo Dragon Symbolism: What Can We Learn from It?",
        description: "What the Komodo dragon symbolizes: what people have believed about it, how it really lives, and the lesson we took from that: Patience."
    });
    assert.match(symbolismMeta(LESSON, fullCase, {question})!.description, /: Tasting\.$/);
    for (const {displayName, ...rest} of await publishedLessons()) {
        const {title, description} = symbolismMeta({...rest, displayName}, story, {question: `What Can We Learn from the ${displayName}?`}) ?? {title: "", description: ""};
        assert.ok(title.length <= TITLE_MAX || title.startsWith("What Can We Learn"), title);
        assert.ok(description.length <= 200, `${description.length}: ${description}`);
    }
    assert.ok(read(LESSON_PAGE).includes("symbolismArticleOf(lesson.slug) ? null : symbolismMeta("));
});

test("a symbolism article and its animal's lesson page lead to each other", () => {
    const articles = blogPosts.map(({slug}) => slug).filter((slug) => slug.endsWith("-symbolism"));
    assert.ok(articles.length >= 42);
    for (const article of [...articles, "honey-badger-symbolism"]) {
        const lesson = lessonOfSymbolismArticle(article);
        assert.ok(lesson && isPublishedLessonSlug(lesson), `${article}: ${lesson}`);
        assert.equal(symbolismArticleOf(lesson), article);
    }
    assert.equal(symbolismArticleOf("domestic-cat"), "cat-symbolism", "an animal with two pages has the article of either");
    assert.equal(lessonOfSymbolismArticle("petrified-giants"), null);
    assert.equal(symbolismArticleOf("house-fly"), null);
    assert.match(read("src/app/[locale]/(composited)/blog/[slug]/page.tsx"), /\{articleLesson \? <ArticleLesson data=\{articleLesson\} \/> : null\}\s*<ArticleBeliefs/);
});

test("the text copies say the same", async () => {
    const {lessonCopy} = await import("@/lib/machine-copies/lessons");
    const otter = await lessonCopy("sea-otter");
    assert.match(otter!, /\n## What does the sea otter symbolize\?\n\nTo us, the sea otter symbolizes “Tool Use”, and with it .*It isn't an ancient teaching or a scientific finding\.\n/);
    assert.doesNotMatch((await lessonCopy(legendaryEarthBeastEntries[0].slug))!, /symbolize/);
    const fox = blogPosts.find(({slug}) => slug === "fox-symbolism")!;
    assert.match(articleCopy(fox, {slug: "fox", title: "What can we learn from the fox?", text: "“Clever”: Look twice."}), /\n## Its lesson\n\n\[What can we learn from the fox\?\]\(https:\/\/animaldex\.app\/animal-powers\/fox\): “Clever”: Look twice\.\n/);
    assert.doesNotMatch(articleCopy(fox), /## Its lesson/);
});

test("the animal's page and the symbolism hub lead to the lesson pages", () => {
    assert.ok(read("src/app/[locale]/(composited)/animals/[slug]/page.tsx").includes("symbolismHref={lessonHref && !legendaryBeast ? `${lessonHref}#symbolism` : null}"));
    const hub = read("src/app/[locale]/(composited)/(answers)/animal-symbolism/page.tsx");
    const told = [.../const TOLD_ANIMALS = \[([\s\S]*?)\];/.exec(hub)![1].matchAll(/"([a-z-]+)"/g)].map((match) => match[1]);
    assert.equal(new Set(told).size, 30);
    for (const slug of told) assert.ok(isPublishedLessonSlug(slug) && symbolismArticleOf(slug) === null, slug);
    for (const locale of ["en", "id"]) {
        const words = (JSON.parse(read(`src/data/locales/${locale}.json`)) as {animalSymbolism: Record<string, string>}).animalSymbolism;
        for (const key of ["yourAnimalTitle", "yourAnimalDescription", "yourAnimalPlaceholder"]) assert.ok(words[key], `${locale} ${key}`);
    }
});

import assert from "node:assert/strict";
import test from "node:test";
import React, {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {ANIMAL_CASE_COLUMNS, STORY_LABELS, caseClue, caseLabel, caseSourceLinks, caseTally, caseTheory, decodeAnimalCase, lessonIsOfCase, lessonWithCase, newLessonOf, paragraphsOf, plainWordsTell} from "@/lib/animal-cases";
import {fetchAnimalCase, fetchAnimalCaseDates} from "@/lib/animal-cases-server";
import {lessonPageBrief} from "@/lib/lesson-page-brief";
import {lessonSymbolism, symbolismMeta} from "@/lib/lesson-symbolism";
import {caseInText} from "@/lib/machine-copies/cases";

(globalThis as {React?: typeof React}).React = React;
const serverOnly = require.resolve("server-only");
require.cache[serverOnly] = {id: serverOnly, filename: serverOnly, loaded: true, exports: {}} as unknown as NodeModule;
/** The full case as its lesson page shows it. */
const casePage = async (toldAbove: boolean) => {
    const {default: AnimalCaseSections} = await import("@/app/[locale]/(composited)/(answers)/animal-powers/[slug]/_components/animal-case");
    return renderToStaticMarkup(createElement(AnimalCaseSections, {data: decodeAnimalCase(ROW)!, toldAbove}));
};

const source = (short: string, url: string) => ({title: `${short} page`, who: short, year: "2020", url, short});
const ROW = {
    slug: "test-lizard",
    animal_name: "test lizard",
    scope: "All facts are about the test lizard.",
    word: "Patience",
    sentence: "It grows into waiting.",
    dark_side: "Greed.",
    motto: "Climb first.",
    strongest_clues: [{clue: "h1", name: "The young climb trees", text: "The young climb."}],
    does_not_fit: ["One team's study."],
    plain: {text: "It climbs, then it waits.", example: "A new player runs a lot.", motto: "Climb first."},
    opening: "When does the one turn into the other?",
    sections: {
        biology: {blocks: [{id: "b1", clue: "Iron on the teeth", label: "Fact", certainty: "one study", text: "The edges hold iron.", sources: ["s1", "s2"]}], tells_us: "It is built to bite."},
        behavior: {blocks: [
            {id: "h1", clue: "Up the tree", label: "Fact", certainty: "disputed", text: "The young run up a tree.", sources: ["s1", "missing"]},
            {id: "h2", clue: "", label: "Fact", text: "A clue without a title is left out.", sources: []}
        ], tells_us: null},
        beliefs: {blocks: [{id: "f1", clue: "The twin", label: "Belief", people: "Islanders", place: "Komodo", period: "told today", text: "The dragon is a sister.", sources: ["s3"]}], not_found: ["Nothing in the Bible."]},
        inner_readings: {blocks: [
            {id: "i1", clue: "The child kept for later", label: "Belief", tradition: "Jung", kind: "said", text: "The child is hidden.", sources: ["s3"]},
            {id: "i2", clue: "What goes up", label: "Our reading", tradition: "Jung", kind: "we_think", text: "It climbs by itself.", sources: []}
        ]},
        coincidences: {entries: [{clue: "Two halves", rating: "Fun", text: "Both have two.", sources: ["s3"]}], tells_us: "None of it proves anything."},
        ideas: {entries: [{name: "Patience", sentence: "Wait long.", outcome: "Kept.", tests: [{clue: "b1", verdict: "partly", why: "Sharp."}, {clue: "h1", verdict: "against", why: "It climbs."}, {clue: "f1", verdict: "fits", why: "It waits."}]}], how_it_changed: "First one half, then both."},
        neighbors: {entries: [{animal: "Pike", scientific_name: "Esox lucius", fits: "no", why: "It never climbs.", sources: ["s2"]}], tells_us: "Only this one changes."},
        best_known: {entries: [{fact: "It is big.", found_in: ["s1", "s2", "s3"]}]}
    },
    sources: {s1: source("San Diego Zoo", "https://example.org/a"), s2: source("San Diego Zoo", "https://example.org/b"), s3: source("KITLV", "https://example.org/c"), s4: {title: "No address", url: "javascript:alert(1)"}},
    qa: {score: 1},
    internal: {our_data: ["a note to ourselves"]}
};

test("a row becomes a case; broken entries and unknown sources are left out", () => {
    const data = decodeAnimalCase(ROW)!;
    assert.deepEqual(data.parts.map((part) => [part.key, part.blocks.length]), [["biology", 1], ["behavior", 1], ["beliefs", 1], ["inner_readings", 2]]);
    assert.deepEqual(caseClue(data, "h1")!.sources, ["s1"]);
    assert.deepEqual(Object.keys(data.sources), ["s1", "s2", "s3"], "a source without a web address is no link");
    assert.equal(caseClue(data, "h2"), null);
    assert.deepEqual(data.notFound, ["Nothing in the Bible."]);
    assert.deepEqual(data.strongestClues, [{clue: "h1", text: "The young climb."}], "the clue's short name is for the app card");
});

/** The shorter page of an animal: one story, its sources, no lists of clues. */
const STORY_ROW = {
    ...ROW,
    does_not_fit: ["Old ones climb too."],
    strongest_clues: [{clue: "c1", name: "Up the tree", text: "The young climb."}, {clue: "c2", name: "Down again", text: "The old wait."}],
    sections: {lesson: "kept", story: [
        {key: "does", title: "A tree for the small", paragraphs: [{text: "The young run up a tree.", sources: ["s1", "missing"]}, {text: "The old stay below.", sources: ["s1", "s2"]}, {text: " "}]},
        {key: "conclusion", title: "Why we stayed with waiting", paragraphs: [{text: "First it climbs.", sources: []}]},
        {key: "life", title: "", paragraphs: [{text: "A part without a heading is left out.", sources: []}]}
    ]}
};

test("a story becomes a page: its parts in order, each with its own sources once", () => {
    const data = decodeAnimalCase(STORY_ROW)!;
    assert.deepEqual(data.story, [
        {key: "does", title: "A tree for the small", paragraphs: ["The young run up a tree.", "The old stay below."], sources: ["s1", "s2"]},
        {key: "conclusion", title: "Why we stayed with waiting", paragraphs: ["First it climbs."], sources: []}
    ]);
    assert.equal(data.example, "A new player runs a lot.");
    assert.ok(data.story.every((part) => STORY_LABELS[part.key]));
    assert.deepEqual(decodeAnimalCase(ROW)!.story, [], "a full case is no story");

    const text = caseInText(data).filter(Boolean).join("\n\n");
    for (const line of ["## The case of the test lizard", "## What it does: A tree for the small", "The old stay below.\n\nSource: [San Diego Zoo](https://example.org/a)", "## What we concluded", "**For example:** A new player runs a lot."]) assert.ok(text.includes(line), line);
    assert.doesNotMatch(text, /undefined|null|note to ourselves/);
});

test("the page speaks of the lesson its story came to", () => {
    const lesson = {slug: "test-lizard", principleName: "Strength", principleExpression: "Be strong", coreLesson: "Bite hard.", biologicalBasis: "Teeth.", shortMotto: "Bite.", applicationExample: "Bite an apple.", bestUseCases: ["Strength"]};
    const [kept, changed] = ["kept", "new"].map((word) => decodeAnimalCase({...STORY_ROW, sections: {...STORY_ROW.sections, lesson: word}}));
    assert.equal(lessonWithCase(lesson, null), lesson);
    assert.equal(lessonWithCase(lesson, decodeAnimalCase(ROW)), lesson, "a full case left the lesson's lines to the lesson");
    assert.deepEqual(lessonWithCase(lesson, kept), {...lesson, shortMotto: "Climb first.", applicationExample: "A new player runs a lot."});
    assert.deepEqual(lessonWithCase(lesson, changed), {slug: "test-lizard", principleName: "Patience", principleExpression: null, coreLesson: "It grows into waiting.", biologicalBasis: "The young climb. The old wait.", shortMotto: "Climb first.", applicationExample: "A new player runs a lot.", bestUseCases: []}, "what the old lesson was best for goes with it");
    assert.equal(newLessonOf(kept), null);
});

test("a full case tells its example and motto once: in the lesson that is its own, or in the case", async () => {
    const data = decodeAnimalCase(ROW)!;
    const lesson = {slug: "test-lizard", principleName: "Patience", principleExpression: null, coreLesson: "Try, then wait.", biologicalBasis: "Teeth.", shortMotto: "Climb first.", applicationExample: "Run a lot.", bestUseCases: ["Patience"]};
    assert.equal(lessonIsOfCase(lesson, data), true);
    assert.deepEqual(lessonWithCase(lesson, data), {...lesson, applicationExample: "A new player runs a lot."}, "one motto: the lesson tells the whole example");
    assert.equal(lessonIsOfCase({shortMotto: "Bite."}, data), false);

    const [own, told] = [await casePage(false), await casePage(true)];
    const [ownText, toldText] = [false, true].map((toldAbove) => caseInText(data, toldAbove).filter(Boolean).join("\n\n"));
    for (const words of ["A new player runs a lot.", "Climb first."]) {
        for (const place of [own, ownText]) assert.equal(place.split(words).length, 2, `${words} stands once`);
        for (const place of [told, toldText]) assert.equal(place.includes(words), false, words);
    }
});

test("every word of a full case is on its page", async () => {
    const page = await casePage(false);
    const {beliefs, ideas, neighbors, coincidences, biology, behavior, inner_readings, best_known} = ROW.sections;
    const blocks: {clue: string; text: string}[] = [...biology.blocks, ...behavior.blocks, ...beliefs.blocks, ...inner_readings.blocks];
    const said = [
        ROW.opening, ROW.sentence, ROW.dark_side, ROW.motto, ROW.plain.text, ROW.plain.example, ...ROW.does_not_fit, ...ROW.strongest_clues.map(({text}) => text),
        ...blocks.filter(({clue}) => clue).flatMap(({clue, text}) => [clue, text]),
        biology.tells_us, ...beliefs.not_found, ...coincidences.entries.flatMap(({clue, text}) => [clue, text]), coincidences.tells_us,
        ...ideas.entries.flatMap(({name, tests}) => [name, ...tests.map(({why}) => why)]), ideas.how_it_changed, ...neighbors.entries.flatMap(({animal, why}) => [animal, why]), neighbors.tells_us,
        ...best_known.entries.map(({fact}) => fact)
    ].filter((words): words is string => typeof words === "string");
    for (const words of said) assert.ok(page.includes(words.replace(/'/g, "&#x27;")), words);
});

test("\"In plain words\" has a paragraph for each of its parts; the chat and the text copy read it as running text", async () => {
    const parts = ["Rush, and you miss it. So wait a little.", "The lizard climbs, then it waits.", "Ana waits a day. Then she writes back."];
    assert.deepEqual(paragraphsOf(parts.join("\n\n")), parts);
    assert.deepEqual(paragraphsOf(`\n${parts.join("\r\n \r\n\n")}\n`), parts);
    assert.deepEqual(paragraphsOf("One line.\nAnd its end."), ["One line.\nAnd its end."], "only a blank line makes a new paragraph");

    const {default: AnimalStory} = await import("@/app/[locale]/(composited)/_components/animal-story");
    const {default: AnimalCaseSections} = await import("@/app/[locale]/(composited)/(answers)/animal-powers/[slug]/_components/animal-case");
    const lesson = {slug: "test-lizard", displayName: "Komodo Dragon", principleName: "Patience", principleExpression: null, coreLesson: "Wait.", biologicalBasis: "Teeth.", shortMotto: "Climb first.", applicationExample: "", bestUseCases: []};
    for (const [row, Page] of [[ROW, AnimalCaseSections], [STORY_ROW, AnimalStory]] as const) {
        const shown = (text: string) => {
            const data = decodeAnimalCase({...row, plain: {...row.plain, text}})!;
            const page = renderToStaticMarkup(createElement(Page as typeof AnimalStory, {data}));
            return {data, words: page.slice(page.indexOf("In plain words</h3>")).match(/^.*?<\/div>/)![0]};
        };
        const {data, words} = shown(parts.join("\n\n"));
        assert.ok(words.endsWith(`${parts.map((part) => `<p>${part}</p>`).join("")}</div>`), words);
        assert.ok(shown(parts[0]).words.endsWith(`>${`<p>${parts[0]}</p>`}</div>`), "a text without a blank line is one paragraph");

        const line = parts.join(" ");
        assert.ok(lessonPageBrief(lesson, data, null).includes(`In plain words: ${line}`));
        assert.ok(caseInText(data).filter(Boolean).join("\n\n").includes(`- **In plain words:** ${line}`));
        for (const text of [lessonSymbolism(lesson, data, null)!.answer, symbolismMeta(lesson, data, {question: "What can we learn?"})!.description]) assert.doesNotMatch(text, /\n/);
    }
});

test("where \"In plain words\" tells the example in full, it does not stand a second time beside it", async () => {
    const {default: AnimalStory} = await import("@/app/[locale]/(composited)/_components/animal-story");
    const {default: AnimalCaseSections} = await import("@/app/[locale]/(composited)/(answers)/animal-powers/[slug]/_components/animal-case");
    const example = "Ana waits a day. Then she writes back to her sister.";
    const inFull = "Rush, and you miss it.\n\nThe lizard climbs, then it waits.\n\nAna is angry with her sister. She waits a day, and then she writes back.";
    for (const [row, Page] of [[ROW, AnimalCaseSections], [STORY_ROW, AnimalStory]] as const) {
        for (const [text, told] of [[inFull, true], ["It climbs, then it waits.", false]] as const) {
            const data = decodeAnimalCase({...row, plain: {text, example}})!;
            assert.equal(plainWordsTell(data, example), told);
            assert.equal(renderToStaticMarkup(createElement(Page as typeof AnimalStory, {data})).includes("For example"), !told);
            assert.equal(caseInText(data).filter(Boolean).join("\n\n").includes("**For example:**"), !told);
        }
    }
    assert.equal(plainWordsTell(null, example), false);
});

test("nothing private leaves the row", () => {
    assert.doesNotMatch(JSON.stringify(decodeAnimalCase(ROW)), /note to ourselves|"qa"|internal/);
    assert.doesNotMatch(ANIMAL_CASE_COLUMNS, /\b(qa|internal|qa_score)\b/);
});

test("a row with a hole in it is no case", () => {
    for (const broken of [null, [], {}, {...ROW, sentence: " "}, {...ROW, sections: {}}, {...ROW, sections: "text"}]) assert.equal(decodeAnimalCase(broken), null);
});

test("a statement says what kind it is, and two pages of one house do not read the same", () => {
    const data = decodeAnimalCase(ROW)!;
    assert.equal(caseLabel(caseClue(data, "b1")!), "Fact, from one study");
    assert.equal(caseLabel(caseClue(data, "h1")!), "Fact, still disputed");
    assert.equal(caseLabel(caseClue(data, "f1")!), "Belief · Islanders · Komodo · told today");
    assert.equal(caseLabel(caseClue(data, "i1")!), "Belief · Carl Jung", "what a thinker wrote carries the name");
    assert.equal(caseLabel(caseClue(data, "i2")!), "Our theory", "what we make of it does not");
    assert.deepEqual(caseSourceLinks(data, ["s1", "s2"]).map((link) => link.name), ["San Diego Zoo", "San Diego Zoo (2)"]);
    assert.equal(caseTally(data.ideas.entries[0]), "1 fit, 1 partly, 1 against");
});

test("a page of the shorter kind says which meaning won or lost, and why, on the page's text copy too", () => {
    const ideas = {
        entries: [
            {name: "The brave guard", sentence: "Someone stays awake for the others.", verdict: "lost", outcome: "Nothing in the study shows it.", tests: []},
            {name: "The open side", sentence: "Face the side nobody covers.", verdict: "won", outcome: "It is what was measured.", tests: []}
        ],
        how_it_changed: "We had to take the medal back."
    };
    const data = decodeAnimalCase({...ROW, sections: {...ROW.sections, ideas}})!;
    assert.deepEqual(data.ideas.entries.map(({verdict}) => verdict), ["lost", "won"]);

    const text = caseInText(data).filter(Boolean).join("\n\n");
    assert.match(text, /\*\*The brave guard\*\* \(lost\): Someone stays awake for the others\. Nothing in the study shows it\./);
    assert.match(text, /\*\*The open side\*\* \(won\): Face the side nobody covers\. It is what was measured\./);
    assert.doesNotMatch(text, /0 fit/);
});

test("an old reading says who speaks, whatever the tradition is called", () => {
    const told = (tradition: string) => {
        const inner_readings = {blocks: [{id: "i1", clue: "A clue", label: "Belief", tradition, text: "A text.", sources: []}]};
        return caseLabel(caseClue(decodeAnimalCase({...ROW, sections: {...ROW.sections, inner_readings}})!, "i1")!);
    };
    assert.deepEqual(["Jung", "Hebrew Bible and Ibn Ezra", "other"].map(told), ["Belief · Carl Jung", "Belief · Hebrew Bible and Ibn Ezra", "Belief"]);
});

test("the text copy tells the same case with its sources", () => {
    const text = caseInText(decodeAnimalCase(ROW)!).filter(Boolean).join("\n\n");
    for (const line of ["## The case of the test lizard", "**What we concluded:** It grows into waiting.", "[San Diego Zoo](https://example.org/a), [San Diego Zoo (2)](https://example.org/b)", "## What does not fit", "Belief · Islanders · Komodo · told today"]) assert.ok(text.includes(line), line);
    assert.doesNotMatch(text, /undefined|null|note to ourselves/);
});

test("only published cases are asked for, and an animal without one asks for no row", async () => {
    const [realFetch, asked] = [globalThis.fetch, [] as string[]];
    const kept = {url: process.env.SUPABASE_URL, key: process.env.SUPABASE_ANON_KEY};
    Object.assign(process.env, {SUPABASE_URL: "https://cases.example", SUPABASE_ANON_KEY: "public"});
    globalThis.fetch = (async (input: string) => {
        asked.push(String(input));
        return new Response(JSON.stringify(String(input).includes("select=slug&") ? [{slug: "test-lizard"}] : [ROW]), {status: 200});
    }) as typeof fetch;
    try {
        assert.equal((await fetchAnimalCase("test-lizard", {revalidate: 60}))?.word, "Patience");
        assert.equal(asked.length, 2);
        assert.equal(await fetchAnimalCase("other-lizard", {revalidate: 60}), null);
        assert.equal(asked.length, 3);
        for (const url of asked) assert.match(url, /status=eq\.published/);
        globalThis.fetch = (async () => new Response("no such table", {status: 404})) as typeof fetch;
        assert.equal(await fetchAnimalCase("test-lizard", {revalidate: 60}), null, "without the table the page stands as it did");

        // More animals than the database gives in one answer: the list is read to its end.
        const many = Array.from({length: 1_200}, (_, index) => ({slug: `animal-${index}`}));
        globalThis.fetch = (async (input: string) => {
            const search = new URL(String(input)).searchParams;
            const offset = Number(search.get("offset") ?? 0);
            return new Response(JSON.stringify(search.get("select") === "slug" ? many.slice(offset, offset + 1_000) : [{...ROW, slug: "animal-1100"}]), {status: 200});
        }) as typeof fetch;
        assert.equal((await fetchAnimalCase("animal-1100", {revalidate: 60}))?.slug, "animal-1100");
    } finally {
        globalThis.fetch = realFetch;
        for (const [name, value] of [["SUPABASE_URL", kept.url], ["SUPABASE_ANON_KEY", kept.key]] as const) if (value === undefined) delete process.env[name]; else process.env[name] = value;
    }
});

test("our theory stands apart from the facts and in no fold", () => {
    const data = decodeAnimalCase(ROW)!;
    const {theory, parts} = caseTheory(data);
    assert.deepEqual(theory.map((block) => block.label), theory.map(() => "Our reading"));
    assert.ok(theory.some((block) => block.id === "i2"));
    const inner = parts.find((part) => part.key === "inner_readings");
    assert.equal(inner?.blocks.some((block) => block.label === "Our reading"), false, "it is not told twice");
    assert.equal(parts.length, data.parts.length);
    assert.ok(caseClue(data, "i2"), "a clue still leads to it");
});

test("a case knows the day it last changed, and none where its row says none", () => {
    assert.equal(decodeAnimalCase(ROW)!.changed, null);
    assert.equal(decodeAnimalCase({...ROW, updated_at: "2026-12-30T10:00:00+00:00", published_at: "2027-01-01T08:00:00+00:00"})!.changed, "2027-01-01T08:00:00.000Z");
    assert.equal(decodeAnimalCase({...ROW, updated_at: "2027-01-02T00:00:00Z", published_at: null})!.changed, "2027-01-02T00:00:00.000Z");
});

test("the sitemap's days: one per published case, and none from a table that does not answer", async () => {
    const original = globalThis.fetch;
    const env = {url: process.env.NEXT_PUBLIC_SUPABASE_URL, key: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY};
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "test";
    try {
        const asked: string[] = [];
        globalThis.fetch = (async (input: RequestInfo | URL) => {
            asked.push(String(input));
            return new Response(JSON.stringify([{slug: "test-lizard", updated_at: "2027-01-01T00:00:00Z"}, {slug: "undated"}]));
        }) as typeof fetch;
        assert.deepEqual([...await fetchAnimalCaseDates(60)], [["test-lizard", "2027-01-01T00:00:00.000Z"]]);
        assert.match(asked[0], /status=eq\.published/);

        globalThis.fetch = (async () => new Response("", {status: 500})) as typeof fetch;
        assert.equal((await fetchAnimalCaseDates(60)).size, 0);
    } finally {
        globalThis.fetch = original;
        process.env.NEXT_PUBLIC_SUPABASE_URL = env.url;
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = env.key;
        if (env.url === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
        if (env.key === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    }
});

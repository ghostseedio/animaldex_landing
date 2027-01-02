import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import React, {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {legendaryEarthBeastEntries} from "@/data/legendary-earth-beasts";
import publishedLessons from "@/data/published-seo-lesson-pages.json";
import publishedSlugs from "@/data/published-seo-slugs.json";
import lessonDetails from "@/data/published-species-lesson-details.json";
import lessonRecords from "@/data/published-species-powers.json";
import {getBehaviorLessonBySlug, resolveSpeciesBehaviorProfileForPage} from "@/data/species-behavior-lessons";
import {buildAnimalDreamReading} from "@/lib/animal-dream-reading";
import {buildAnimalMeaningSections} from "@/lib/animal-meaning-sections";
import {besidesLesson, linesBeside, tellOneStory, withoutRepeats} from "@/lib/lesson-lines";
import {getPublishedSpeciesForContent} from "@/lib/static-species-overlay";

/** About 1,500 animals have one sentence as their lesson and as its expression: no page and no prompt says it twice. */

(globalThis as {React?: typeof React}).React = React;
const serverOnly = require.resolve("server-only");
require.cache[serverOnly] = {id: serverOnly, filename: serverOnly, loaded: true, exports: {}} as unknown as NodeModule;

const LINE = "Words that only hurt change nothing. Say what happened and what you want instead.";
/** How often a text says a sentence, in capitals or not and with or without its last mark. */
const times = (text: string, sentence: string) => text.toLowerCase().split(sentence.toLowerCase().replace(/[.!?]+$/, "")).length - 1;

test("a second line is shown where it says something else than the lesson", () => {
    assert.equal(besidesLesson(LINE, LINE), null);
    assert.equal(besidesLesson(`  ${LINE.toUpperCase().replace(/\.$/, "")}  `, LINE), null, "spaces, capitals and the mark at the end make no other sentence");
    assert.equal(besidesLesson("Say what happened and what you want instead!", LINE), null, "nor does a part of it");
    assert.equal(besidesLesson(" It rubs its nose over a comb. ", LINE), "It rubs its nose over a comb.");
    assert.equal(besidesLesson("It rubs its nose over a comb.", null), "It rubs its nose over a comb.");
    for (const none of [null, undefined, "", "  ", "."]) assert.equal(besidesLesson(none, LINE), null);
});

test("the stored copies hold animals with one line for both, and no page gets it as two", async () => {
    const one = Object.values(lessonRecords.powers).filter(({expression, lesson}) => expression === lesson).length
        + publishedLessons.entries.filter(({principleExpression, coreLesson}) => principleExpression === coreLesson).length;
    assert.ok(one > 1000, `${one} animals with one line`);
    for (const slug of publishedSlugs.animals) {
        const profile = resolveSpeciesBehaviorProfileForPage(slug);
        if (profile?.principleExpression) assert.ok(besidesLesson(profile.principleExpression, profile.coreLesson), `/animals/${slug}`);
    }
    for (const slug of publishedSlugs.lessons) {
        const lesson = await getBehaviorLessonBySlug(slug);
        if (lesson?.principleExpression) assert.ok(besidesLesson(lesson.principleExpression, lesson.coreLesson), `/animal-powers/${slug}`);
    }
});

test("the biology and the example beside an animal's lesson are that lesson's own, and nothing stands there where it has none", async () => {
    const stored = Object.entries(lessonDetails.lessons as unknown as Record<string, [string, string, string[]]>);
    assert.ok(stored.length > 900);
    for (const [slug, [biology, example, qualities]] of stored) {
        const profile = resolveSpeciesBehaviorProfileForPage(slug)!;
        assert.deepEqual([profile.biologicalBasis, profile.applicationExample, profile.bestFor], [biology, example, qualities], slug);
    }
    // The lion shows the African lion's lesson, so its biology too: on its animal page and on its lesson page.
    const african = publishedLessons.entries.find(({slug}) => slug === "african-lion")!;
    const lion = resolveSpeciesBehaviorProfileForPage("lion")!;
    assert.deepEqual([lion.principle, lion.biologicalBasis, lion.applicationExample], [african.principleName, african.biologicalBasis, african.applicationExample]);
    assert.equal((await getBehaviorLessonBySlug("lion"))!.biologicalBasis, african.biologicalBasis);
    // No page has the sentences that were once made from a list of traits; a rock has the biology of its real animal, not its own summary again.
    for (const slug of publishedSlugs.animals) assert.doesNotMatch(resolveSpeciesBehaviorProfileForPage(slug)?.biologicalBasis ?? "", /body plan tuned for its niche/, `/animals/${slug}`);
    for (const slug of publishedSlugs.lessons) assert.doesNotMatch((await getBehaviorLessonBySlug(slug))?.biologicalBasis ?? "", /body plan tuned for its niche/, `/animal-powers/${slug}`);
    assert.equal(resolveSpeciesBehaviorProfileForPage("yak")!.biologicalBasis, "");
    for (const {slug} of legendaryEarthBeastEntries) assert.doesNotMatch(resolveSpeciesBehaviorProfileForPage(slug)?.biologicalBasis ?? "", / teaches /, slug);
});

test("a sentence that stands elsewhere on the page is not said again, and no gap is left", () => {
    const text = "The eel sends out strong pulses. They make a hidden fish twitch. Weak ones let it feel its way.";
    assert.equal(withoutRepeats(text, ["Something else.", null, undefined]), text);
    assert.equal(withoutRepeats(text, ["It is long. Weak ones let it feel its way!"]), "The eel sends out strong pulses. They make a hidden fish twitch.");
    assert.equal(withoutRepeats(text, ["They make a hidden fish twitch."]), "", "what follows leans on it");
    assert.equal(withoutRepeats(text, ["the eel sends out strong pulses"]), "");
    assert.equal(withoutRepeats("It rubs its nose. Nobody knows why.", ["Nobody knows why."]), "It rubs its nose. Nobody knows why.", "a short one is no repetition");
    const numbers = "Seven sharks on St. Lucia filmed 20.6 kilometers in all.";
    assert.equal(withoutRepeats(numbers, ["Others filmed 3.6 kilometers in all.", "Lucia filmed 20.6 kilometers in all."]), numbers, "a point in a number or a short name ends no sentence");
});

test("the signs of an animal stand once, under how to identify it", () => {
    assert.deepEqual(linesBeside(["No barbels", "Sifts the bottom.", "Lives in groups"], ["no barbels.", " Sifts  the bottom"]), ["Lives in groups"]);
    let twice = 0;
    for (const slug of publishedSlugs.animals) {
        const entry = getPublishedSpeciesForContent(slug);
        if (!entry) continue;
        const {analysis: {identification}, premiumDetails: {behaviorTraits}} = entry;
        if (linesBeside(behaviorTraits, identification).length === behaviorTraits.length) continue;
        twice += 1;
        // Where the signs were all there was, its day and night are left, under a title of their own.
        if (linesBeside(behaviorTraits, identification).length === 0) assert.ok(entry.databaseSource?.fieldGuide?.sleepPattern, slug);
    }
    assert.ok(twice > 1500, `${twice} records hold them twice`);
    const page = fs.readFileSync("src/app/[locale]/(composited)/animals/[slug]/page.tsx", "utf8");
    assert.ok(page.includes("blocks: [...bulletBlocks(traits), ...paragraphs(databaseFieldGuide?.sleepPattern)]"));
});

test("a story told in other words is the same story", () => {
    const short = "Thies has written a song. For a week he sighs. Then he tells his aunt: \"There's something in my guitar case. You may look.\" She does.";
    assert.equal(tellOneStory(short, "Thies has written a song. For a week he sighs at the table, but nobody knows what it means. On Sunday he tells his aunt, \"There's something in my guitar case. You may look.\""), true);
    assert.equal(tellOneStory(short, "Mia comes home and her brother is lying on the sofa. She asks what he did today. He hung up two loads of washing and walked the dog."), false);
    assert.equal(tellOneStory("", short), false);
});

test("under an animal's lesson the answers name it, and two of them tell it, once each", () => {
    let animals = 0;
    for (const slug of publishedSlugs.animals) {
        const entry = getPublishedSpeciesForContent(slug);
        const profile = resolveSpeciesBehaviorProfileForPage(slug);
        // (A lesson of a word or two can stand in any sentence.)
        if (!entry || !profile || profile.coreLesson.split(" ").length < 5 || profile.bestFor.length === 0) continue;
        animals += 1;
        const input = {
            principle: profile.principle, principleExpression: profile.principleExpression, coreLesson: profile.coreLesson,
            motto: profile.motto, bestFor: profile.bestFor
        };
        const meaning = buildAnimalMeaningSections({...input, animal: entry.name, biologicalBasis: null, systems: null} as unknown as Parameters<typeof buildAnimalMeaningSections>[0]);
        const dream = buildAnimalDreamReading({...input, slug, name: entry.name});
        const told = (text: string) => times(text, profile.coreLesson);
        assert.equal(told(meaning.symbolism.answer), 0, `${slug}: this answer is open right under the lesson`);
        assert.equal(told(meaning.lifeAreas.intro), 0, slug);
        assert.equal(told(meaning.spiritAnimal.answer), 1, slug);
        assert.equal(told(dream.answer), 1, slug);
        assert.equal(told(dream.scenarios.map(({reading}) => reading).join(" ")), 0, slug);
        // Nothing reads like a gap, and a name with a mark of its own ("Does It Still Carry?") gets no second one.
        for (const text of [meaning.symbolism.answer, meaning.lifeAreas.intro, dream.answer, ...dream.scenarios.map(({reading}) => reading)]) {
            assert.doesNotMatch(text, /undefined|null|\s{2}|[?!]\.|\?\?|: *[.,]|: *$/, `${slug}: ${text}`);
        }
    }
    assert.ok(animals > 2500, `${animals} animals`);
});

test("an expression that says something else keeps its place", () => {
    const input = {
        animal: "red assassin bug", principle: "Hurt or Hold", principleExpression: "Its bite works two ways", coreLesson: LINE, motto: "Aim first.",
        biologicalBasis: "", bestFor: ["Calm"], systems: null
    } as unknown as Parameters<typeof buildAnimalMeaningSections>[0];
    assert.match(buildAnimalMeaningSections(input).symbolism.answer, /symbolizes hurt or hold: its bite works two ways\. It represents calm\./);
    assert.match(buildAnimalMeaningSections({...input, principleExpression: LINE}).symbolism.answer, /symbolizes “Hurt or Hold”\. It represents calm\./);
    const dream = (principleExpression: string) => buildAnimalDreamReading({slug: "red-assassin-bug", name: "Red Assassin Bug", principle: "Hurt or Hold", principleExpression, coreLesson: LINE, bestFor: ["Calm"]}).answer;
    assert.match(dream("Its bite works two ways"), /principle is Hurt or Hold: its bite works two ways\. Read the moment/);
    assert.match(dream(LINE), /principle is “Hurt or Hold”\. Read the moment/);
});

test("\"Its lesson\" on the animal's page: one line as the headline, or the expression over the lesson", async () => {
    const {default: Guide} = await import("@/app/[locale]/(composited)/animals/[slug]/species-animal-power-guide");
    const page = (expression: string | null) => renderToStaticMarkup(createElement(Guide, {
        animalName: "Red Assassin Bug", iconSvg: null, dream: null, meaning: null, lessonHref: null, symbolismHref: null, ownership: null,
        power: {name: "Hurt or Hold", expression, lesson: LINE, motto: "Aim first.", basis: null, example: null}, labels: {eyebrow: "Its lesson", basis: "Basis", example: "Example"}
    }));
    const headline = (text: string) => new RegExp(`<p class="[^"]*text-primary-100">${text.replace(/[.?]/g, "\\$&")}</p>`);
    assert.match(page(null), headline(LINE));
    assert.equal(times(page(null), LINE), 1);
    assert.match(page("Its bite works two ways."), headline("Its bite works two ways."));
    assert.equal(times(page("Its bite works two ways."), LINE), 1);
});

test("a person's own animal shows its lesson the same way", async () => {
    const {default: Band} = await import("@/components/animal-detail/animal-powers/animal-power-band");
    const card = (principleExpression: string) => renderToStaticMarkup(createElement(Band, {power: null, profile: {
        speciesProfileId: "1", principleName: "Hurt or Hold", principleExpression, coreLesson: LINE, shortMotto: "Aim first.", corePattern: null, biologicalBasis: null, applicationExample: null,
        behavioralEvidence: [], powerContinuum: null, embodimentPractices: [], reflectionQuestions: [], relatedPowers: [], availability: "legacy"
    }}));
    assert.equal(times(card(LINE), LINE), 1);
    assert.match(card("Its bite works two ways."), /Its bite works two ways\.<\/p><p[^>]*>Words that only hurt/);
});

test("the lesson's own page and its text copy tell the lesson at the top, and give its motto and example once each below", async () => {
    const page = fs.readFileSync("src/app/[locale]/(composited)/(answers)/animal-powers/[slug]/page.tsx", "utf8");
    const open = page.slice(page.indexOf("return ("), page.indexOf("<FaqList"));
    assert.equal(open.split("lesson: lesson.coreLesson").length - 1, 1);
    assert.equal(open.split("{lesson.applicationExample}").length - 1, 1);
    assert.ok(open.includes("plainWordsTell(animalCase, lesson.applicationExample) ? null"));
    assert.equal(open.split("{lesson.shortMotto || lesson.coreLesson}").length - 1, 1);

    const {lessonCopy} = await import("@/lib/machine-copies/lessons");
    const jersey = publishedLessons.entries.find(({slug}) => slug === "jersey-cattle")!;
    assert.equal(jersey.principleExpression, jersey.coreLesson, "the example of an animal with one line");
    assert.equal(times((await lessonCopy("jersey-cattle"))!, jersey.coreLesson), 1);
});

test("the chat, the posts and the films are given the line once", async () => {
    const {animalRecords} = await import("@/lib/social-content/plan");
    const [slug, {name, lesson}] = Object.entries(lessonRecords.powers).find(([, record]) => record.expression === record.lesson)!;
    assert.deepEqual(animalRecords({species: [{slug, name: "An animal"}]} as unknown as Parameters<typeof animalRecords>[0]), [`An animal: its lesson is "${name}": ${lesson}`]);

    const [realFetch, url, key] = [globalThis.fetch, process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY];
    process.env.SUPABASE_URL = "https://example.supabase.co";
    process.env.SUPABASE_ANON_KEY = "test";
    let expression = LINE;
    globalThis.fetch = (async (input: RequestInfo | URL) => new Response(JSON.stringify(String(input).includes("/species_behavior_principles?")
        ? [{species_profile_id: "1", principle_name: "Hurt or Hold", principle_expression: expression, core_lesson: LINE, short_motto: "Aim first."}]
        : []))) as typeof fetch;
    try {
        const {buildAskSpeciesGrounding} = await import("@/data/ask-grounding");
        const facts = async () => {
            const power = (await buildAskSpeciesGrounding("european-robin"))?.power;
            return [power?.principleName, power?.principleExpression, power?.coreLesson];
        };
        assert.deepEqual(await facts(), ["Hurt or Hold", null, LINE]);
        expression = "Its bite works two ways.";
        assert.deepEqual(await facts(), ["Hurt or Hold", "Its bite works two ways.", LINE]);
    } finally {
        globalThis.fetch = realFetch;
        for (const [name, value] of [["SUPABASE_URL", url], ["SUPABASE_ANON_KEY", key]] as const) {
            if (value === undefined) delete process.env[name];
            else process.env[name] = value;
        }
    }
});

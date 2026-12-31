import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {test} from "node:test";
import {forgetNewLessonSlugs, fetchNewLessonSlugs} from "@/lib/animal-cases-server";
import {fallbackAskCompanionVoice} from "@/lib/ask-animaldex/companion";
import {askAnimalRecordJSON, askAnimalRecordLines, type AskSpeciesGrounding} from "@/lib/ask-animaldex/grounding";
import {PAGE_SUMMARY_LINES, lessonSlugOfPath, summarySuggestions} from "@/lib/ask-animaldex/lesson-page";
import {hasNewLesson, withNewLesson, type NewLesson} from "@/lib/ask-animaldex/old-lesson";
import {askSuggestions, emptyAskSubject, EMPTY_ASK_HINTS} from "@/lib/ask-animaldex/subject";

const three = ["Why the end seat?", "What does not fit?", "Who watches the middle?"];

test("a summary of the page shows its three suggestions, and no other reply does", () => {
    const reply = {status: "complete", followUpPrompts: three};
    assert.deepEqual(summarySuggestions(reply, "Summarise this page for me."), three);
    assert.deepEqual(summarySuggestions(reply, "Ringkas halaman ini untukku."), three);
    assert.equal(summarySuggestions(reply, "Who are you?"), null);
    assert.equal(summarySuggestions(reply, null), null);
    assert.equal(summarySuggestions({status: "streaming", followUpPrompts: three}, "Summarise this page for me."), null);
    assert.equal(summarySuggestions({status: "complete", followUpPrompts: []}, "Summarise this page for me."), null);
});

test("the animal's chat draws them under the reply", () => {
    const chat = readFileSync("src/components/ask-animaldex/ask-conversation.tsx", "utf8");
    assert.match(chat, /summarySuggestions\(message, askedBefore\(message\.id\)\)/);
    assert.match(chat, /data-testid="summary-suggestions"/);
});

const mallard = {
    slug: "mallard",
    name: "Mallard",
    scientificName: "Anas platyrhynchos",
    category: "Bird",
    summary: "A duck of ponds and rivers.",
    identification: [],
    habitat: null,
    nativeRange: null,
    diet: null,
    predators: null,
    sleepPattern: null,
    lifespan: null,
    reproduction: null,
    sexDifference: null,
    interestingFacts: [],
    behaviorTraits: [],
    spottingTips: [],
    power: {
        principleName: "Calm Flow", principleExpression: "Float on.", coreLesson: "Stay calm on top.", shortMotto: "Glide, then paddle.",
        corePattern: null, biologicalBasis: "Waterproof feathers.", applicationExample: null, behavioralEvidence: [], powerContinuum: null,
        embodimentPractices: [], reflectionQuestions: [], relatedPowers: []
    },
    systemDynamics: null,
    trials: [{frequency: "low", title: "Still Water", objective: "", instructions: "", animal_rule: "", mechanism_connection: ""}],
    qualities: ["Composure"],
    relatedSpecies: [],
    relatedLocations: []
} as AskSpeciesGrounding;

const lookout: NewLesson = {word: "Lookout", sentence: "Rest, but keep an eye on the open side.", motto: "Rest, but know which side is open."};
const pages = new Map([["mallard", lookout]]);
const OLD = ["Calm Flow", "Stay calm on top", "Glide, then paddle", "Float on", "Still Water", "Composure"];

test("on its animal page, on Talk and on its lesson page the model is told the new lesson and nothing of the old one", () => {
    for (const path of ["/animals/mallard", "/talk/mallard", "/animal-powers/mallard"]) {
        const given = withNewLesson(mallard, pages, lessonSlugOfPath(path), "mallard");
        const told = [askAnimalRecordJSON(given), ...askAnimalRecordLines(given), JSON.stringify(fallbackAskCompanionVoice({species: given}))].join("\n");
        for (const part of [lookout.word, lookout.sentence, lookout.motto!, "its lesson, from our own page"]) assert.ok(told.includes(part), `${path}: ${part}`);
        for (const old of OLD) assert.ok(!told.includes(old), `${path}: ${old}`);
        // The screen reads this: nothing under the name, no chip of it.
        assert.equal(given.power, null);
    }
});

test("an animal with a kept lesson, or no answer from the table, stays as it was", () => {
    assert.equal(withNewLesson(mallard, new Map([["gray-wolf", lookout]]), "mallard"), mallard);
    assert.equal(withNewLesson(mallard, new Map(), "mallard"), mallard);
    assert.match(askAnimalRecordJSON(mallard), /Calm Flow/);
});

test("every name of the animal counts, and an animal without a new lesson stays as it is", () => {
    const pages = new Set(["mallard", "domestic-cat"]);
    assert.equal(hasNewLesson(pages, "mallard"), true);
    assert.equal(hasNewLesson(pages, "cat"), true);
    assert.equal(hasNewLesson(pages, null, "gray-wolf"), false);
});

test("'Explain your lesson' is offered wherever it is asked: there is a lesson to tell", () => {
    const hints = {...EMPTY_ASK_HINTS, animalName: "Mallard", oldLessonHidden: true};
    for (const path of ["/animals/mallard", "/talk/mallard", "/animal-powers/mallard"]) {
        const offered = askSuggestions({...emptyAskSubject(path), scope: "species", slug: "mallard"}, hints).map((one) => one.prompt);
        assert.ok(offered.includes("Explain your lesson like I'm 5"), path);
    }
});

test("the suggestions under a summary read as buttons: short ones only, the recommended one first and highlighted", () => {
    const asked = "Summarise this page for me.";
    const long = "So is the end duck a hero guarding its friends?";
    assert.deepEqual(summarySuggestions({status: "complete", followUpPrompts: ["Why the end seat?", long, "What doesn't fit?"]}, asked), ["Why the end seat?", "What doesn't fit?"]);
    assert.deepEqual(summarySuggestions({status: "complete", followUpPrompts: [long, "How do you pick which eye stays open?"]}, asked), ["How do you pick which eye stays open?"]);
    assert.match(PAGE_SUMMARY_LINES.join(" "), /each 2 to 4 words and at most 24 characters/);
    const chat = readFileSync("src/components/ask-animaldex/ask-conversation.tsx", "utf8");
    assert.match(chat, /index === 0\s+\? "border-primary-400 bg-primary-400 text-canvas-950/);
});

test("the list of new lessons is asked once, and a table that does not answer changes nothing", async () => {
    const before = {fetch: globalThis.fetch, url: process.env.NEXT_PUBLIC_SUPABASE_URL, key: process.env.SUPABASE_SERVICE_ROLE_KEY};
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://stub.invalid";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "stub";
    const asked: string[] = [];
    try {
        globalThis.fetch = (async (input: unknown) => {
            asked.push(String(input));
            return new Response(JSON.stringify([{slug: "mallard", ...lookout}]));
        }) as typeof fetch;
        forgetNewLessonSlugs();
        assert.deepEqual([...await fetchNewLessonSlugs()], [["mallard", lookout]]);
        await fetchNewLessonSlugs();
        assert.equal(asked.length, 1);
        assert.match(decodeURIComponent(asked[0]), /select=slug,word,sentence,motto&.*status=eq\.published/);
        assert.match(decodeURIComponent(asked[0]), /sections->>lesson=eq\.new/);

        globalThis.fetch = (async () => new Response("no", {status: 500})) as typeof fetch;
        forgetNewLessonSlugs();
        assert.equal((await fetchNewLessonSlugs()).size, 0);
    } finally {
        globalThis.fetch = before.fetch;
        process.env.NEXT_PUBLIC_SUPABASE_URL = before.url;
        process.env.SUPABASE_SERVICE_ROLE_KEY = before.key;
        forgetNewLessonSlugs();
    }
});

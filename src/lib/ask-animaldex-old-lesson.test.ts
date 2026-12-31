import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {test} from "node:test";
import {forgetNewLessonSlugs, fetchNewLessonSlugs} from "@/lib/animal-cases-server";
import {fallbackAskCompanionVoice} from "@/lib/ask-animaldex/companion";
import {askAnimalRecordJSON, type AskSpeciesGrounding} from "@/lib/ask-animaldex/grounding";
import {summarySuggestions} from "@/lib/ask-animaldex/lesson-page";
import {hasNewLesson, withoutOldLesson} from "@/lib/ask-animaldex/old-lesson";
import {askSuggestions, emptyAskSubject, EMPTY_ASK_HINTS} from "@/lib/ask-animaldex/subject";

const three = ["Do you really sleep with one eye open?", "What does not fit?", "Who watches the middle?"];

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

test("an animal whose page has a new lesson tells the model nothing of the old one", () => {
    const hidden = withoutOldLesson(mallard);
    const told = JSON.stringify([askAnimalRecordJSON(hidden), fallbackAskCompanionVoice({species: hidden})]);
    for (const old of ["Calm Flow", "Stay calm on top", "Glide, then paddle", "Float on", "Still Water", "Composure"]) {
        assert.ok(!told.includes(old), old);
    }
    assert.match(askAnimalRecordJSON(mallard), /Calm Flow/);
});

test("every name of the animal counts, and an animal without a new lesson stays as it is", () => {
    const pages = new Set(["mallard", "domestic-cat"]);
    assert.equal(hasNewLesson(pages, "mallard"), true);
    assert.equal(hasNewLesson(pages, "cat"), true);
    assert.equal(hasNewLesson(pages, null, "gray-wolf"), false);
});

test("'Explain your lesson' stays only where the page tells a lesson", () => {
    const hints = {...EMPTY_ASK_HINTS, animalName: "Mallard", oldLessonHidden: true};
    const at = (path: string, told = hints) => askSuggestions({...emptyAskSubject(path), scope: "species", slug: "mallard"}, told).map((one) => one.prompt);
    assert.ok(at("/animal-powers/mallard").includes("Explain your lesson like I'm 5"));
    assert.ok(!at("/animals/mallard").includes("Explain your lesson like I'm 5"));
    assert.ok(at("/animals/mallard", {...hints, oldLessonHidden: false}).includes("Explain your lesson like I'm 5"));
});

test("the list of new lessons is asked once, and a table that does not answer changes nothing", async () => {
    const before = {fetch: globalThis.fetch, url: process.env.NEXT_PUBLIC_SUPABASE_URL, key: process.env.SUPABASE_SERVICE_ROLE_KEY};
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://stub.invalid";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "stub";
    const asked: string[] = [];
    try {
        globalThis.fetch = (async (input: unknown) => {
            asked.push(String(input));
            return new Response(JSON.stringify([{slug: "mallard"}]));
        }) as typeof fetch;
        forgetNewLessonSlugs();
        assert.deepEqual([...await fetchNewLessonSlugs()], ["mallard"]);
        await fetchNewLessonSlugs();
        assert.equal(asked.length, 1);
        assert.match(decodeURIComponent(asked[0]), /status=eq\.published/);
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

import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {parseChatMind, parsePersonStyle} from "@/lib/ask-animaldex/chat-mind";
import {buildAskMemoryDeltaPrompts, EXCLUDED_MEMORY_FACT, parseAskMemoryDelta} from "@/lib/ask-animaldex/companion";
import {mentionsPrivateNote, PRIVATE_NOTES_RULE} from "@/lib/ask-animaldex/private-matters";

// Made-up messages. The apps' own test of the same rules: `_shared/animal-memory-private.test.ts`.
const PRIVATE = ["My girlfriend left and I can't sleep", "I was diagnosed with asthma", "We're behind on the rent", "I'm trying to quit smoking", "I'm pregnant!"];
const noted = (fact: string) => ({
    add: [{fact, kind: "context"}, {fact: "Feels it most in the evening", kind: "context"}],
    update: [{id: "a", fact}],
    retire: ["b"],
    journey: `Has practised with the Owl since then: ${fact}`,
    follow_up: {topic: "How the evening went", revisit_after_days: 3}
});

test("a message about love life, health or money leaves nothing behind, named or not", () => {
    for (const said of PRIVATE) {
        const delta = parseAskMemoryDelta(noted(said), new Set(["a", "b"]), {said});
        assert.deepEqual([delta.add, delta.update, delta.journey, delta.follow_up], [[], [], null, null], said);
        assert.deepEqual(delta.retire, ["b"], "forgetting still works");
        assert.deepEqual(parsePersonStyle({lean: "feelings", topics: ["evenings"], open_problem: "sleeping badly"}, {excluded: EXCLUDED_MEMORY_FACT, said}), {lean: "feelings", topics: [], open_problem: "", problem_resolved: false});
    }
});

test("a private fact is dropped when the message did not name it; everyday ones stay", () => {
    const facts = ["Going through a breakup", "Wants to lose weight", "Has debts", "Works with a business partner", "Runs a small bakery", "Loves hiking with two dogs"];
    assert.deepEqual(parseAskMemoryDelta({add: facts.map((fact) => ({fact}))}, new Set(), {said: "yes, still the same"}).add.map((item) => item.fact), facts.slice(3));
    const everyday = parseAskMemoryDelta(noted("Runs a small bakery"), new Set(["a", "b"]), {said: "I run a small bakery"});
    assert.deepEqual([everyday.add.length, everyday.update.length, everyday.journey !== null, everyday.follow_up !== null], [2, 1, true, true]);
});

test("the model that keeps notes has the rule, and does not hear the animal's own private sentences", () => {
    const {system, user} = buildAskMemoryDeltaPrompts({existing: [], animalName: "Owl", userMessage: "yes", answer: "A breakup is heavy. Fly at dusk.", existingJourney: null, allowFollowUp: false, teen: false});
    assert.ok(system.includes(PRIVATE_NOTES_RULE));
    assert.ok(user.includes("Fly at dusk.") && !user.includes("breakup"));
});

test("what was kept before is read by no animal and told to no visitor", () => {
    assert.equal(parseChatMind({profile: {leans: {}, topics: ["dating", "drawing"], open_problem: "in debt", turns: 4}})?.profile?.openProblem, null);
    assert.deepEqual(parseChatMind({profile: {leans: {}, topics: ["dating", "drawing"], turns: 4}})?.profile?.topics, ["drawing"]);
    const memory = readFileSync("src/lib/ask-animaldex/memory.ts", "utf8");
    assert.ok(memory.includes("filter((fact) => !mentionsPrivateNote(fact.fact))"));
    assert.equal(memory.split("said: params.userMessage").length, 3);
    const records = readFileSync("src/lib/ask-animaldex/chat-records-server.ts", "utf8");
    assert.equal(records.split("mentionsPrivateNote(").length, 4);
    assert.ok(mentionsPrivateNote("My partner and I") && !mentionsPrivateNote("My training partner and I"));
});

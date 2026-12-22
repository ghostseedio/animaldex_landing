import assert from "node:assert/strict";
import test from "node:test";

// CALL-QUALITY, web port (web-match, 2026-12-19; the apps' commit 714c95ba1, owner 2026-12-19, the Manta Ray headache
// call): a call's answer is sized to the need with the lesson's five spoken parts, health is sized to what it is, the
// lesson comes in when it fits, and the Warmup is offered right after the lesson (by voice on a call). The web's own
// prompt (`prompt.ts`) and call line (`call-speech.ts`) are held to the apps' words, line by line, through the parity
// fixture (`__fixtures__/your-step-server-prompts.json`, patched from that commit).
import fixture from "./ask-animaldex/__fixtures__/your-step-server-prompts.json";
import {
    ANIMAL_CALL_WARMUP_RULES,
    ANIMAL_KNOWLEDGE_RULES,
    ANIMAL_STANCE_RULES,
    buildAskStreamingSystemBlocks,
    CALL_SPOKEN_RULES
} from "@/lib/ask-animaldex/prompt";
import {CALL_REPLY_LINE} from "@/lib/ask-animaldex/call-speech";
import {companionWarmup} from "@/lib/ask-animaldex/companion-focus";

const arrays = fixture.arrays as unknown as Record<string, string[]>;

function sameLines(web: readonly string[], server: readonly string[], what: string) {
    for (let index = 0; index < Math.max(web.length, server.length); index += 1) {
        assert.equal(web[index], server[index], `${what}, line ${index + 1}`);
    }
}

const CALL = {scope: "species" as const, mode: "auto" as const, animalName: "Manta Ray", supportedVisuals: [], call: true as const, stories: true};

test("the call's words are the apps': spoken rules, the Warmup on a call, the stance and the health rule", () => {
    sameLines(CALL_SPOKEN_RULES, arrays.CALL_SPOKEN_RULES, "CALL_SPOKEN_RULES");
    sameLines(ANIMAL_CALL_WARMUP_RULES, arrays.ANIMAL_CALL_WARMUP_RULES, "ANIMAL_CALL_WARMUP_RULES");
    sameLines(ANIMAL_STANCE_RULES, arrays.ANIMAL_STANCE_RULES, "ANIMAL_STANCE_RULES");
    sameLines(ANIMAL_KNOWLEDGE_RULES, arrays.ANIMAL_KNOWLEDGE_RULES, "ANIMAL_KNOWLEDGE_RULES");
});

test("a call sizes its answer to the need: a problem gets the five spoken parts from the lesson", () => {
    const [shared, animal] = buildAskStreamingSystemBlocks(CALL);
    for (const line of CALL_SPOKEN_RULES) assert.equal(animal.includes(line), true, line);
    assert.equal(animal.includes("How much you say follows what they need, not how few words they used"), true);
    assert.equal(animal.includes("the five parts of"), true);
    assert.equal(animal.includes("Never cut advice down to a warning"), true);
    assert.equal(shared.includes("1. Show you get it"), true);
    // The turn's own line says the same, and the old cap is gone from both.
    assert.match(CALL_REPLY_LINE, /Size it to what they need, not to how short their words were/);
    assert.match(CALL_REPLY_LINE, /full five-part answer from your lesson/);
    assert.equal(CALL_REPLY_LINE.includes("no bigger than what they said"), false);
    assert.equal(animal.includes("no bigger than what they said"), false);
});

test("health is sized: everyday trouble gets the lesson and plain care, emergencies only for danger signs", () => {
    const [shared] = buildAskStreamingSystemBlocks(CALL);
    assert.equal(shared.includes("Health: size it to what it is"), true);
    assert.equal(shared.includes("Never tell them to call emergency services or go to hospital for everyday trouble,"), true);
    assert.equal(shared.includes("the worst ever and sudden"), true);
    assert.equal(shared.includes("never list danger signs they did not describe"), true);
    // Money and the law still go to a person who knows.
    assert.equal(shared.includes("When it touches money or the law"), true);
    assert.equal(shared.includes("When it touches their health, their safety, money or the law"), false);
    // No pity or comfort filler as the first part.
    assert.equal(shared.includes("No pity or comfort"), true);
});

test("the lesson comes in when it fits, not in every reply", () => {
    const [shared] = buildAskStreamingSystemBlocks({scope: "species", mode: "auto", animalName: "Manta Ray", supportedVisuals: []});
    assert.equal(shared.includes("Your lesson comes in when it fits, not in every reply."), true);
    assert.equal(shared.includes("with no lesson squeezed in"), true);
});

test("a call may offer the Warmup in words after explaining its lesson; a yes sends the unspoken training card", () => {
    for (const callDebates of [false, true]) {
        const [, animal] = buildAskStreamingSystemBlocks({...CALL, callDebates});
        for (const line of ANIMAL_CALL_WARMUP_RULES) assert.equal(animal.includes(line), true, `${callDebates}: ${line}`);
        assert.equal(animal.includes("offer no Warmup"), false);
        assert.equal(animal.includes("send no cards but the Warmup's"), true);
    }
    // Offers turned off: no Warmup on the call either.
    const [, quiet] = buildAskStreamingSystemBlocks({...CALL, suggestSteps: false});
    assert.equal(quiet.includes("Your Warmup on a call"), false);
    assert.equal(ANIMAL_CALL_WARMUP_RULES.join("\n").includes('"kind":"training"'), true);
    // A chat (not a call) carries no spoken rules.
    const [, chat] = buildAskStreamingSystemBlocks({scope: "species", mode: "auto", animalName: "Manta Ray", supportedVisuals: []});
    assert.equal(chat.includes("Spoken — this is a live voice call"), false);
});

test("the Warmup is offered any day, once a conversation, while it is not passed", () => {
    const progress = {warmup: {available: true, passed: false}};
    assert.equal(companionWarmup({ownerProgress: progress, daysTalked: 9, offeredInConversation: false}).may_offer, true);
    assert.equal(companionWarmup({ownerProgress: {warmup: {available: false, passed: false}}, daysTalked: 0, offeredInConversation: false}).may_offer, false);
    assert.equal(companionWarmup({ownerProgress: progress, daysTalked: 0, offeredInConversation: true}).may_offer, false);
});

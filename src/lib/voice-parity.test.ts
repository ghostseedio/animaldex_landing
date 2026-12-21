import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import test from "node:test";
import {buildAskStreamingSystemBlocks} from "@/lib/ask-animaldex/prompt";
import {askTurnVisuals, VOICE_CARDS_VISUAL} from "@/lib/ask-animaldex/rich";
import {matchSpokenChoice, voiceCardsOn, voiceWarmupTurn, type VoiceQuiz} from "@/lib/ask-animaldex/voice-parity";
import {decodeVoiceWarmup, voiceWarmup} from "@/lib/ask-animaldex/voice-warmup";

/** VOICE-PARITY: the call runs the loop, takes the Warmup by voice and gets the Ark's cards, as the apps (AnimalDex 2136e4a93). */

const QUIZ: VoiceQuiz = {
    total: 2,
    questions: [
        {index: 0, prompt: "Why does a pack agree on roles before the chase?", choices: ["To save energy mid-run", "To look bigger"]},
        {index: 1, prompt: "Who decides mid-run?", choices: ["The leader", "Nobody: it is settled before"]}
    ]
};

test("the port is the apps' module, word for word but the environment read", () => {
    const web = readFileSync(path.join(process.cwd(), "src/lib/ask-animaldex/voice-parity.ts"), "utf8");
    assert.ok(web.includes("process.env[name]"));
    assert.ok(!web.includes("Deno"));
    assert.equal(voiceCardsOn(["voice_cards"], () => undefined), true);
    assert.equal(voiceCardsOn(["voice_cards"], () => "off"), false);
    assert.equal(matchSpokenChoice("the second one", QUIZ.questions[0].choices), 1);
});

test("a call says voice_cards and ark_card only where the owner's chat draws them; a typed turn never says voice_cards", () => {
    const call = askTurnVisuals({ownerVisuals: ["step", "card"], richColumns: null, call: true, arkCard: true, voiceCards: true}).supported_visuals ?? [];
    assert.ok(call.includes(VOICE_CARDS_VISUAL));
    assert.ok(call.includes("ark_card"));
    const plainCall = askTurnVisuals({ownerVisuals: ["step", "card"], richColumns: null, call: true, arkCard: true}).supported_visuals ?? [];
    assert.ok(!plainCall.includes(VOICE_CARDS_VISUAL));
    assert.ok(!plainCall.includes("ark_card"));
    const typed = askTurnVisuals({ownerVisuals: ["step", "card"], richColumns: null, arkCard: true, voiceCards: true}).supported_visuals ?? [];
    assert.ok(!typed.includes(VOICE_CARDS_VISUAL));
});

test("the call's prompt runs the loop by voice when it draws cards", () => {
    const base = {scope: "species" as const, mode: "auto" as const, animalName: "Manta Ray", supportedVisuals: [], call: true as const, stories: true};
    const looped = buildAskStreamingSystemBlocks({...base, companionLoop: {offersSteps: true}}).join("\n");
    assert.ok(looped.includes("TRIAL:"));
    assert.ok(looped.includes("warmup_first_question"));
    assert.ok(looped.includes("never read a card out"));
    const plain = buildAskStreamingSystemBlocks(base).join("\n");
    assert.ok(!plain.includes("warmup_first_question"));
});

test("the Warmup by voice: the server's turn, and the page's session that carries the answers back", async () => {
    const step = await voiceWarmupTurn(QUIZ, {answers: [], picked: null}, "number one", {ask: async () => null, submit: async () => null});
    assert.equal(step.done?.state, "asking");
    const decoded = decodeVoiceWarmup(JSON.parse(JSON.stringify(step.done)));
    assert.equal(decoded?.state, "asking");
    voiceWarmup.apply(decoded);
    assert.deepEqual(voiceWarmup.requestField(false), {});
    voiceWarmup.pick(1);
    assert.deepEqual(voiceWarmup.requestField(true), {warmup_voice: {answers: [0], picked: 1}});
    assert.deepEqual(voiceWarmup.requestField(true), {warmup_voice: {answers: [0]}});
    voiceWarmup.apply(decodeVoiceWarmup({state: "stopped"}));
    assert.deepEqual(voiceWarmup.requestField(true), {});
    voiceWarmup.end();
    assert.equal(decodeVoiceWarmup({state: "asking", index: 0, total: 1}), null);
    assert.equal(decodeVoiceWarmup({state: "done", total: 2, passed: true, correct: [true, true], reward_xp: 5})?.state, "done");
});

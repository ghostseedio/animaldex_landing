import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import en from "@/data/locales/en.json";
import id from "@/data/locales/id.json";
import {
    ARK_DIALOGUE_WORD_KEYS,
    arkDialogueArtSlug,
    arkDialogueAskable,
    arkDialoguePair,
    arkDialoguePlayable,
    arkDialoguePrice,
    arkDialogueRefusal,
    arkDialogueWords,
    decodeArkDialogue,
    decodeArkDialogueList,
    decodeArkDialogueQuote,
    decodeArkDialogueUnlock
} from "@/lib/ark-dialogue";

const line = (n: number, speaker: "a" | "b", audio = true) => ({
    n,
    speaker,
    species: speaker === "a" ? "Red Fox" : "European Hedgehog",
    text: `Line ${n}.`,
    ...(audio ? {audio_url: `https://cdn.test/${n}.mp3`, ms: 1200, provider: "elevenlabs", words: [{text: "Line", start: 0, end: 0.4}]} : {})
});

const manifest = (state: string, audio = true) => ({
    id: "55555555-5555-4555-8555-555555555555",
    voice_state: state,
    gap_ms: 250,
    lesson: "Stay round.",
    seed_kind: "escaped",
    speakers: [{speaker: "a", species: "Red Fox"}, {speaker: "b", species: "European Hedgehog"}],
    lines: [line(2, "b", audio), line(1, "a", audio)]
});

test("a manifest is read in order, with its words and audio", () => {
    const read = decodeArkDialogue(manifest("voiced"))!;
    assert.deepEqual(read.lines.map((one) => [one.n, one.speaker, one.audioUrl]), [[1, "a", "https://cdn.test/1.mp3"], [2, "b", "https://cdn.test/2.mp3"]]);
    assert.equal(read.lines[0].words.length, 1);
    assert.equal(read.overheard, false);
    assert.ok(arkDialoguePlayable(read) && !arkDialogueAskable(read));
    assert.equal(decodeArkDialogue(null), null);
    assert.equal(decodeArkDialogue({id: "x", lines: []}), null);
});

test("what may be asked for, and what only reads", () => {
    for (const state of ["scripted", "voice_failed"]) assert.ok(arkDialogueAskable(decodeArkDialogue(manifest(state, false))!), state);
    for (const state of ["text_only", "voicing"]) {
        const read = decodeArkDialogue(manifest(state, false))!;
        assert.ok(!arkDialogueAskable(read) && !arkDialoguePlayable(read), state);
    }
    // Voiced with a clip missing is not played; an insecure address is no clip.
    assert.ok(!arkDialoguePlayable(decodeArkDialogue(manifest("voiced", false))!));
    const plain = manifest("voiced");
    plain.lines[0] = {...plain.lines[0], audio_url: "http://cdn.test/2.mp3"};
    assert.ok(!arkDialoguePlayable(decodeArkDialogue(plain)!));
});

test("the backup voice is marked", () => {
    const backup = manifest("voiced");
    backup.lines[0] = {...backup.lines[0], provider: "google_tts", words: []};
    assert.deepEqual(decodeArkDialogue(backup)!.lines.map((one) => one.backupVoice), [false, true]);
});

test("the list, the price and the answer to an unlock", () => {
    const list = decodeArkDialogueList({dialogues: [{id: "1", voice_state: "scripted", speakers: ["Red Fox", "Red Fox"], first_line: "Hi.", seed_kind: "overheard"}, {id: "2"}]});
    assert.equal(list.length, 1);
    assert.equal(list[0].overheard, true);
    const words = arkDialogueWords(en.arkDialogue, en.arkDialogue);
    assert.equal(arkDialoguePair(list[0].speakers, words), "Red Fox × 2");
    assert.equal(arkDialoguePair(["Red Fox", "Otter"], words), "Red Fox and Otter");
    assert.equal(arkDialoguePrice(decodeArkDialogueQuote({available: true, credits: 1, free_unlock: true}), words), "free today");
    assert.equal(arkDialoguePrice(decodeArkDialogueQuote({available: true, credits: 1, free_unlock: false}), words), "1 Credit");
    assert.equal(arkDialoguePrice(decodeArkDialogueQuote({available: true, credits: 2}), words), "2 Credits");
    assert.equal(decodeArkDialogueQuote({available: false}).available, false);
    assert.equal(decodeArkDialogueQuote(null).available, false);
    assert.deepEqual(decodeArkDialogueUnlock({ok: false, reason: "insufficient_credits", voice_state: "scripted"}), {ok: false, reason: "insufficient_credits", voiceState: "scripted"});
    assert.equal(arkDialogueRefusal("insufficient_credits", words), words.short);
    assert.equal(arkDialogueRefusal("anything_else", words), words.failed);
});

test("art by the species' name", () => {
    assert.equal(arkDialogueArtSlug("Grévy's Zebra"), "grevys-zebra");
    assert.equal(arkDialogueArtSlug("Red-breasted Nuthatch"), "red-breasted-nuthatch");
});

test("every word is written in English and Indonesian, and says Lesson, never Power", () => {
    for (const [name, block] of [["en", en.arkDialogue], ["id", id.arkDialogue]] as const) {
        const read = arkDialogueWords(block, null);
        for (const key of ARK_DIALOGUE_WORD_KEYS) assert.ok(read[key], `${name}.${key}`);
        assert.ok(!/\bpowers?\b/i.test(JSON.stringify(block)), name);
    }
});

test("the card's slot keeps the strip out of the Ark page, and the words about animals stay off /ark", () => {
    const slot = fs.readFileSync("src/components/ark/ark-overheard-slot.tsx", "utf8");
    assert.ok(slot.includes('lazy(() => import("@/components/ark/ark-overheard"))'));
    assert.ok(!/^import .*ark-overheard"/m.test(slot));
});

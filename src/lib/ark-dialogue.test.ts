import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import en from "@/data/locales/en.json";
import id from "@/data/locales/id.json";
import {
    ARK_DIALOGUE_WORD_KEYS,
    arkDialogueArtSlug,
    arkDialogueAskable,
    arkDialogueHeading,
    arkDialogueNames,
    arkDialoguePair,
    arkDialoguePlayable,
    arkDialoguePrice,
    arkDialogueRefusal,
    arkDialogueSpeakerNames,
    arkDialogueTitle,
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

test("each speaker's animal on the Ark, where the server names it", () => {
    const named = manifest("voiced");
    named.speakers = [{speaker: "a", species: "Red Fox", animal_id: "fox-1"}, {speaker: "b", species: "European Hedgehog"}] as typeof named.speakers;
    assert.deepEqual(decodeArkDialogue(named)!.speakers.map((one) => one.animalId), ["fox-1", null]);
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

// Two Great Egrets are never one egret talking to itself (migration 20270257100000's fields).
const egretWords = arkDialogueWords(en.arkDialogue, en.arkDialogue);
const who = (fields: Partial<{mine: boolean; owned: boolean; nickname: string; owner_name: string}>) => ({owned: true, mine: false, ...fields});
const egrets = (a: object, b: object) => ({
    id: "66666666-6666-4666-8666-666666666666",
    voice_state: "text_only",
    speakers: [{speaker: "a", species: "Great Egret", ...a}, {speaker: "b", species: "Great Egret", ...b}],
    lines: [
        {n: 1, speaker: "a", species: "Great Egret", text: "Six days now.", ...a},
        {n: 2, speaker: "b", species: "Great Egret", text: "Then say so plainly.", ...b}
    ]
});

test("the reader's own animal and another person's are named apart, in a heading and on the lines", () => {
    const read = decodeArkDialogue(egrets(who({owner_name: "Sam"}), who({mine: true})))!;
    assert.equal(arkDialogueHeading(read, egretWords), "Sam’s Great Egret and Your Great Egret");
    assert.deepEqual(arkDialogueSpeakerNames(read, egretWords), {a: "Great Egret · Sam", b: "Your Great Egret"});
    assert.equal(read.lines[1].who.mine, true);
    assert.equal(read.lines[0].who.ownerName, "Sam");
});

test("the title puts the reader's own animal first and names a stranger's by its owner only where the server sent the name", () => {
    const list = decodeArkDialogueList({dialogues: [{
        id: "1", speakers: ["Great Egret", "Great Egret"], first_line: "Hi.",
        speaker_info: [{mine: true, owned: true}, {mine: false, owned: true, owner_name: "Sam"}]
    }, {
        id: "2", speakers: ["Great Egret", "Great Egret"], first_line: "Hi.",
        speaker_info: [{mine: false, owned: true}, {mine: false, owned: false}]
    }]});
    assert.equal(arkDialogueTitle(list[0], egretWords), "Your Great Egret and Sam’s Great Egret");
    assert.equal(arkDialogueTitle(list[1], egretWords), "Another Great Egret and a wild Great Egret");
    // A private card or an owner under 13 arrives with no name: "another", never a username.
    assert.ok(!/sam/i.test(arkDialogueTitle(list[1], egretWords)));
});

test("an older server that says nothing keeps the species names", () => {
    const list = decodeArkDialogueList({dialogues: [{id: "1", speakers: ["Red Fox", "Red Fox"], first_line: "Hi."}]});
    assert.equal(arkDialogueTitle(list[0], egretWords), "Red Fox × 2");
    const read = decodeArkDialogue({...manifest("text_only", false)})!;
    assert.deepEqual(arkDialogueSpeakerNames(read, egretWords), {a: "Red Fox", b: "European Hedgehog"});
});

test("two of one kind that would read alike are told apart", () => {
    const names = (a: object, b: object) => arkDialogueNames([{species: "Great Egret", who: a as never}, {species: "Great Egret", who: b as never}], egretWords);
    const mk = (fields: Partial<{mine: boolean | null; owned: boolean | null; nickname: string | null; ownerName: string | null}>) => ({mine: false, owned: true, nickname: null, ownerName: null, ...fields});
    assert.deepEqual(names(mk({owned: false}), mk({owned: false})), ["A wild Great Egret", "Another wild Great Egret"]);
    assert.deepEqual(names(mk({}), mk({})), ["Great Egret", "Another Great Egret"]);
    assert.deepEqual(names(mk({mine: true}), mk({mine: true})), ["Your Great Egret", "Your other Great Egret"]);
    assert.deepEqual(names(mk({mine: true, nickname: "Luna"}), mk({ownerName: "Sam"})), ["Luna", "Great Egret · Sam"]);
    const same = names(mk({ownerName: "Sam"}), mk({ownerName: "Sam"}));
    assert.notEqual(same[0].toLowerCase(), same[1].toLowerCase());
});

test("every language names the six kinds of speaker with the same placeholders as English", () => {
    const keys = ["yours", "yoursOther", "another", "wild", "anotherWild"] as const;
    for (const file of fs.readdirSync("src/data/locales/ark").filter((name) => name.endsWith(".json"))) {
        const block = JSON.parse(fs.readFileSync(`src/data/locales/ark/${file}`, "utf8")).arkDialogue;
        for (const key of keys) assert.equal(block[key].split("{kind}").length, 2, `${file} ${key}`);
        assert.ok(block.possessive.includes("{owner}") && block.possessive.includes("{kind}"), `${file} possessive`);
    }
    for (const block of [en.arkDialogue, id.arkDialogue]) assert.ok(block.possessive.includes("{owner}") && block.possessive.includes("{kind}"));
});

import assert from "node:assert/strict";
import test from "node:test";
import {
    addMentionIdea, decodeMentionSuggestions, mentionFallbackHints, mentionInText, mentionOutbox, mentionToken, mentionTokenWithSuffix,
    mentionWire, mentionsToSend, reconcileMentions, type ArkMention
} from "@/lib/ark-mention";

// @mention orders (web twin of iOS ArkMention.swift): the token, the text rules, the wire shape, the outbox and the server's read.

const ID = "0B6C3F1E-2D4A-4E7B-9A1C-5D6E7F8A9B0C";
const mention = (token: string, captureId = ID): ArkMention => ({token, captureId, arkAnimalId: null, speciesProfileId: null, owner: "other"});

test("the token: the name in CamelCase, a nickname then The then the kind, letters and digits only, forty at most", () => {
    assert.equal(mentionToken(null, "American Badger"), "@AmericanBadger");
    assert.equal(mentionToken("Luna", "Gray Wolf"), "@LunaTheGrayWolf");
    assert.equal(mentionToken("Gray Wolf", "gray wolf"), "@GrayWolf", "a nickname that is the kind is not said twice");
    assert.equal(mentionToken("King's", "Lion"), "@KingsTheLion", "apostrophes join");
    assert.equal(mentionToken("", "!!!"), "@Animal", "a name with nothing in it");
    assert.equal(mentionToken(null, "Zo\u00eb the fox"), "@Zo\u00ebTheFox");
    assert.ok(Array.from(mentionToken(null, "a".repeat(80))).length <= 41);
    assert.equal(mentionTokenWithSuffix("@Duck", ID), "@Duck_0b6c");
});

test("a token is a whole word: @Duck is not in @Ducky or mail@Duck", () => {
    assert.equal(mentionInText("@Duck", "make friends with @Duck"), true);
    assert.equal(mentionInText("@Duck", "@Duck, hello"), true);
    assert.equal(mentionInText("@Duck", "make friends with @Ducky"), false);
    assert.equal(mentionInText("@Duck", "mail@Duck"), false);
});

test("a message sends the mentions whose token is still in the words, one per card", () => {
    const a = mention("@Duck");
    const b = mention("@Fox", "11111111-1111-4111-8111-111111111111");
    assert.deepEqual(mentionsToSend([a, b], "chase @Duck").map((m) => m.token), ["@Duck"]);
    assert.deepEqual(mentionsToSend([a, a], "@Duck @Duck").length, 1);
    assert.deepEqual(mentionsToSend([a], "no token here"), []);
});

test("editing: typing inside a token drops it; deleting into it takes the rest of it, and a space, with it", () => {
    const duck = mention("@Duck");
    assert.deepEqual(reconcileMentions("@Duck ", "@Duck x", [duck]).mentions.length, 1, "words after it keep it");
    const typed = reconcileMentions("hi @Duck", "hi @Dxuck", [duck]);
    assert.equal(typed.mentions.length, 0);
    assert.equal(typed.text, "hi @Dxuck", "the words stay as they are");
    const deleted = reconcileMentions("@Duck ", "@Duc ", [duck]);
    assert.equal(deleted.mentions.length, 0);
    assert.equal(deleted.text, "", "one delete takes the whole token and its space");
    assert.deepEqual(reconcileMentions("a", "ab", []), {text: "ab", mentions: []});
});

test("an idea replaces a message that is only the token, else follows what is there", () => {
    const duck = mention("@Duck");
    assert.equal(addMentionIdea("make friends with @Duck", "@Duck ", [duck]), "make friends with @Duck ");
    assert.equal(addMentionIdea("follow @Duck", "please", [duck]), "please follow @Duck ");
    assert.equal(addMentionIdea("  ", "x", [duck]), "x");
});

test("the wire shape: lower-case ids, an explicit null where the contract says or null", () => {
    assert.deepEqual(mentionWire({token: "@Duck", captureId: ID, arkAnimalId: null, speciesProfileId: null, owner: "own"}), {
        token: "@Duck", capture_id: ID.toLowerCase(), ark_animal_id: null, species_profile_id: null, owner: "own"
    });
});

test("a retry sends the mentions its request went with", () => {
    mentionOutbox.remember("r1", [mention("@Duck")]);
    assert.equal(mentionOutbox.mentions("r1").length, 1);
    mentionOutbox.remember("r1", []);
    assert.deepEqual(mentionOutbox.mentions("r1"), []);
    for (let at = 0; at < 60; at += 1) mentionOutbox.remember(`x${at}`, [mention("@Duck")]);
    assert.deepEqual(mentionOutbox.mentions("x0"), [], "the oldest are let go");
    assert.equal(mentionOutbox.mentions("x59").length, 1);
});

test("the fallback chips are three plain orders; the server's read gives chips or a reason, and anything else is nothing", () => {
    const hints = mentionFallbackHints("@Duck", {friends: "make friends with {token}", follow: "follow {token}", flee: "run away from {token}"});
    assert.deepEqual(hints.map((hint) => hint.words), ["make friends with @Duck", "follow @Duck", "run away from @Duck"]);
    const ok = decodeMentionSuggestions({ok: true, suggestions: [{act: "chase", text: "chase @Duck"}, {act: "hunt", text: "hunt @Duck"}, {act: "x", text: "chase @Duck"}], reason: null});
    assert.deepEqual(ok?.hints.map((hint) => hint.words), ["chase @Duck", "hunt @Duck"], "duplicates once");
    assert.deepEqual(decodeMentionSuggestions({ok: true, suggestions: [], reason: {code: "far", text: "King the Lion lives on the other island."}}), {hints: [], note: "King the Lion lives on the other island."});
    assert.equal(decodeMentionSuggestions({ok: false, reason: "off"}), null);
    assert.equal(decodeMentionSuggestions(null), null);
    assert.equal(decodeMentionSuggestions({ok: true, suggestions: [], reason: null}), null);
});

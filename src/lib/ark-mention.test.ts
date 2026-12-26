import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {
    addMentionIdea, attackOnly, attackReachLine, attackRosterWire, battleLead, decodeAttackRoster, mentionOpeningText, decodeMentionSuggestions, mentionFallbackHints, mentionInText, mentionOutbox, mentionToken, mentionTokenWithSuffix,
    mentionWire, mentionsToSend, reconcileMentions, type ArkMention, type AttackRoster
} from "@/lib/ark-mention";
import {MENTION_HANDOFF_MS, clearPendingMention, exactCardChatPath, setPendingMention, takePendingMention} from "@/lib/ark-mention-handoff";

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

// "Battle" in Discover: the server's list, how far each one is, the exact card's chat and the order it opens with.

const FOX = "0b6c3f1e-2d4a-4e7b-9a1c-5d6e7f8a9b0d";
const WOLF = "0b6c3f1e-2d4a-4e7b-9a1c-5d6e7f8a9b0e";
const OWL = "0b6c3f1e-2d4a-4e7b-9a1c-5d6e7f8a9b0f";
const attacker = (capture_id: string, over: Record<string, unknown> = {}) => ({capture_id, name: "Luna", kind_name: "Gray Wolf", species_profile_id: "sp-1", distance_m: 131, reach: true, ...over});

test("the battle list: the server's rows in the server's order, a broken row left out and not the whole answer", () => {
    const read = decodeAttackRoster({ok: true, state: "here", note: null, animals: [
        attacker(WOLF, {distance_m: 900, reach: false}), {name: "No card"}, null, attacker(FOX, {name: "Rusty", kind_name: "Red Fox"}), attacker(WOLF), attacker(OWL, {name: "", distance_m: null, reach: null})
    ]});
    assert.deepEqual(read?.animals.map((row) => [row.captureId, row.name, row.distanceM, row.reach]), [[WOLF, "Luna", 900, false], [FOX, "Rusty", 131, true], [OWL, "Gray Wolf", null, null]]);
    assert.equal(read?.state, "here");
    assert.deepEqual(decodeAttackRoster(attackRosterWire(read as AttackRoster)), read, "the page's own route passes the same list on");
});

test("the battle list: no answer that can be used, and an empty one with its note", () => {
    for (const raw of [{ok: false}, null, "no", [], {ok: true}, {ok: true, hints: []}]) assert.equal(decodeAttackRoster(raw), null);
    assert.deepEqual(decodeAttackRoster({ok: true, state: "resting", note: " Asleep until noon. ", animals: []}), {state: "resting", note: "Asleep until noon.", animals: []});
    assert.deepEqual(decodeAttackRoster({ok: true, state: "somewhere", note: null, animals: []}), {state: "unknown", note: null, animals: []});
});

test("how far: metres where it can go, too far where it cannot, nothing where either is not known", () => {
    const words = {near: "≈{m} m", tooFar: "≈{m} m · too far to reach now"};
    assert.deepEqual(attackReachLine({distanceM: 131, reach: true}, words), {text: "≈131 m", tooFar: false});
    assert.deepEqual(attackReachLine({distanceM: 2400, reach: false}, words), {text: "≈2400 m · too far to reach now", tooFar: true});
    for (const row of [{distanceM: null, reach: false}, {distanceM: 131, reach: null}, {distanceM: null, reach: null}]) assert.equal(attackReachLine(row, words), null);
});

test("the only animal goes at once unless it is too far; two are asked about", () => {
    const rows = (...raw: unknown[]) => decodeAttackRoster({ok: true, state: "here", note: null, animals: raw})?.animals ?? [];
    assert.equal(attackOnly(rows(attacker(FOX)))?.captureId, FOX);
    assert.equal(attackOnly(rows(attacker(FOX, {reach: null})))?.captureId, FOX);
    assert.equal(attackOnly(rows(attacker(FOX, {reach: false}))), null);
    assert.equal(attackOnly(rows(attacker(FOX), attacker(WOLF))), null);
    assert.equal(attackOnly([]), null);
});

test("the exact card's chat: its Talk page, or the card with the chat where it has no page", () => {
    assert.equal(exactCardChatPath(FOX, "red-fox"), `/talk/red-fox?card=${FOX}`);
    assert.equal(exactCardChatPath(FOX, null), `/app/capture/${FOX}?talk=1`);
});

test("the written order: the website's own sentence, with its act; without one the token stands alone", () => {
    const lead = battleLead("@Duck", "hunt {token}");
    assert.deepEqual(lead, {words: "hunt @Duck", orderAct: "fight"});
    assert.equal(mentionOpeningText({mention: mention("@Duck"), hints: [], lead}), "hunt @Duck ");
    assert.equal(mentionOpeningText({mention: mention("@Duck"), hints: []}), "@Duck ");
    assert.equal(mentionsToSend([mention("@Duck")], lead.words).length, 1, "the animal of the post goes with the words");
    const chat = readFileSync("src/components/ask-animaldex/ask-conversation.tsx", "utf8");
    assert.match(chat, /aroundOrderRef\.current = lead \? \{words: lead\.words, act: lead\.orderAct\} : null;/);
    assert.match(chat, /setComposer\(mentionOpeningText\(taken\.opening\)\);/);
});

test("the hand-off: one for an exact card only to that card's chat, wherever it is; any other only in the Talk tab, by its kind", () => {
    const opening = {mention: mention("@Duck"), hints: []};
    const now = 1_000_000;
    setPendingMention({speciesProfileId: "SP-1", captureId: FOX, exactCard: true, opening}, now);
    assert.equal(takePendingMention({speciesProfileId: "sp-1", captureId: WOLF, inTab: true}, now), null, "another card of the same kind");
    assert.equal(takePendingMention({speciesProfileId: "sp-1", captureId: null, inTab: false}, now), null);
    assert.equal(takePendingMention({speciesProfileId: "sp-1", captureId: FOX.toUpperCase(), inTab: false}, now)?.captureId, FOX);
    assert.equal(takePendingMention({speciesProfileId: "sp-1", captureId: FOX, inTab: false}, now), null, "once");
    setPendingMention({speciesProfileId: "SP-1", captureId: FOX, opening}, now);
    assert.equal(takePendingMention({speciesProfileId: "sp-1", captureId: FOX, inTab: false}, now), null);
    assert.ok(takePendingMention({speciesProfileId: "sp-1", captureId: WOLF, inTab: true}, now));
    setPendingMention({speciesProfileId: "SP-1", captureId: FOX, exactCard: true, opening}, now);
    assert.equal(takePendingMention({speciesProfileId: "sp-1", captureId: FOX, inTab: false}, now + MENTION_HANDOFF_MS + 1), null, "too old");
});

test("the hand-off for an exact card is still there after the page loaded anew, once, and gone when it was taken", async () => {
    const stored = new Map<string, string>();
    const holder = globalThis as {window?: unknown};
    const before = holder.window;
    holder.window = {sessionStorage: {getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, value: string) => void stored.set(key, value), removeItem: (key: string) => void stored.delete(key)}};
    try {
        const opening = {mention: mention("@Duck"), hints: [], lead: battleLead("@Duck", "hunt {token}")};
        setPendingMention({speciesProfileId: "sp-1", captureId: FOX, opening}, 1_000);
        assert.equal(stored.size, 0, "the Talk tab's own is held in memory, as before");
        setPendingMention({speciesProfileId: "sp-1", captureId: FOX, exactCard: true, opening}, 1_000);
        const left = [...stored];
        clearPendingMention();
        left.forEach(([key, value]) => stored.set(key, value));
        assert.deepEqual(takePendingMention({speciesProfileId: "sp-1", captureId: FOX, inTab: false}, 2_000)?.opening, opening);
        assert.equal(stored.size, 0);
        assert.equal(takePendingMention({speciesProfileId: "sp-1", captureId: FOX, inTab: false}, 2_000), null);
    } finally {
        holder.window = before;
    }
});

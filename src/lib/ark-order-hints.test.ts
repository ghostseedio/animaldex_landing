import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {
    ORDER_HINT_LONGEST,
    ORDER_HINTS_MESSAGES_BEFORE_HIDING,
    ORDER_HINTS_MOST,
    ORDER_HINTS_TITLE_FALLBACK,
    decodeOrderHints,
    orderHintsShown,
    type ArkOrderIdea
} from "@/lib/ark-order-hints";

// "Try asking" (lane ORDER-HINTS 2026-12-19, the web port of iOS ArkOrderHintsTests): what the server's `ark-order-hints` answer turns
// into, and when the ideas by the message bar are drawn.

test("an open gate with ideas: the words, in order, trimmed, no two the same, at most three", () => {
    const read = decodeOrderHints({
        ok: true,
        ordered: false,
        title: " Probier zu fragen ",
        locale: "de",
        hints: [
            {id: "own.bask_sun", act: "bask_sun", kind: "own", text: "  Bask in the sun "},
            {id: "act.befriend", act: "befriend", kind: "social", text: "Make a friend"},
            {id: "act.befriend", act: "befriend", kind: "social", text: "Make a friend"},
            {id: "go.water", act: "go_to:water", kind: "place", text: "Go to the water"},
            {id: "act.rest", act: "rest", kind: "move", text: "Take a rest"}
        ]
    });
    assert.equal(read?.title, "Probier zu fragen");
    assert.equal(read?.ordered, false);
    assert.deepEqual(read?.hints.map((hint) => hint.words), ["Bask in the sun", "Make a friend", "Go to the water"]);
    assert.deepEqual(read?.hints.map((hint) => hint.id), ["own.bask_sun", "act.befriend", "go.water"]);
    assert.equal(ORDER_HINTS_MOST, 3);
});

test("a refusal, an older server or nonsense draws nothing of Orders", () => {
    assert.equal(decodeOrderHints({ok: false, reason: "off"}), null);
    assert.equal(decodeOrderHints({ok: false, reason: "age"}), null);
    assert.equal(decodeOrderHints({hints: []}), null);
    assert.equal(decodeOrderHints({}), null);
    assert.equal(decodeOrderHints(null), null);
    assert.equal(decodeOrderHints("ok"), null);
    assert.equal(decodeOrderHints([{ok: true}]), null);
    // `ok` has to be true, not just there.
    assert.equal(decodeOrderHints({ok: "yes", hints: [{text: "Run fast"}]}), null);
});

test("the gate is open but there is nothing to tap: the bar keeps working, with no row", () => {
    const ordered = decodeOrderHints({ok: true, ordered: true, title: "Try asking", hints: []});
    assert.equal(ordered?.ordered, true);
    assert.deepEqual(ordered?.hints, []);
    // No heading from the server: the app's own words.
    const bare = decodeOrderHints({ok: true, hints: [{id: "act.rest", text: "Take a rest"}]});
    assert.equal(bare?.title, ORDER_HINTS_TITLE_FALLBACK);
    assert.equal(ORDER_HINTS_TITLE_FALLBACK, "Try asking");
    assert.equal(bare?.hints.length, 1);
    // No ideas key at all is still an open gate.
    assert.deepEqual(decodeOrderHints({ok: true})?.hints, []);
});

test("an idea no person would say is dropped: blank, a key nobody answered, a line break, far too long", () => {
    const read = decodeOrderHints({
        ok: true,
        hints: [
            {id: "a", text: "   "},
            {id: "b", text: "orderhint.act.rest"},
            {id: "c", text: "Two\nlines"},
            {id: "d", text: "x".repeat(ORDER_HINT_LONGEST + 1)},
            {id: "e"},
            "not an object",
            null,
            {id: "f", text: "Run fast"}
        ]
    });
    assert.deepEqual(read?.hints.map((hint) => hint.words), ["Run fast"]);
    // Exactly the longest is fine; an idea with no id keeps a placeholder id.
    assert.equal(decodeOrderHints({ok: true, hints: [{text: "y".repeat(ORDER_HINT_LONGEST)}]})?.hints[0].id, "idea");
    // A letter outside the basic plane counts once (a person's characters, not the string's units).
    assert.equal(decodeOrderHints({ok: true, hints: [{text: "🐾".repeat(ORDER_HINT_LONGEST)}]})?.hints.length, 1);
});

test("the web route's own read (words) decodes the same as the edge function's (text)", () => {
    const route = decodeOrderHints({ok: true, title: "Try asking", ordered: false, hints: [{id: "act.rest", words: "Take a rest"}]});
    assert.deepEqual(route?.hints, [{id: "act.rest", words: "Take a rest"}]);
});

const ideas: ArkOrderIdea[] = [{id: "act.rest", words: "Take a rest"}, {id: "go.water", words: "Go to the water"}];

test("drawn while the bar is empty and nothing has been sent or ordered; gone otherwise", () => {
    const base = {hints: ideas, barIsEmpty: true, hasMention: false, messagesSent: 0, orderGiven: false};
    assert.equal(orderHintsShown(base), true);
    assert.equal(orderHintsShown({...base, messagesSent: 1}), true);
    // Two messages passed them by: they step aside for this open chat.
    assert.equal(ORDER_HINTS_MESSAGES_BEFORE_HIDING, 2);
    assert.equal(orderHintsShown({...base, messagesSent: ORDER_HINTS_MESSAGES_BEFORE_HIDING}), false);
    // Typing, an @mention, an order already given, or no ideas at all.
    assert.equal(orderHintsShown({...base, barIsEmpty: false}), false);
    assert.equal(orderHintsShown({...base, hasMention: true}), false);
    assert.equal(orderHintsShown({...base, orderGiven: true}), false);
    assert.equal(orderHintsShown({...base, hints: []}), false);
});

test("the route proxies ark-order-hints exactly as mention-suggestions proxies its function, and the chat draws the row and the bar's words", () => {
    const route = readFileSync("src/app/api/ask/order-hints/route.ts", "utf8");
    assert.match(route, /\$\{url\}\/functions\/v1\/ark-order-hints/);
    assert.match(route, /Authorization: `Bearer \$\{session\.access_token\}`, apikey: apiKey/);
    // Not signed in is a 401; a closed gate, an older server and any failure are `{ok: false}`.
    assert.match(route, /json\(\{ok: false, error: "not_authenticated"\}, 401\)/);
    assert.match(route, /if \(!upstream\.ok\) return json\(\{ok: false\}, 200\);/);
    assert.match(route, /body: JSON\.stringify\(\{capture_id: capture, species_profile_id: speciesRaw \|\| null, \.\.\.\(talk \? \{talk: true, platform: "web", \.\.\.cleanTalkAsk\(body\)\} : \{\}\)\}\)/);
    const conversation = readFileSync("src/components/ask-animaldex/ask-conversation.tsx", "utf8");
    // Only the person's own plain chat with its animal alive: never a visit, a Trial or a call.
    assert.match(conversation, /enabled: ownerChat && !subject\.ark && !aboutTrial && arkLife\?\.status === "alive" && !deadChat && !onCall,/);
    assert.match(conversation, /fillWords\(words\.ark\.match\.askToDoSomething, \{name: nickname \?\? animalName\}\)/);
    assert.match(conversation, /orderHints && !reporting && !debateEdit && !onCall && !quota\.reached && !animalTalking && !mentionChoicesId && orderHintsShown\(/);
    assert.match(conversation, /submit\(hint\.words, "chip"\);/);
    const hook = readFileSync("src/components/ask-animaldex/use-order-hints.ts", "utf8");
    // An order's answer is a card: no ideas while the Ark cards are off.
    assert.match(hook, /useAppFeatureFlag\("ark_cards", false, enabled && Boolean\(captureId\)\)/);
});

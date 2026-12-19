// ARK-AWARE on the web's chat read: the extra order lines and the read's `coax` (hand-adapted from the apps' animal-kind-verdict.ts).
import assert from "node:assert/strict";
import test from "node:test";
import {askOrderPromptLines, parseAskTurnRead, type AskKindVerdictOrder} from "@/lib/ask-animaldex/kind-verdict";
import {askKindVerdictRequest} from "@/lib/ask-animaldex/kind-verdict-server";
import {orderAskFor} from "@/lib/ask-animaldex/ark-orders-chat";

const order: AskKindVerdictOrder = {acts: "rest (lie down), hunt", places: ["water", "grass"]};
const input = {animalName: "Red fox", scientificName: null, powerName: null, coreLesson: null, principleExpression: null, shortMotto: null, biologicalBasis: null, applicationExample: null, adviceStyle: null, message: "chase that deer", history: []};

test("extra lines: appended to the order question; none, and the lines are what they were", () => {
    const plain = askOrderPromptLines(order);
    assert.deepEqual(askOrderPromptLines({...order, extra: []}), plain);
    const withSeen = askOrderPromptLines({...order, extra: ["SEEN (animals on the person's screen right now): s1 Red deer (left).", "If their order points at one of these..."]});
    assert.deepEqual(withSeen.slice(0, plain.length), plain);
    assert.equal(withSeen.length, plain.length + 2);
    assert.ok(withSeen.at(-2)?.startsWith("SEEN"));
});

test("orderAskFor carries the extra lines only when there are some", () => {
    const vocabulary = {line: "rest (lie down), hunt", places: ["water"]} as never;
    assert.deepEqual(orderAskFor(vocabulary), {acts: "rest (lie down), hunt", places: ["water"]});
    assert.deepEqual(orderAskFor(vocabulary, [], ["SEEN x"]), {acts: "rest (lie down), hunt", places: ["water"], extra: ["SEEN x"]});
    assert.equal(orderAskFor(null, [], ["SEEN x"]), null);
});

test("the read keeps `coax` as written, only when Orders were asked", () => {
    const raw = {kind: "chat", safety: false, order: {act: "swim"}, coax: {kind: "encouragement", guide: true}};
    assert.deepEqual(parseAskTurnRead(raw, [], {order: true}).coax, {kind: "encouragement", guide: true});
    assert.equal(parseAskTurnRead(raw, [], {}).coax, undefined, "never asked: a stray key is ignored");
    assert.equal(parseAskTurnRead({kind: "chat", safety: false, coax: "yes"}, [], {order: true}).coax, undefined);
    assert.equal(parseAskTurnRead({kind: "chat", safety: false, coax: [1]}, [], {order: true}).coax, undefined);
});

test("the read has a little more room with extra lines", () => {
    const base = askKindVerdictRequest("m", {...input, order}).max_tokens;
    const more = askKindVerdictRequest("m", {...input, order: {...order, extra: ["SEEN x"]}}).max_tokens;
    assert.equal(more - base, 40);
    assert.equal(askKindVerdictRequest("m", {...input, order: {...order, extra: []}}).max_tokens, base);
});

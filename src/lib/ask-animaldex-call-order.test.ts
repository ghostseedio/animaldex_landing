import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";

// VOICE-CONTROL, web (owner 2026-12-22; the apps' `call-order-read.ts` and its test): orders said aloud on a live call are understood, and a
// follow-up marker the model wrote almost right is never shown or spoken.
import {mayBeOrder, preParseOrder, saysOnlyYes} from "@/lib/ask-animaldex/animal-order-words";
import {vocabularyOf} from "@/lib/ask-animaldex/ark-orders/acts";
import {callOrderOf, callOrderReadPrompt, parseCallOrderRead, readCallOrder} from "@/lib/ask-animaldex/call-order-read";
import {
    ASK_FOLLOW_UP_SENTINEL,
    CALL_SPOKEN_RULES,
    followUpMarkerStart,
    normalizeFollowUpSentinel,
    splitStreamedReply,
    visibleAnswerSoFar
} from "@/lib/ask-animaldex/prompt";

const fox = vocabularyOf("red-fox", {})!;

test("orders said aloud are plain imperatives (spoken openers, 'go and ...', 'follow me'); talk stays talk", () => {
    const read = (said: string) => preParseOrder(said, {language: "English", knownKind: () => true});
    for (const [said, act] of [["um go to the river", "go_to"], ["Alright, come here.", "come"], ["hey why don't you go hide", "hide"], ["go and hide", "hide"], ["follow me", "come"]] as const) {
        assert.equal(read(said)?.order.act, act, said);
        assert.equal(read(said)?.confident, true, said);
    }
    for (const said of ["I went to the river yesterday", "tell me about the river", "do you like to hide", "I think you should rest"]) assert.equal(read(said), null, said);
});

test("mayBeOrder is loose (an act, a verb of going or a danger word anywhere), never for long talk", () => {
    for (const said of ["hey why don't you go hide", "I think you should rest", "go hunting", "do you like to hide", "what do you eat", "play"]) assert.equal(mayBeOrder(said, {language: "English"}), true, said);
    for (const said of ["tell me about the river", "how are you today", "", "dance"]) assert.equal(mayBeOrder(said, {language: "English"}), false, said);
    assert.equal(mayBeOrder("so yesterday I was walking the dog and we saw a fox run across the road and hide under a car", {language: "English"}), false);
});

test("the read: its prompt holds the kind's own acts; null is talk, an order is one of its acts, anything else is no answer", async () => {
    const prompt = callOrderReadPrompt({vocabulary: fox, message: "yeah do that", animalName: "Red Fox", lastAnimalLine: "I could go down to the water."});
    assert.equal(prompt.includes(`PLACES: ${fox.places.join(", ")}`), true);
    assert.equal(prompt.includes('They said: "yeah do that"'), true);
    assert.equal(prompt.includes('The animal just said: "I could go down to the water."'), true);
    assert.deepEqual(parseCallOrderRead({order: null}, fox), {order: null});
    assert.equal(parseCallOrderRead({order: {act: "hunt"}}, fox)?.order?.act, "hunt");
    assert.equal(parseCallOrderRead({order: {act: "breathe_fire"}}, fox)?.order?.act, "other");
    for (const bad of [null, {}, {answer: "yes"}, {order: "hide"}, {order: {}}]) assert.equal(parseCallOrderRead(bad as Record<string, unknown> | null, fox), null);
    assert.equal((await readCallOrder({vocabulary: fox, message: "rest"}, {ask: () => Promise.resolve({order: {act: "rest"}})}))?.order?.act, "rest");
    assert.equal(await readCallOrder({vocabulary: fox, message: "rest"}, {ask: () => Promise.reject(new Error("down"))}), null);
    let late: ReturnType<typeof setTimeout> | undefined;
    const slow = () => new Promise<Record<string, unknown>>((resolve) => { late = setTimeout(() => resolve({order: null}), 400); });
    assert.equal(await readCallOrder({vocabulary: fox, message: "rest"}, {ask: slow, timeoutMs: 40}), null);
    clearTimeout(late);
});

test("plain words need no read; a read that answered decides; no answer leaves the words", () => {
    const plain = preParseOrder("hide", {language: "English", vocabulary: fox})!;
    const loose = preParseOrder("sleep well", {language: "English", vocabulary: fox})!;
    assert.deepEqual(callOrderOf(plain, {order: null}), {order: plain.order, from: "words"});
    assert.deepEqual(callOrderOf(loose, {order: null}), {order: null, from: "read"});
    assert.equal(callOrderOf(null, parseCallOrderRead({order: {act: "rest"}}, fox)).order?.act, "rest");
    assert.deepEqual(callOrderOf(loose, null), {order: loose.order, from: "words"});
    assert.deepEqual(callOrderOf(null, null), {order: null, from: "none"});
});

test("the route and the Ark chat lines use the read on a call only", () => {
    const route = readFileSync("src/app/api/ask/stream/route.ts", "utf8");
    const chat = readFileSync("src/lib/ask-animaldex/ark-chat.ts", "utf8");
    assert.equal(route.includes("readCallOrder({"), true);
    assert.equal(route.includes("askFastJSON({prompt, feature: CALL_ORDER_READ_FEATURE, timeoutMs: CALL_ORDER_READ_MS, maxTokens: 160})"), true);
    assert.equal(chat.includes("const onCall = turn.orders.callRead !== undefined;"), true);
    assert.equal(chat.includes("let raw: RawOrder | null = fromChip ?? fromRead ?? (callOrder ? callOrder.order : typedAlone?.order ?? fromWords?.order) ?? null;"), true);
    // The finished reply's hidden lines are looked for after the marker is made exact.
    assert.equal(route.includes("extractAskOwnStory(normalizeFollowUpSentinel(raw))"), true);
});

test("a follow-up marker written almost right is still the marker (never shown, never spoken)", () => {
    const S = ASK_FOLLOW_UP_SENTINEL;
    const exact = `I keep to the hedge.\n${S}\nWhat do you eat?`;
    assert.equal(normalizeFollowUpSentinel(exact), exact);
    assert.deepEqual(splitStreamedReply(exact), {answer: "I keep to the hedge.", followUps: ["What do you eat?"]});
    assert.equal(visibleAnswerSoFar(exact), "I keep to the hedge.");
    for (const marker of ["§\n§§FOLLOW_UPS§§", "§§ FOLLOW-UPS §§", "§FOLLOWUPS§", "§§follow_ups§§", "§§FOLLOW_UPS§", "§§FOLGE_UPS§§", "§§ต่อไป§§"]) {
        const raw = `I keep to the hedge.\n\n${marker}\nWhat do you eat?`;
        assert.equal(splitStreamedReply(raw).answer, "I keep to the hedge.", marker);
        assert.equal(splitStreamedReply(raw).followUps[0], "What do you eat?", marker);
        assert.equal(visibleAnswerSoFar(raw), "I keep to the hedge.", marker);
    }
    assert.equal(splitStreamedReply("You survive on what is at your feet.\n\n§").answer, "You survive on what is at your feet.");
    assert.equal(visibleAnswerSoFar("I keep to the hedge.\n§"), "I keep to the hedge.");
    // Translated, then written again rightly: only the questions after it count.
    assert.deepEqual(splitStreamedReply(`Hallo.\n§§FOLGE_UPS§§\n\nWait, must be exactly\n${S}\nWarum?`), {answer: "Hallo.", followUps: ["Warum?"]});
    assert.equal(visibleAnswerSoFar("Hallo.\n§§FOLGE_U"), "Hallo.");
    // A "§" that is plainly something else is shown as it arrives.
    assert.equal(visibleAnswerSoFar("See §4 of"), "See §4 of");
    assert.equal(followUpMarkerStart("See §4 of the guide."), -1);
    // A marker arriving a token at a time is never shown.
    for (let cut = 1; cut <= S.length; cut += 1) assert.equal(visibleAnswerSoFar(`Hello there.\n${S.slice(0, cut)}`), "Hello there.");
});

test("a call's spoken rules say nothing happens on the Ark without an ark_order line", () => {
    const rules = CALL_SPOKEN_RULES.join("\n");
    assert.equal(rules.includes("unless this turn") && rules.includes("ark_order line") && rules.includes("Never act it"), true);
});

test("a bare yes is only filler words; an animal's line that offers to do something may be an order, however long", () => {
    for (const said of ["yes", "Yeah, do that.", "ok go on then", "yes please"]) assert.equal(saysOnlyYes(said, {language: "English"}), true, said);
    for (const said of ["really?", "why", "no thanks", "tell me more", "", "hide"]) assert.equal(saysOnlyYes(said, {language: "English"}), false, said);
    const offer = "The morning was cold and the frost held on the reeds for a long time. I watched the heron for an hour and it never moved once, not even when the wind came. " +
        "I could go down to the water and drink now, if you like.";
    assert.equal(mayBeOrder(offer, {language: "English", long: true}), true);
    assert.equal(mayBeOrder(offer, {language: "English"}), false);
});

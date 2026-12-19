import assert from "node:assert/strict";
import test from "node:test";

// The one "what's next" chip under an animal's newest reply (3.4 C34-TALK): the
// pure client rules, from what done.next carries to what a tap does.
import {
    ASK_NEXT_CATCH_HREF,
    askFollowUpsShown,
    askNextChipMessageId,
    askNextOpensPlace,
    askNextSendsMessage,
    askNextTapAction,
    askNextTapBody,
    decodeAskNext
} from "@/lib/ask-animaldex/next-chip";
import {askTurnVisuals} from "@/lib/ask-animaldex/rich";
import {ASK_THREAD_STORAGE_KEY, createAskMessage, loadAskThreads, saveAskThreads, type AskThreadStorage} from "@/lib/ask-animaldex/thread";

const done = (id: string, next?: {type: "ask" | "ark" | "training" | "trial" | "catch"; label: string}, extra: Record<string, unknown> = {}) => ({
    id,
    role: "assistant",
    status: "complete",
    next,
    ...extra
});
const said = (id: string) => ({id, role: "user", status: "complete"});
const offer = {type: "ask" as const, label: "What do you eat at night?"};

test("done.next decodes to a known type and a label, or to nothing", () => {
    assert.deepEqual(decodeAskNext({type: "ark", label: "See how the lions are doing"}), {type: "ark", label: "See how the lions are doing"});
    assert.deepEqual(decodeAskNext({type: " Catch ", label: "  Catch   another   animal "}), {type: "catch", label: "Catch another animal"});
    // A newer server's type is no chip on an older client.
    assert.equal(decodeAskNext({type: "debate", label: "Settle it"}), null);
    assert.equal(decodeAskNext({type: "ask", label: "   "}), null);
    assert.equal(decodeAskNext({type: "ask"}), null);
    assert.equal(decodeAskNext(null), null);
    assert.equal(decodeAskNext("ask"), null);
    assert.equal(decodeAskNext([{type: "ask", label: "x"}]), null);
    assert.equal(decodeAskNext({type: "ask", label: "x".repeat(300)})?.label.length, 80);
});

test("only the newest finished reply shows the chip", () => {
    const thread = [said("u1"), done("a1", offer), said("u2"), done("a2", {type: "trial", label: "Try your Trial"})];
    // The newest message of the thread, when it is the animal's and carries an offer.
    assert.equal(askNextChipMessageId(thread, {sending: false}), "a2");
    // An older reply never shows one, even with an offer of its own.
    assert.equal(askNextChipMessageId(thread.slice(0, 2), {sending: false}), "a1");
    assert.equal(askNextChipMessageId(thread.slice(0, 3), {sending: false}), null);
    // Nothing while a turn is on its way, or while the reply is still being typed out.
    assert.equal(askNextChipMessageId(thread, {sending: true}), null);
    assert.equal(askNextChipMessageId(thread, {sending: false, typingId: "a2"}), null);
    assert.equal(askNextChipMessageId(thread, {sending: false, typingId: "a1"}), "a2");
    // A reply with no offer, or one still streaming, shows none.
    assert.equal(askNextChipMessageId([said("u1"), done("a1")], {sending: false}), null);
    assert.equal(askNextChipMessageId([said("u1"), done("a1", offer, {status: "streaming"})], {sending: false}), null);
    assert.equal(askNextChipMessageId([done("a1", offer, {status: "failed"})], {sending: false}), null);
    assert.equal(askNextChipMessageId([], {sending: false}), null);
});

test("one next thing at a time: the reply's follow-ups are held back while its chip shows", () => {
    const message = {followUpPrompts: ["Why the mane?", "Do you hunt alone?"]};
    assert.deepEqual(askFollowUpsShown(message, false), message.followUpPrompts);
    assert.deepEqual(askFollowUpsShown(message, true), []);
});

test("a tap: ask, training and trial are said; the Ark and the camera are places", () => {
    assert.equal(askNextSendsMessage("ask"), true);
    assert.equal(askNextSendsMessage("training"), true);
    assert.equal(askNextSendsMessage("trial"), true);
    assert.equal(askNextSendsMessage("ark"), false);
    assert.equal(askNextSendsMessage("catch"), false);
    // The up-right arrow only where it leaves the conversation.
    assert.equal(askNextOpensPlace("ark"), true);
    assert.equal(askNextOpensPlace("catch"), true);
    assert.equal(askNextOpensPlace("ask"), false);
    assert.equal(askNextOpensPlace("trial"), false);

    const context = {hasArkPanel: true, arkSlug: "african-lion"};
    assert.deepEqual(askNextTapAction({type: "ask", label: "What do you eat at night?"}, context), {kind: "send", text: "What do you eat at night?"});
    assert.deepEqual(askNextTapAction({type: "trial", label: "Try your Trial"}, context), {kind: "send", text: "Try your Trial"});
    assert.deepEqual(askNextTapAction({type: "training", label: "Practise"}, context), {kind: "send", text: "Practise"});
    // The Ark: the panel beside the chat when there is one; else the page, focused on this species.
    assert.deepEqual(askNextTapAction({type: "ark", label: "Visit"}, context), {kind: "ark", panel: true, href: "/ark?focus=african-lion"});
    assert.deepEqual(askNextTapAction({type: "ark", label: "Visit"}, {hasArkPanel: false, arkSlug: null}), {kind: "ark", panel: false, href: "/ark"});
    assert.deepEqual(askNextTapAction({type: "catch", label: "Catch one"}, context), {kind: "catch", href: ASK_NEXT_CATCH_HREF});
    assert.equal(ASK_NEXT_CATCH_HREF, "/app/capture");
});

test("the tap record names the offer, and the species and capture only when known", () => {
    assert.deepEqual(askNextTapBody({type: "ark", label: "x"}, {speciesProfileId: "sp-1", captureId: "cap-1"}), {
        type: "ark",
        speciesProfileId: "sp-1",
        captureId: "cap-1"
    });
    assert.deepEqual(askNextTapBody({type: "ask", label: "x"}, {speciesProfileId: null, captureId: null}), {type: "ask"});
});

function memoryStorage(initial: Record<string, string> = {}): AskThreadStorage & {values: Record<string, string>} {
    const values = {...initial};
    return {
        values,
        getItem: (key) => values[key] ?? null,
        setItem: (key, value) => {
            values[key] = value;
        },
        removeItem: (key) => {
            delete values[key];
        }
    };
}

test("a message keeps its offer through the stored thread, and an older thread has none", () => {
    const stored = createAskMessage("assistant", "Mostly at dusk.", {next: {type: "ark", label: "See the pride"}});
    assert.deepEqual(stored.next, {type: "ark", label: "See the pride"});
    assert.equal("next" in createAskMessage("assistant", "Hi."), false);
    const storage = memoryStorage();
    saveAskThreads(storage, {lion: [createAskMessage("user", "Hello"), stored]});
    const revived = loadAskThreads(storage).lion;
    assert.deepEqual(revived[1].next, {type: "ark", label: "See the pride"});
    assert.equal(revived[0].next, undefined);
    // A stored type this client does not know is dropped, not shown; the message stays.
    const snapshot = JSON.parse(storage.values[ASK_THREAD_STORAGE_KEY]);
    snapshot.threads.lion[1].next = {type: "debate", label: "Settle it"};
    const odd = loadAskThreads(memoryStorage({[ASK_THREAD_STORAGE_KEY]: JSON.stringify(snapshot)})).lion;
    assert.equal(odd[1].text, "Mostly at dusk.");
    assert.equal(odd[1].next, undefined);
    // A thread saved before this existed has none.
    delete snapshot.threads.lion[1].next;
    assert.equal(loadAskThreads(memoryStorage({[ASK_THREAD_STORAGE_KEY]: JSON.stringify(snapshot)})).lion[1].next, undefined);
});

test("the client opts in with next, before rich, never on a call", () => {
    const params = {ownerVisuals: ["card"], richColumns: 40, nextChip: true};
    const visuals = askTurnVisuals(params).supported_visuals ?? [];
    assert.ok(visuals.includes("next"));
    assert.ok(visuals.indexOf("next") < visuals.indexOf("rich"), `next before rich: ${visuals.join(",")}`);
    assert.equal(visuals[visuals.length - 1], "rich");
    assert.equal((askTurnVisuals({...params, call: true}).supported_visuals ?? []).includes("next"), false);
    assert.equal((askTurnVisuals({...params, nextChip: false}).supported_visuals ?? []).includes("next"), false);
    assert.equal((askTurnVisuals({ownerVisuals: null, richColumns: null}).supported_visuals ?? []).includes("next"), false);
});

test("the client opts in with intent (Animal Bond): owner chat only, before rich, never on a call", () => {
    const params = {ownerVisuals: ["card"], richColumns: 40, intent: true};
    const visuals = askTurnVisuals(params).supported_visuals ?? [];
    assert.ok(visuals.includes("intent"));
    assert.ok(visuals.indexOf("intent") < visuals.indexOf("rich"), `intent before rich: ${visuals.join(",")}`);
    assert.equal(visuals[visuals.length - 1], "rich");
    assert.equal((askTurnVisuals({...params, call: true}).supported_visuals ?? []).includes("intent"), false);
    assert.equal((askTurnVisuals({...params, intent: false}).supported_visuals ?? []).includes("intent"), false);
    assert.equal((askTurnVisuals({ownerVisuals: null, richColumns: null}).supported_visuals ?? []).includes("intent"), false);
});

test("SHOWCASE / SNAP-ROBUST (2026-12-19): see, lesson, domain and chart are chips that say their words as the message", () => {
    for (const type of ["see", "lesson", "domain", "chart"] as const) {
        assert.deepEqual(decodeAskNext({type, label: "  Show me   your spot "}), {type, label: "Show me your spot"});
        assert.equal(askNextSendsMessage(type), true);
        assert.equal(askNextOpensPlace(type), false);
        assert.deepEqual(askNextTapAction({type, label: "How does this work in music?"}, {hasArkPanel: false, arkSlug: null}), {kind: "send", text: "How does this work in music?"});
        assert.equal(askNextTapBody({type, label: "x"}, {speciesProfileId: "sp-1", captureId: null}).type, type);
    }
});

test("CHAT-TUNE (2026-12-19): a real order is a chip that sends its words as the message; only a chat that draws the chip and the showcase says it", () => {
    assert.deepEqual(decodeAskNext({type: "order", label: "  Hide in the   reeds ", act: "go_to:cover"}), {type: "order", label: "Hide in the reeds"});
    assert.equal(askNextSendsMessage("order"), true);
    assert.equal(askNextOpensPlace("order"), false);
    assert.deepEqual(askNextTapAction({type: "order", label: "Hide in the reeds"}, {hasArkPanel: false, arkSlug: null}), {kind: "send", text: "Hide in the reeds"});
    assert.equal(askNextTapBody({type: "order", label: "x"}, {speciesProfileId: "sp-1", captureId: null}).type, "order");
    const both = askTurnVisuals({ownerVisuals: null, richColumns: 36, chatBlocks: true, nextChip: true, showcase: true}).supported_visuals ?? [];
    assert.ok(both.includes("order"));
    assert.ok(both.indexOf("order") < both.indexOf("rich"), both.join(","));
    for (const params of [{nextChip: true}, {showcase: true}, {nextChip: true, showcase: true, call: true}]) {
        assert.equal((askTurnVisuals({ownerVisuals: null, richColumns: 36, chatBlocks: true, ...params}).supported_visuals ?? []).includes("order"), false, JSON.stringify(params));
    }
});

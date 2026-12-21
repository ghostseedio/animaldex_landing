import assert from "node:assert/strict";
import {readFileSync, readdirSync} from "node:fs";
import path from "node:path";
import test from "node:test";
import {decodeArkCard} from "@/lib/ark-cards/decode";
import {arkCardsWanted, cardsExtras, loadTurnCards, validTurnCards, type TurnCardsRpc} from "@/lib/ark-cards/turn";
import {CARD_RPC, createOrderReader, markReturnStackSeen, readCircle, readNeeds, readReturnStack, type CardRpc} from "@/lib/ark-cards/reads";
import {isNewerOrderCard, mergeOrderCard} from "@/lib/ark-cards/order-text";
import {ARK_CARD_WORDS_EN, fillCardWords} from "@/lib/ark-cards/words";
import {askTurnVisuals} from "@/lib/ask-animaldex/rich";
import {createAskMessage, loadAskThreads, saveAskThreads} from "@/lib/ask-animaldex/thread";
import {isAppFeatureOn, WEB_FEATURE_FLAGS} from "@/lib/app-feature-flags";
import {companionWords} from "@/lib/companion-bond";
import type {ArkOrderCard} from "@/lib/ark-cards/types";

const DIR = path.join(process.cwd(), "src/lib/ark-cards/__fixtures__");
const fx = (name: string): any => JSON.parse(readFileSync(path.join(DIR, `${name}.json`), "utf8"));
const CAPTURE = "5c0b3f2e-7d41-4f0a-9a52-1d3c8e7a9b10";
const USER = "11111111-2222-4333-8444-555555555555";

test("the request lists ark_card only for the owner's own chat, never on a call", () => {
    const owner = askTurnVisuals({ownerVisuals: ["step", "card"], richColumns: 60, arkCard: true});
    assert.ok(owner.supported_visuals?.includes("ark_card"));
    assert.equal(askTurnVisuals({ownerVisuals: null, richColumns: 60, arkCard: false}).supported_visuals?.includes("ark_card") ?? false, false);
    assert.equal(askTurnVisuals({ownerVisuals: ["step"], richColumns: null, arkCard: true, call: true}).supported_visuals?.includes("ark_card") ?? false, false);
    // Once, however often it is asked.
    assert.equal(owner.supported_visuals?.filter((name) => name === "ark_card").length, 1);
});

test("the route asks for cards only for a build that lists ark_card, on the owner's own turn", () => {
    const base = {advertised: ["step", "ark_card"], ownerTurn: true, call: false, greeting: false, captureId: CAPTURE};
    assert.equal(arkCardsWanted(base), true);
    assert.equal(arkCardsWanted({...base, advertised: ["step"]}), false, "3.5 and older: today's output");
    assert.equal(arkCardsWanted({...base, ownerTurn: false}), false, "a visitor or a public chat");
    assert.equal(arkCardsWanted({...base, call: true}), false);
    assert.equal(arkCardsWanted({...base, greeting: true}), false);
    assert.equal(arkCardsWanted({...base, captureId: null}), false);
    assert.equal(arkCardsWanted({...base, captureId: "not-a-uuid"}), false);
    assert.equal(arkCardsWanted({...base, advertised: undefined}), false);
});

test("the turn's cards: the same RPC the edge calls, valid cards only, never a failed turn", async () => {
    const calls: Array<{name: string; args: Record<string, unknown>}> = [];
    const answer = {ok: true, locale: "en", cards: [fx("order_sent"), {variant: "hologram"}, fx("needs_full"), fx("order_sent")]};
    const rpc: TurnCardsRpc = async (name, args) => {
        calls.push({name, args});
        return {data: answer, error: null};
    };
    const cards = await loadTurnCards(rpc, {userId: USER, captureId: CAPTURE, orderRequestId: "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee", turnRequestId: "turn-1", languageName: "Spanish", wantNeeds: true, wantCircleLink: false});
    assert.equal(calls.length, 1);
    assert.equal(calls[0]!.name, "ark_cards_for_turn_v1");
    assert.deepEqual(calls[0]!.args, {p_user: USER, p_capture: CAPTURE, p_order_request: "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee", p_turn_request: "turn-1", p_language_name: "Spanish", p_want: {needs: true, circle_link: false}});
    assert.equal(cards.length, 2, "an unknown variant and a repeated id are dropped");
    assert.deepEqual(cardsExtras(cards), {cards});
    assert.deepEqual(cardsExtras([]), {}, "a turn with no card serializes as it always did");

    // Nothing to ask: no call at all.
    calls.length = 0;
    assert.deepEqual(await loadTurnCards(rpc, {userId: USER, captureId: CAPTURE, orderRequestId: null, turnRequestId: null, languageName: null, wantNeeds: false, wantCircleLink: false}), []);
    assert.equal(calls.length, 0);
    // The gate off, an error, a thrown error and a slow answer are all "no card".
    const failing: TurnCardsRpc[] = [
        async () => ({data: {ok: true, cards: []}, error: null}),
        async () => ({data: null, error: {message: "boom"}}),
        async () => {
            throw new Error("down");
        },
        () => new Promise(() => undefined)
    ];
    for (const one of failing) {
        const none = await loadTurnCards(one, {userId: USER, captureId: CAPTURE, orderRequestId: null, turnRequestId: null, languageName: null, wantNeeds: true, wantCircleLink: false, timeoutMs: 20});
        assert.deepEqual(none, []);
    }
    assert.equal(validTurnCards({ok: false, code: "off"}).length, 0);
    assert.equal(validTurnCards(null).length, 0);
});

test("the reads: hidden for off / not aboard / not theirs, an error is a retry, the return stack says nothing to show", async () => {
    const answering = (data: unknown, error: unknown = null): CardRpc => async () => ({data, error});
    assert.deepEqual(await readNeeds(answering(fx("rpc_needs")), CAPTURE, "en"), {state: "ok", card: decodeArkCard(fx("rpc_needs").card)});
    assert.equal((await readCircle(answering(fx("rpc_circle")), CAPTURE, "en")).state, "ok");
    for (const name of ["rpc_off", "rpc_not_aboard", "rpc_not_yours"]) {
        const read = await readNeeds(answering(fx(name)), CAPTURE, "en");
        assert.equal(read.state, "hidden", name);
    }
    assert.equal((await readNeeds(answering({ok: false, code: "error"}), CAPTURE, "en")).state, "error");
    assert.equal((await readNeeds(answering(null, {message: "x"}), CAPTURE, "en")).state, "error");
    assert.equal((await readNeeds(answering(fx("rpc_circle")), CAPTURE, "en")).state, "error", "a circle is not a needs card");
    assert.deepEqual(await readReturnStack(answering(fx("rpc_return_stack_none")), "en"), {state: "ok", card: null});
    assert.equal((await readReturnStack(answering(fx("rpc_return_stack")), "en")).state, "ok");
    // The language is always passed, and the capture.
    const seen: Array<[string, Record<string, unknown> | undefined]> = [];
    const spy: CardRpc = async (name, args) => {
        seen.push([name, args]);
        return {data: fx("rpc_needs"), error: null};
    };
    await readNeeds(spy, CAPTURE, "zh-Hans");
    assert.deepEqual(seen[0], [CARD_RPC.needs, {p_capture: CAPTURE, p_locale: "zh-Hans"}]);
    await markReturnStackSeen(spy);
    assert.equal(seen[1]![0], CARD_RPC.returnStackSeen);
    await markReturnStackSeen(async () => {
        throw new Error("offline");
    });
});

test("an order read: the card's own id and capture, the reader's language; the answer's card and wait", async () => {
    const shown = decodeArkCard(fx("order_on_it")) as ArkOrderCard;
    const seen: Array<Record<string, unknown> | undefined> = [];
    const rpc: CardRpc = async (name, args) => {
        assert.equal(name, "voyage_animal_order_cards_v1");
        seen.push(args);
        return {data: fx("rpc_order_cards_settled"), error: null};
    };
    const result = await createOrderReader(rpc, "de")(shown);
    assert.deepEqual(seen[0], {p_capture: CAPTURE, p_ids: ["order:48213"], p_locale: "de"});
    assert.equal(result?.card.result?.outcome, "done");
    assert.equal(result?.nextMs, null);
    // Other order's card in the answer, an error, or no capture: nothing.
    assert.equal(await createOrderReader(async () => ({data: {ok: true, cards: [fx("order_waiting_engine")]}, error: null}), "en")(shown), null);
    assert.equal(await createOrderReader(async () => ({data: null, error: {message: "x"}}), "en")(shown), null);
    assert.equal(await createOrderReader(rpc, "en")({...shown, animal: {...shown.animal, captureId: null}}), null);
});

test("a card only moves forward, and never forgets the request it came from", () => {
    const sent = decodeArkCard(fx("order_sent")) as ArkOrderCard;
    const onIt = decodeArkCard(fx("order_on_it")) as ArkOrderCard;
    const done = decodeArkCard(fx("order_done_replay_ready")) as ArkOrderCard;
    assert.equal(isNewerOrderCard(sent, onIt), true);
    assert.equal(isNewerOrderCard(onIt, sent), false, "a lower seq is a stale copy");
    assert.equal(isNewerOrderCard(onIt, done), true);
    assert.equal(isNewerOrderCard(done, onIt), false);
    assert.equal(isNewerOrderCard(onIt, onIt), true, "the same seq replaces (>=)");
    assert.equal(isNewerOrderCard(done, {...onIt, seq: done.seq}), false, "a settled card never goes back to open");
    const held = {...sent, order: {...sent.order, turnRequestId: "turn-1"}};
    const polled = {...onIt, order: {...onIt.order, turnRequestId: null}};
    assert.equal(mergeOrderCard(held, polled).order.turnRequestId, "turn-1");
    assert.equal(mergeOrderCard(held, {...polled, order: {...polled.order, turnRequestId: "turn-2"}}).order.turnRequestId, "turn-2");
});

test("cards are kept with the reply in the thread and survive a reload; a broken one is dropped, never the thread", () => {
    const raw = [fx("order_sent"), {variant: "hologram"}, fx("needs_full")];
    const message = createAskMessage("assistant", "On it.", {arkCards: raw});
    assert.equal(message.arkCards?.length, 2);
    const store = new Map<string, string>();
    const storage = {getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => void store.set(key, value), removeItem: (key: string) => void store.delete(key)};
    saveAskThreads(storage, {thread: [createAskMessage("user", "go drink"), message]});
    const reloaded = loadAskThreads(storage).thread?.[1];
    assert.equal(reloaded?.arkCards?.length, 2);
    assert.equal(reloaded?.text, "On it.");
    assert.equal(decodeArkCard(reloaded!.arkCards![0])?.variant, "order");
    assert.equal(createAskMessage("assistant", "Hi", {}).arkCards, undefined);
    assert.equal(createAskMessage("assistant", "Hi", {arkCards: [{variant: "nope"}]}).arkCards, undefined);
});

test("the switches the web reads", () => {
    for (const key of ["ark_cards", "ark_needs_ui", "ark_circle", "ark_return_stack", "ark_order_replays"]) {
        assert.ok((WEB_FEATURE_FLAGS as readonly string[]).includes(key), key);
        assert.equal(isAppFeatureOn({}, key), false, "a switch the server did not name is off");
    }
});

// MARK: - The words: every locale has every key, with the same placeholders

const LOCALE_DIR = path.join(process.cwd(), "src/data/locales");
const flat = (value: unknown, prefix = ""): Record<string, string> => Object.fromEntries(Object.entries(value as Record<string, unknown>).flatMap(([key, entry]) =>
    typeof entry === "string" ? [[`${prefix}${key}`, entry]] : Object.entries(flat(entry, `${prefix}${key}.`))));
const placeholders = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort().join(",");

test("the client's own card words exist in all 45 locales, with the English's placeholders", () => {
    const files = ["en.json", "id.json", ...readdirSync(path.join(LOCALE_DIR, "ark")).map((name) => `ark/${name}`)];
    assert.equal(files.length, 45);
    const english = flat(ARK_CARD_WORDS_EN);
    assert.equal(Object.keys(english).length, 40);
    for (const file of files) {
        const cards = JSON.parse(readFileSync(path.join(LOCALE_DIR, file), "utf8")).companions?.ark?.cards;
        assert.ok(cards, `${file} has companions.ark.cards`);
        const words = flat(cards);
        assert.deepEqual(Object.keys(words).sort(), Object.keys(english).sort(), `${file}: the same keys`);
        for (const [key, value] of Object.entries(words)) {
            assert.ok(value.trim().length > 0, `${file} ${key} is empty`);
            assert.equal(placeholders(value), placeholders(english[key]!), `${file} ${key}: placeholders`);
        }
    }
});

test("the words overlay: a locale's own words win, the English fills any that are missing", () => {
    const de = JSON.parse(readFileSync(path.join(LOCALE_DIR, "ark/de.json"), "utf8")).companions;
    const german = companionWords(de);
    assert.equal(german.ark.cards.replay.close, "Wiederholung schließen");
    assert.equal(fillCardWords(german.ark.cards.circle.error, {name: "Luna"}), "Der Kreis von Luna konnte nicht geladen werden");
    const partial = companionWords({ark: {cards: {replay: {close: "Zu"}}}});
    assert.equal(partial.ark.cards.replay.close, "Zu");
    assert.equal(partial.ark.cards.replay.play, ARK_CARD_WORDS_EN.replay.play);
});

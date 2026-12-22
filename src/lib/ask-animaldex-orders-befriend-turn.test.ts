/**
 * Befriending, end to end on the web chat (lane web-chat-port, web twin of the app's ark-befriend-turn.test.ts, 2026-12-18; lane
 * F-BEFRIEND, CONTRACT-F "F-BEFRIEND"): the turn read (a stubbed Anthropic) is told the act `befriend` only when the chat offers it;
 * the parse, the judge (the will engine, no model) and the write carry it; off, nothing differs and the order is honestly not one
 * the animal can do. The route's gate (`befriendGate`) is checked by source, as the other Orders wiring is. No real model, no network.
 */
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {arkChatPromptLines, startArkChatReads, type ArkChatAdmin, type ArkChatRead} from "@/lib/ask-animaldex/ark-chat";
import {resetArkKinFlagCache} from "@/lib/ask-animaldex/ark-kin-activity";
import {resetArkSelfFlagCache} from "@/lib/ask-animaldex/ark-chat-self";
import {resetBondFlagCache} from "@/lib/ask-animaldex/ark-bond";
import {resetBondEngineCache} from "@/lib/ask-animaldex/ark-bond-intent";
import {preParseOrder} from "@/lib/ask-animaldex/animal-order-words";
import {vocabularyOf} from "@/lib/ask-animaldex/ark-orders/acts";
import {ordersAllowed, resetOrdersGateCache} from "@/lib/ask-animaldex/ark-orders/gate";
import {isKindName} from "@/lib/ask-animaldex/ark-orders/resolve";
import {loadOrderSpeciesSlug, orderAskFor, orderVocabularyFor, resetOrderSlugCache} from "@/lib/ask-animaldex/ark-orders-chat";
import {requestAskTurnRead} from "@/lib/ask-animaldex/kind-verdict-server";
import {buildAskKindVerdictPrompt} from "@/lib/ask-animaldex/kind-verdict";
import type {TrustState} from "@/ark-scene/will/types";
import {orderIdentityInputs} from "./ask-animaldex-orders-identity.fixture";

const NOW = new Date("2026-12-18T09:00:00Z");
const ARK_DAY = 4200;
const USER = "11111111-1111-4111-8111-111111111111";
const CAPTURE = "cccccccc-0000-4000-8000-000000000001";

type Call = {name: string; args: Record<string, unknown>};

/** The database as the Ark wiring sees it: the switches, the card's facts, the judge's state, the put and the trust write. */
function fakeDb(opts: {facts: Record<string, unknown>; trust?: Partial<TrustState>}) {
    const calls: Call[] = [];
    const trust = {trust: 0.6, false_alarms: 0, true_alarms: 0, harmful: 0, false_streak: 0, gained_today: 0, gained_on: null, ...opts.trust};
    const admin: ArkChatAdmin = {
        rpc: (name, args) => {
            calls.push({name, args});
            switch (name) {
                case "voyage_chat_mention_enabled":
                    return Promise.resolve({data: true, error: null});
                case "app_feature_flags_v1":
                    return Promise.resolve({data: {}, error: null});
                case "voyage_chat_self_facts_v1":
                case "voyage_chat_self_facts_v2":
                    return Promise.resolve({data: opts.facts, error: null});
                case "ark_orders_allowed":
                    return Promise.resolve({data: true, error: null});
                case "voyage_animal_orders_state_v1":
                    return Promise.resolve({
                        data: {ok: true, animal_id: opts.facts.animal_id, ark_day: ARK_DAY, trust, recent: {orders_today: 0, refusals_today: 0}, orders: []},
                        error: null
                    });
                case "voyage_animal_order_put_v1":
                    return Promise.resolve({
                        data: {ok: true, id: "1", replay: false, layer: "scene", decision: args.p_decision, effective_ark_day: ARK_DAY, status: "pending", engine_on: false},
                        error: null
                    });
                case "apply_animal_order_trust_v1":
                    return Promise.resolve({data: {ok: true, applied: 0}, error: null});
                default:
                    return Promise.resolve({data: null, error: {message: `Could not find the function public.${name}`}});
            }
        }
    };
    return {admin, calls};
}

function selfFacts(over: {zone: string; id?: string; group?: number}) {
    return {
        enabled: true,
        aboard: true,
        animal_id: over.id ?? "aaaaaaaa-0000-4000-8000-000000000001",
        species: "Animal",
        kind_species_profile_id: "bbbbbbbb-0000-4000-8000-000000000001",
        status: "alive",
        aboard_since: "2026-12-01T09:00:00Z",
        hearts: 3,
        revives: 0,
        age: {ark_days: 30, stage: "adult"},
        activity: "diurnal",
        place: {island: "wild", zone: over.zone, region: "x", kept: false},
        state: {
            hunger: "fed",
            health: "well",
            season: "active",
            young_recent: 0,
            eggs_waiting: 0,
            safety: "calm",
            hunters_here: [],
            hunter_kinds_here: 0,
            caught_here_lately: 0,
            hunting_has_started: false
        },
        family: {young: 0, living_young: 0},
        kind: {aboard: 5, near_me: 3},
        history: {entries: [], more: 0, not_recorded: []},
        needs2: {social: "with_kin", energy: "fresh"},
        predators_near: [],
        group_n: over.group ?? 0
    };
}

function modelAnswer(read: Record<string, unknown>): Response {
    return new Response(JSON.stringify({
        id: "msg_1", type: "message", role: "assistant", model: "claude-haiku-5-5",
        content: [{type: "text", text: JSON.stringify({kind: "chat", safety: false, app: false, depth: "light", open_to_action: false, sensitive: false, ...read})}],
        stop_reason: "end_turn", stop_sequence: null, usage: {input_tokens: 1100, output_tokens: 70}
    }), {status: 200, headers: {"Content-Type": "application/json"}});
}

function resetCaches() {
    resetOrdersGateCache();
    resetArkKinFlagCache();
    resetArkSelfFlagCache();
    resetBondFlagCache();
    resetBondEngineCache();
    resetOrderSlugCache();
}

/**
 * One turn the way the route runs it. `befriend` is what the chat offers (the route's gate): absent means the gate was never asked
 * (a route that does not carry it), false means it answered no. Both are the same turn.
 */
async function turn(params: {
    slug: string;
    message: string;
    order: Record<string, unknown> | null;
    facts: Record<string, unknown>;
    requestId?: string;
    noRead?: boolean;
    befriend?: boolean;
}) {
    resetCaches();
    const {admin, calls} = fakeDb({facts: params.facts});
    const vocabulary = vocabularyOf(params.slug, params.befriend === undefined ? undefined : {befriend: params.befriend})!;
    let modelCalls = 0;
    let prompt = "";
    const fetchImpl = ((_url: unknown, init?: RequestInit) => {
        modelCalls++;
        prompt = JSON.parse(String(init?.body)).messages[0].content;
        return Promise.resolve(modelAnswer({...(params.order ? {order: params.order} : {})}));
    }) as typeof fetch;
    const read = params.noRead
        ? null
        : await requestAskTurnRead({
            key: "k",
            model: "claude-haiku-5-5",
            input: {...orderIdentityInputs.plain, message: params.message, order: orderAskFor(vocabulary)!},
            fetchImpl
        });
    const chatRead: ArkChatRead = read ? {...(read.ark ? {ark: true as const} : {}), safety: read.safety, ...(read.order ? {order: read.order} : {}), depth: read.depth ?? null} : null;
    const gate = ordersAllowed(admin, USER);
    const t = {userId: USER, speciesProfileId: "k", captureId: CAPTURE, greeting: false, call: false};
    const reads = startArkChatReads(admin, t, Promise.resolve(chatRead), gate);
    const result = await arkChatPromptLines(admin, reads, {
        ...t,
        speaks: false,
        focusSensitive: false,
        read: chatRead,
        now: NOW,
        visuals: ["rich", "intent"],
        orders: {
            vocabulary,
            message: params.message,
            language: null,
            names: ["Luna", "Animal"],
            requestId: params.requestId ?? "req-1",
            ...(params.befriend ? {befriend: true} : {})
        }
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    resetCaches();
    return {result, calls, modelCalls, prompt};
}

/** The JSON the `ark_order` line carries. */
function orderData(lines: string[]): Record<string, unknown> {
    const line = lines.find((entry) => entry.startsWith("ark_order — "));
    assert.ok(line, "an ark_order line");
    const start = line.indexOf("{");
    const end = line.indexOf("}. Say it");
    return JSON.parse(line.slice(start, end + 1));
}

// ---------------------------------------------------------------------------------------------------------------------

const BEFRIEND = {act: "befriend", verb: "go say hello to", target: "wildebeest", tone: "kind"};

test("the read is told `befriend` only when the chat offers it; the prompt is otherwise the same, byte for byte", async () => {
    const zebra = selfFacts({zone: "grassland", group: 5});
    const base = await turn({slug: "plains-zebra", message: "go say hello to the wildebeest", order: BEFRIEND, facts: zebra});
    const asFalse = await turn({slug: "plains-zebra", message: "go say hello to the wildebeest", order: BEFRIEND, facts: zebra, befriend: false});
    const on = await turn({slug: "plains-zebra", message: "go say hello to the wildebeest", order: BEFRIEND, facts: zebra, befriend: true});
    assert.equal(asFalse.prompt, base.prompt, "false is the default");
    assert.equal(base.prompt.includes("befriend"), false, "the act is not in the list off");
    assert.ok(on.prompt.includes("befriend (make friends with a kind)"), "on: the act, with its gloss");
    assert.equal(on.prompt.replace("befriend (make friends with a kind), ", "").replace(", befriend (make friends with a kind)", ""), base.prompt, "nothing else moved");
    assert.deepEqual([base.modelCalls, on.modelCalls], [1, 1], "one model call either way: the parse is inside the read");
    // The vocabulary the route builds with the gate is the app's: the same list off, one entry more on.
    const off = vocabularyOf("plains-zebra")!;
    assert.deepEqual(vocabularyOf("plains-zebra", {befriend: false})!.ids, off.ids);
    assert.deepEqual(vocabularyOf("plains-zebra", {befriend: true})!.ids.filter((id) => !off.ids.includes(id)), ["befriend"]);
    // And the question the read is asked is main's plus that one word, for every kind of input the read sees.
    for (const input of Object.values(orderIdentityInputs)) {
        const asked = buildAskKindVerdictPrompt({...input, order: orderAskFor(off)!});
        assert.equal(buildAskKindVerdictPrompt({...input, order: orderAskFor(vocabularyOf("plains-zebra", {befriend: false})!)!}), asked);
    }
});

test("on: 'go say hello to the wildebeest' to a plains zebra is judged by rules (no model), accepted as a walk the engine settles, written with its kind", async () => {
    const run = await turn({
        slug: "plains-zebra",
        message: "go say hello to the wildebeest",
        order: BEFRIEND,
        facts: selfFacts({zone: "grassland", group: 5}),
        befriend: true
    });
    const data = orderData(run.result.lines);
    assert.ok(["accept", "own_way", "refuse"].includes(String(data.decision)), String(data.decision));
    const put = run.calls.find((c) => c.name === "voyage_animal_order_put_v1")!;
    assert.equal(put.args.p_act, "befriend");
    assert.equal((put.args.p_params as Record<string, unknown>).target_kind, "blue-wildebeest");
    if (put.args.p_decision === "accept") {
        const plan = put.args.p_plan as Record<string, unknown>;
        assert.deepEqual([plan.kind, plan.act, plan.engine, plan.target], ["goto", "befriend", true, "blue-wildebeest"]);
        // it goes and says hello; whether they become friends is the other animal's to say (no promise in its mouth)
        assert.equal((data.you_will as Record<string, unknown>).the_other_animal_decides_if_you_become_friends, true);
        assert.equal((data.you_will as Record<string, unknown>).toward, "blue-wildebeest");
    }
    assert.equal(run.modelCalls, 1, "the judge and the write called no model");
    assert.equal(run.result.orderNotes.order_act, "befriend");
    // across animals: a herd animal mostly goes
    let accepted = 0;
    for (let i = 0; i < 20; i++) {
        const r = await turn({
            slug: "plains-zebra",
            message: "make friends with the wildebeest",
            order: {act: "befriend", verb: "make friends with", target: "wildebeest", tone: "kind"},
            facts: selfFacts({zone: "grassland", group: 5, id: `aaaaaaaa-0000-4000-8000-0000000001${String(i).padStart(2, "0")}`}),
            befriend: true,
            requestId: `req-${i}`
        });
        if (orderData(r.result.lines).decision === "accept") accepted++;
    }
    assert.ok(accepted >= 14, `most herd animals go: ${accepted}/20`);
});

test("on: a zebra asked to befriend a lion refuses (it eats its kind), says why, and the refusal is stored; never an engine order", async () => {
    const run = await turn({
        slug: "plains-zebra",
        message: "go make friends with the lion",
        order: {act: "befriend", verb: "go make friends with", target: "lion", tone: "kind"},
        facts: selfFacts({zone: "grassland", group: 5}),
        befriend: true
    });
    const data = orderData(run.result.lines);
    assert.equal(data.decision, "refuse");
    assert.deepEqual((data.why as string[]).slice(0, 2), ["judged_dangerous", "eats_me"]);
    assert.equal(data.you_will, undefined);
    const put = run.calls.find((c) => c.name === "voyage_animal_order_put_v1")!;
    assert.deepEqual([put.args.p_act, put.args.p_decision], ["befriend", "refuse"]);
});

test("off: the same model answer is not an order the animal has (the read was never told the act): honestly cannot, nothing written as befriend", async () => {
    const run = await turn({
        slug: "plains-zebra",
        message: "go say hello to the wildebeest",
        order: BEFRIEND,
        facts: selfFacts({zone: "grassland", group: 5})
    });
    const data = orderData(run.result.lines);
    assert.equal(data.decision, "cannot");
    const put = run.calls.find((c) => c.name === "voyage_animal_order_put_v1")!;
    assert.notEqual(put.args.p_act, "befriend");
    assert.equal(run.result.orderNotes.order_act, "other");
});

test("no read made (the words alone): a hello is `approach` until the chat offers `befriend`, then it is the act; never confident, so the read still runs when asked", async () => {
    const words = (befriend: boolean) => preParseOrder("go say hello to the wildebeest", {
        names: ["Luna"], knownKind: isKindName, vocabulary: vocabularyOf("plains-zebra", {befriend}), befriend
    });
    assert.equal(words(false)?.order.act, "approach");
    assert.equal(words(true)?.order.act, "befriend");
    assert.equal(words(true)?.confident, false, "a hello to another animal is never read by words alone as a plain imperative");
    // The pre-parse in the turn: with the gate on the order is the act; off it is `approach`, as it was.
    const on = await turn({slug: "plains-zebra", message: "go say hello to the wildebeest", order: null, facts: selfFacts({zone: "grassland", group: 5}), noRead: true, befriend: true});
    assert.equal(on.result.orderNotes.order_act, "befriend");
    assert.equal(on.modelCalls, 0);
    const off = await turn({slug: "plains-zebra", message: "go say hello to the wildebeest", order: null, facts: selfFacts({zone: "grassland", group: 5}), noRead: true});
    assert.notEqual(off.result.orderNotes.order_act, "befriend");
    assert.equal(off.result.orderNotes.order_act, "approach");
});

test("the vocabulary the route builds carries the gate's answer, and a failure of the gate is no", async () => {
    resetOrderSlugCache();
    const admin = {
        from: () => ({select: () => ({eq: () => ({maybeSingle: () => Promise.resolve({data: {model_slug: "plains-zebra"}})})})})
    };
    const off = await orderVocabularyFor(admin, "id-1", "plains-zebra");
    const asFalse = await orderVocabularyFor(admin, "id-1", "plains-zebra", {befriend: false});
    const on = await orderVocabularyFor(admin, "id-1", "plains-zebra", {befriend: true});
    assert.deepEqual(asFalse?.ids, off?.ids);
    assert.equal(off?.line.includes("befriend"), false);
    assert.ok(on?.line.includes("befriend (make friends with a kind)"));
    assert.equal(await loadOrderSpeciesSlug(admin, "id-1", null), "plains-zebra");
    resetOrderSlugCache();
});

test("the stream route carries the gate: asked only where Orders are, cached by the module, and it changes only the vocabulary and the words' parse", () => {
    const route = readFileSync("src/app/api/ask/stream/route.ts", "utf8");
    assert.ok(route.includes('import {type BefriendAdmin, befriendOffered} from "@/lib/ask-animaldex/ark-orders/befriend";'));
    assert.ok(route.includes("const befriendGate: Promise<boolean> | null = ordersGate && service"));
    assert.ok(route.includes("ordersGate.then((on) => (on ? befriendOffered(service as unknown as BefriendAdmin) : false), () => false)"));
    // (@mention orders, 2026-12-19: the mention tags the database answered for join the vocabulary's inputs, and `follow` its acts.)
    // (ARK-AWARE, 2026-12-19: the lines about the animals on their screen join them too: `follow` is among the acts then.)
    assert.ok(route.includes("Promise.all([ordersGate, speciesIdPending, befriendGate ?? Promise.resolve(false), orderMentionTagsPending, awareLinesPending])"));
    assert.ok(route.includes("orderVocabularyFor(service as unknown as OrderSlugAdmin, speciesId, verdictSpecies.slug, {befriend: befriend === true, ...(tags.length > 0 || awareLines.length > 0 ? {mentions: true} : {})})"));
    assert.ok(route.includes("...(orderBefriend ? {befriend: true} : {})"));
    // The quick read (a plain imperative skips the turn read) is the app's: its words only, no `befriend`, never confident for a hello.
    assert.ok(route.includes("preParseOrder(question, {language: askLanguageName(body.locale), knownKind: isKindName})"));
    // The gate module is the app's (a sync, never edited here) and reads the flag and the two engine keys.
    const gate = readFileSync("src/lib/ask-animaldex/ark-orders/befriend.ts", "utf8");
    assert.ok(gate.includes('"ark_befriend"') && gate.includes('["ties", "befriend"]'));
});

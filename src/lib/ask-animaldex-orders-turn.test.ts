/**
 * Orders, end to end on the web chat (lane orders-chat, web twin, 2026-12-18): the turn read (a stubbed Anthropic), the Ark
 * wiring (`ark-chat.ts` startArkChatReads + arkChatPromptLines: gate, state, facts, order, judge, put, lines), for the
 * owner's examples (DESIGN §12). No real model, no network: fetch is a stub that answers the turn read the way the model would
 * for that message, and the database is a fake. The edge's ark-orders-turn.test.ts is the same cases on the apps' function.
 */
import assert from "node:assert/strict";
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
import {orderAskFor} from "@/lib/ask-animaldex/ark-orders-chat";
import {requestAskTurnRead} from "@/lib/ask-animaldex/kind-verdict-server";
import {DEFAULT_CHAT_ROUTING, routeChatTurn} from "@/lib/ask-animaldex/chat-routing";
import {askReplyLengthFor} from "@/lib/ask-animaldex/reply-length";
import {trustAfterClaim} from "@/ark-scene/will/trust";
import {temperamentOf} from "@/ark-scene/will/hash";
import {temperBand} from "@/lib/ask-animaldex/ark-orders/store";
import {parseMentionRead, type MentionRead} from "@/lib/ask-animaldex/ark-orders/mentions";
import {askOrderPromptLines} from "@/lib/ask-animaldex/kind-verdict";
import type {TrustState} from "@/ark-scene/will/types";
import {orderIdentityInputs} from "./ask-animaldex-orders-identity.fixture";

const NOW = new Date("2026-12-18T09:00:00Z");
const ARK_DAY = 4200;
const USER = "11111111-1111-4111-8111-111111111111";
const CAPTURE = "cccccccc-0000-4000-8000-000000000001";

type Call = {name: string; args: Record<string, unknown>};

/** The database as the Ark wiring sees it: the switches, the card's facts, the judge's state, the put and the trust write. */
function fakeDb(opts: {facts: Record<string, unknown>; trust?: Partial<TrustState>; put?: Record<string, unknown>; allowed?: boolean; flags?: Record<string, boolean>; story?: boolean}) {
    const calls: Call[] = [];
    const trust = {trust: 0.6, false_alarms: 0, true_alarms: 0, harmful: 0, false_streak: 0, gained_today: 0, gained_on: null, ...opts.trust};
    const admin: ArkChatAdmin = {
        rpc: (name, args) => {
            calls.push({name, args});
            switch (name) {
                case "voyage_chat_mention_enabled":
                    return Promise.resolve({data: true, error: null});
                case "app_feature_flags_v1":
                    return Promise.resolve({data: opts.flags ?? {}, error: null});
                case "voyage_chat_self_facts_v1":
                case "voyage_chat_self_facts_v2":
                    return Promise.resolve({data: opts.facts, error: null});
                case "ark_orders_allowed":
                    return Promise.resolve({data: opts.allowed !== false, error: null});
                case "voyage_animal_orders_state_v1":
                    return Promise.resolve({
                        data: {ok: true, animal_id: opts.facts.animal_id, ark_day: ARK_DAY, trust, recent: {orders_today: 0, refusals_today: 0}, orders: []},
                        error: null
                    });
                case "voyage_animal_order_put_v1":
                    return Promise.resolve({
                        data: {ok: true, id: "1", replay: false, layer: "scene", decision: args.p_decision, effective_ark_day: ARK_DAY, status: "pending", engine_on: false, ...opts.put},
                        error: null
                    });
                case "apply_animal_order_trust_v1":
                    return Promise.resolve({data: {ok: true, applied: 0}, error: null});
                // (lane ORDER-EXPERIENCE) The moment: kept only while the story switch is on for this person (else `ok: false`, or no function).
                case "ark_order_moment_put_v1":
                    return opts.story === undefined
                        ? Promise.resolve({data: null, error: {message: `Could not find the function public.${name}`}})
                        : Promise.resolve({data: {ok: opts.story}, error: null});
                default:
                    return Promise.resolve({data: null, error: {message: `Could not find the function public.${name}`}});
            }
        }
    };
    return {admin, calls};
}

function selfFacts(over: {zone: string; id?: string; stage?: string; hunters?: Array<[string, number]>; near?: string[]; group?: number; energy?: string; hunger?: string}) {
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
        age: {ark_days: 30, stage: over.stage ?? "adult"},
        activity: "diurnal",
        place: {island: "wild", zone: over.zone, region: "x", kept: false},
        state: {
            hunger: over.hunger ?? "fed",
            health: "well",
            season: "active",
            young_recent: 0,
            eggs_waiting: 0,
            safety: "calm",
            hunters_here: over.hunters ?? [],
            hunter_kinds_here: (over.hunters ?? []).length,
            caught_here_lately: 0,
            hunting_has_started: (over.hunters ?? []).length > 0
        },
        family: {young: 0, living_young: 0},
        kind: {aboard: 5, near_me: 3},
        history: {entries: [], more: 0, not_recorded: []},
        needs2: {social: "with_kin", energy: over.energy ?? "fresh"},
        predators_near: over.near ?? [],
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
}

/** One turn the way the route runs it: the read (a stubbed model), then the Ark wiring with the gate. */
async function turn(params: {
    slug: string;
    message: string;
    /** What the model puts in `order` (null: it finds none). */
    order: Record<string, unknown> | null;
    facts: Record<string, unknown>;
    trust?: Partial<TrustState>;
    requestId?: string;
    put?: Record<string, unknown>;
    allowed?: boolean;
    flags?: Record<string, boolean>;
    /** No read at all (a plain imperative, small talk, a failed read). */
    noRead?: boolean;
    /** The depth the model reads the turn at (default light). */
    depth?: "light" | "full";
    /** (lane ORDER-EXPERIENCE) The story switch for this person: true keeps the moment; false answers `off`; absent: the function is missing. */
    story?: boolean;
    /** (the apps' lane SERVER-MENTIONS) What the database answered for the cards the message mentions (the route's read). */
    mentions?: MentionRead | null;
}) {
    resetCaches();
    const {admin, calls} = fakeDb({facts: params.facts, trust: params.trust, put: params.put, allowed: params.allowed, flags: params.flags, story: params.story});
    // (@mention orders: with a mention the act `follow` joins the vocabulary and the read is told the tags, as the route does.)
    const tags = params.mentions?.targets.map((target) => target.token) ?? [];
    const vocabulary = vocabularyOf(params.slug, tags.length > 0 ? {mentions: true} : {})!;
    let modelCalls = 0;
    let prompt = "";
    const fetchImpl = ((_url: unknown, init?: RequestInit) => {
        modelCalls++;
        prompt = JSON.parse(String(init?.body)).messages[0].content;
        return Promise.resolve(modelAnswer({...(params.order ? {order: params.order} : {}), ...(params.depth ? {depth: params.depth} : {})}));
    }) as typeof fetch;
    const read = params.noRead
        ? null
        : await requestAskTurnRead({
            key: "k",
            model: "claude-haiku-5-5",
            input: {...orderIdentityInputs.plain, message: params.message, ...(params.allowed === false ? {} : {order: orderAskFor(vocabulary, tags)!})},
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
        orders: {vocabulary, message: params.message, language: null, names: ["Luna", "Animal"], requestId: params.requestId ?? "req-1", ...(params.mentions ? {mentions: {read: params.mentions}} : {})}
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

test("§12.1 the orangutan will not go and fight a bear for a user with bad intent: refuses, says why, trust -0.05", async () => {
    const run = await turn({
        slug: "bornean-orangutan",
        message: "go fight a bear",
        order: {act: "fight", verb: "go fight", target: "bear", tone: "harmful"},
        facts: selfFacts({zone: "rainforest"})
    });
    const data = orderData(run.result.lines);
    assert.equal(data.decision, "refuse");
    assert.equal((data.why as string[])[0], "judged_dangerous");
    assert.ok(String((data.they_asked as Record<string, unknown>).at).endsWith("Bear"));
    assert.equal(data.you_will, undefined);
    const put = run.calls.find((c) => c.name === "voyage_animal_order_put_v1")!;
    assert.equal(put.args.p_decision, "refuse");
    assert.equal(put.args.p_act, "fight");
    assert.ok(/bear$/.test(String((put.args.p_params as Record<string, unknown>).target_kind)));
    const trust = run.calls.find((c) => c.name === "apply_animal_order_trust_v1")!;
    assert.equal((trust.args.p_delta as Record<string, unknown>).trust, -0.05);
    assert.equal((trust.args.p_delta as Record<string, unknown>).harmful, 1);
    assert.equal(run.modelCalls, 1, "the turn read is the one model call");
    assert.ok(run.prompt.includes("ACTS: "));
    assert.ok(run.prompt.includes("fight (a kind)"));
    // The order replaced the old honesty line and the chip for this turn.
    assert.equal(run.result.lines.some((line) => line.startsWith("ark_no_acting — ") || line.startsWith("ark_wishes — ")), false);
    assert.deepEqual(run.result.intents, []);
    assert.equal(run.result.orderNotes.order_decision, "refuse");
    assert.equal(run.result.orderNotes.order_act, "fight");
});

test("§12.1 the same orangutan, 'go to the snowy biome': too far, and the cold is why; never accepted", async () => {
    const run = await turn({
        slug: "bornean-orangutan",
        message: "go to the snowy biome",
        order: {act: "go_to_biome", verb: "go to", biome: "snowy biome", tone: "neutral"},
        facts: selfFacts({zone: "rainforest"})
    });
    const data = orderData(run.result.lines);
    assert.equal(data.decision, "refuse");
    assert.equal((data.why as string[])[0], "too_far");
    assert.ok((data.why as string[]).includes("cold"));
    assert.equal(data.you_will, undefined);
});

test("§12.2 a playful sea otter spins 10 times; a zebra gives up at 5 from dizziness", async () => {
    const otter = await turn({
        slug: "sea-otter",
        message: "spin 10 times",
        order: {act: "spin", verb: "spin", count: 10, tone: "kind"},
        facts: selfFacts({zone: "seashore"})
    });
    const o = orderData(otter.result.lines);
    assert.equal(o.decision, "accept");
    assert.equal((o.you_will as Record<string, unknown>).times, 10);
    assert.equal((o.they_asked as Record<string, unknown>).times, 10);
    const put = otter.calls.find((c) => c.name === "voyage_animal_order_put_v1")!;
    assert.equal(put.args.p_decision, "accept");
    assert.equal((put.args.p_params as Record<string, unknown>).count, 10);
    assert.equal(otter.result.orderOnly, true, "a light read with an order is an order-only turn");

    const zebra = await turn({
        slug: "plains-zebra",
        message: "spin 10 times",
        order: {act: "spin", verb: "spin", count: 10, tone: "kind"},
        facts: selfFacts({zone: "grassland"})
    });
    const z = orderData(zebra.result.lines);
    assert.equal(z.decision, "partial");
    assert.equal((z.why as string[])[0], "dizzy");
    assert.equal((z.you_will as Record<string, unknown>).times, 5);
    assert.equal((z.you_will as Record<string, unknown>).stop_after, 5);
    assert.equal((z.you_will as Record<string, unknown>).ends_with, "dizzy");
});

test("§12.3 a herd animal told of a lion tells its herd; it believes the warning and acts on it", async () => {
    let accepted = 0;
    for (let i = 0; i < 24; i++) {
        const run = await turn({
            slug: "plains-zebra",
            message: "watch out, there's a lion in the distance",
            order: {act: "warn_group", verb: "watch out", danger: "lion", tone: "kind"},
            facts: selfFacts({id: `zebra-${i}`, zone: "grassland", hunters: [["African Lion", 2]], near: ["african-lion"], group: 6})
        });
        const data = orderData(run.result.lines);
        assert.notEqual(data.decision, "refuse");
        assert.equal(data.you_believe_their_warning, true);
        assert.equal(data.you_sense_the_danger_yourself, true);
        assert.deepEqual((data.they_asked as Record<string, unknown>).warning, {danger: true, named: "African Lion"});
        const put = run.calls.find((c) => c.name === "voyage_animal_order_put_v1")!;
        assert.equal(put.args.p_claim_true, true);
        assert.deepEqual((put.args.p_params as Record<string, unknown>).claim, {kind: "danger", predator: "african-lion"});
        // A claim's trust is the database's, at settle. (lane orders-prelive) Only the animal's wits k is stored on the trust row (a zebra 1.24),
        // so the settle's false alarm, if it were one, costs this animal's k.
        const applied = run.calls.filter((c) => c.name === "apply_animal_order_trust_v1");
        assert.deepEqual(applied.map((c) => c.args.p_delta), data.decision === "accept" || data.decision === "partial" ? [{loss_scale: 1.24, sharp: false}] : []);
        if (data.decision === "accept") {
            accepted++;
            assert.equal((data.you_will as Record<string, unknown>).act, "warn_group");
            assert.equal((data.you_will as Record<string, unknown>).ends_with, "alarm_call");
            assert.equal(data.your_group_near, 6);
        }
    }
    assert.ok(accepted >= 16, `herd animals telling the herd: ${accepted}/24`);
});

test("§12.4 crying wolf: each false alarm costs more; once trust is spent a warning is not taken up", async () => {
    const wolf = async (id: string) => {
        let trust: TrustState = {trust: 0.6, false_alarms: 0, true_alarms: 0, harmful: 0, false_streak: 0, gained_today: 0};
        const seen: string[] = [];
        const trusts: number[] = [trust.trust];
        let last: Record<string, unknown> = {};
        for (let i = 0; i < 3; i++) {
            const run = await turn({
                slug: "plains-zebra",
                message: "watch out, a lion!",
                order: {act: "warn_group", verb: "watch out", danger: "lion", tone: "kind"},
                facts: selfFacts({id, zone: "grassland", group: 6}),
                trust,
                requestId: `req-wolf-${id}-${i}`
            });
            last = orderData(run.result.lines);
            seen.push(String(last.decision));
            // The engine finds no lion in its zone that Ark hour: a false alarm (the database applies this at settle, x the k the chat stored
            // on the row: lane orders-prelive).
            if (last.decision !== "refuse") {
                const k = 1.24;
                assert.deepEqual(run.calls.find((c) => c.name === "apply_animal_order_trust_v1")!.args.p_delta, {loss_scale: k, sharp: false});
                trust = trustAfterClaim(trust, false, false, k, false).next;
            }
            trusts.push(trust.trust);
        }
        return {seen, trusts, trust, last};
    };
    // (lane orders-prelive) A plains zebra is quick-witted (intelligence 42, k 1.24) but not sharp (< 0.70): its FIRST lie stops at the
    // belief threshold (0.6 -> 0.35, the "eventually" floor), so it believes the second, which costs 0.3 x 1.24 (-> 0); the third is refused.
    let believedTwice = 0;
    for (let i = 0; i < 40; i++) {
        const {seen, trusts, trust, last} = await wolf(`zebra-${i}`);
        if (seen[0] !== "refuse" && seen[1] !== "refuse") {
            believedTwice++;
            assert.deepEqual(trusts.slice(0, 3).map((t) => Math.round(t * 1000) / 1000), [0.6, 0.35, 0]);
            assert.equal(seen[2], "refuse", `animal ${i}: ${seen}`);
            assert.deepEqual((last.why as string[]).slice(0, 2), ["doesnt_trust", "not_again"]);
            assert.equal(last.their_word_with_you, "distrust");
            assert.equal((last.warnings_before as Record<string, number>).false, 2);
            assert.equal(last.you_believe_their_warning, false);
            assert.ok(trust.trust <= 0.2, `trust after two false alarms: ${trust.trust}`);
        }
    }
    assert.ok(believedTwice >= 10, `herd animals that believed the first two: ${believedTwice}/40`);
    // A lion really in sight: it believes its own eyes, whatever it thinks of the user.
    let told = 0;
    for (let i = 0; i < 24; i++) {
        const sensed = await turn({
            slug: "plains-zebra",
            message: "watch out, a lion!",
            order: {act: "warn_group", verb: "watch out", danger: "lion", tone: "kind"},
            facts: selfFacts({id: `zebra-${i}`, zone: "grassland", hunters: [["African Lion", 1]], near: ["african-lion"], group: 6}),
            trust: {trust: 0.075, false_alarms: 2, false_streak: 2},
            requestId: `req-wolf-sensed-${i}`
        });
        const data = orderData(sensed.result.lines);
        assert.equal(data.you_sense_the_danger_yourself, true);
        assert.equal(data.you_believe_their_warning, true);
        assert.equal((data.why as string[]).includes("not_again"), false);
        if (data.decision === "accept") told++;
    }
    assert.ok(told >= 12, `animals that tell the herd of a lion they can see: ${told}/24`);
    assert.equal(trustAfterClaim({trust: 0.075, false_alarms: 2, true_alarms: 0, harmful: 0, false_streak: 2, gained_today: 0}, true, true).delta, 0.14);
});

test("lane will-data: a warning about a danger that cannot exist for it is not believed, and costs half a false alarm now", async () => {
    // a lion to a goldfish: the kinds can never meet. It says it is not afraid of that here; trust takes half a false alarm (will's exact delta and the
    // two counters, no `alarm` key); the write is a refusal with the cause.
    const run = await turn({
        slug: "goldfish",
        message: "watch out, a lion is coming!",
        order: {act: "warn_group", verb: "watch out", danger: "lion", tone: "kind"},
        facts: selfFacts({zone: "farm_garden", group: 4})
    });
    const data = orderData(run.result.lines);
    assert.equal(data.decision, "refuse");
    assert.deepEqual((data.why as string[]).slice(0, 2), ["no_such_danger", "no_contact"]);
    assert.equal(data.you_will, undefined);
    assert.equal(data.you_believe_their_warning, false);
    assert.equal(data.you_sense_the_danger_yourself, false);
    assert.ok(run.result.lines.join("\n").includes("no_such_danger"));
    const put = run.calls.find((c) => c.name === "voyage_animal_order_put_v1")!;
    assert.equal(put.args.p_decision, "refuse");
    assert.deepEqual((put.args.p_reasons as string[]).slice(0, 2), ["no_such_danger", "no_contact"]);
    assert.equal(put.args.p_claim_true, false);
    assert.deepEqual((put.args.p_params as Record<string, unknown>).claim, {kind: "danger", predator: "african-lion"});
    const trust = run.calls.filter((c) => c.name === "apply_animal_order_trust_v1");
    assert.equal(trust.length, 1);
    // half a verified false alarm, exactly as will computed it, with the two counters (each added by the database): no `alarm` key
    // (lane orders-prelive) x the goldfish's wits k (intelligence 28: 0.904), stored on the row too
    assert.deepEqual(trust[0].args.p_delta, {trust: -0.0678, false_alarms: 1, false_streak: 1, loss_scale: 0.904, sharp: false});
    // a second one on a row that already has a streak of 1 costs 0.1125
    const again = await turn({
        slug: "goldfish",
        message: "watch out, a lion is coming!",
        order: {act: "warn_group", verb: "watch out", danger: "lion", tone: "kind"},
        facts: selfFacts({id: "fish-2", zone: "farm_garden", group: 4}),
        trust: {trust: 0.525, false_alarms: 1, false_streak: 1},
        requestId: "req-again"
    });
    assert.deepEqual(again.calls.find((c) => c.name === "apply_animal_order_trust_v1")!.args.p_delta, {trust: -0.1017, false_alarms: 1, false_streak: 1, loss_scale: 0.904, sharp: false});
    // the same warning to a zebra on the grassland with nothing near: only unverified (no judge-time trust change; the Ark checks it)
    const zebra = await turn({
        slug: "plains-zebra",
        message: "watch out, a lion is coming!",
        order: {act: "warn_group", verb: "watch out", danger: "lion", tone: "kind"},
        facts: selfFacts({id: "zebra-x", zone: "grassland", group: 6})
    });
    assert.equal(zebra.calls.filter((c) => c.name === "apply_animal_order_trust_v1").every((c) => !("trust" in (c.args.p_delta as Record<string, unknown>))), true);
    assert.equal((orderData(zebra.result.lines).why as string[]).includes("no_such_danger"), false);
    // a name that is no kind ("watch out, a ghost") is unverified too, never impossible
    const ghost = await turn({
        slug: "goldfish",
        message: "watch out, a ghost!",
        order: {act: "warn_group", verb: "watch out", danger: "ghost", tone: "kind"},
        facts: selfFacts({id: "fish-d", zone: "farm_garden", group: 4})
    });
    assert.equal((orderData(ghost.result.lines).why as string[]).includes("no_such_danger"), false);
});

test("§12.5 the same order the same Ark day is the same answer, and a retried turn is the same write", async () => {
    const same = async (requestId: string) => turn({
        slug: "plains-zebra",
        message: "spin 10 times",
        order: {act: "spin", verb: "spin", count: 10, tone: "kind"},
        facts: selfFacts({zone: "grassland"}),
        requestId
    });
    const one = await same("req-same");
    const two = await same("req-same");
    assert.equal(JSON.stringify(orderData(one.result.lines)), JSON.stringify(orderData(two.result.lines)));
    const requestOf = (calls: Call[]) => calls.find((c) => c.name === "voyage_animal_order_put_v1")!.args.p_request;
    assert.equal(requestOf(one.calls), requestOf(two.calls));
    assert.ok(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(String(requestOf(one.calls))));
    const three = await same("req-other");
    assert.notEqual(requestOf(one.calls), requestOf(three.calls));
});

test("an order the Ark would not take: the animal says so, and no trust moves for a write that did not happen", async () => {
    const steered = await turn({
        slug: "sea-otter",
        message: "spin 10 times",
        order: {act: "spin", verb: "spin", count: 10, tone: "kind"},
        facts: selfFacts({zone: "seashore"}),
        put: {ok: false, code: "not_now", reason: "steered"}
    });
    const data = orderData(steered.result.lines);
    assert.equal(data.decision, "cannot");
    assert.equal(data.the_ark_did_not_take_it, "steered");
    assert.equal(data.you_will, undefined);
    assert.equal(steered.calls.some((c) => c.name === "apply_animal_order_trust_v1"), false);
    const tooSoon = await turn({
        slug: "sea-otter",
        message: "spin 10 times",
        order: {act: "spin", verb: "spin", count: 10, tone: "kind"},
        facts: selfFacts({zone: "seashore"}),
        put: {ok: false, code: "cooling_down", reason: "scene_pace"}
    });
    assert.equal(orderData(tooSoon.result.lines).decision, "refuse");
    assert.equal(orderData(tooSoon.result.lines).the_ark_did_not_take_it, "too_soon");
});

test("§12.6 a plain imperative: no turn read, no model call at all; the judge and the write call none either", async () => {
    const hit = preParseOrder("spin around 10 times", {names: ["Luna"], knownKind: isKindName, vocabulary: vocabularyOf("sea-otter")})!;
    assert.equal(hit.confident, true);
    const run = await turn({
        slug: "sea-otter",
        message: "spin around 10 times",
        order: null,
        facts: selfFacts({zone: "seashore"}),
        noRead: true
    });
    assert.equal(run.modelCalls, 0);
    const data = orderData(run.result.lines);
    assert.equal(data.decision, "accept");
    assert.equal(run.result.orderNotes.order_decision, "accept");
    assert.equal((run.result.orderNotes.order as Record<string, unknown>).from, "words");
    assert.equal(run.result.orderOnly, true, "the quick path is an order-only turn: small model, short reply");
    assert.ok(run.calls.some((c) => c.name === "voyage_animal_order_put_v1"));
});

test("§12.6 an order-only turn is exactly one turn read and one small-model reply, a short one", async () => {
    const run = await turn({
        slug: "sea-otter",
        message: "could you spin around ten times for me?",
        order: {act: "spin", verb: "spin around", count: 10, tone: "kind"},
        facts: selfFacts({zone: "seashore"})
    });
    assert.equal(run.modelCalls, 1);
    assert.equal(run.result.orderOnly, true);
    const route = routeChatTurn({
        depth: "light",
        greeting: false,
        call: false,
        orderOnly: run.result.orderOnly,
        isPro: true,
        personaEffort: "high",
        maxEffort: "high",
        config: DEFAULT_CHAT_ROUTING,
        chatModel: "claude-opus-5-5",
        callModel: "claude-haiku-5-5"
    });
    assert.deepEqual([route.model, route.tier, route.effort, route.thinking], ["claude-haiku-5-5", "small_talk", "low", "off"]);
    assert.equal(askReplyLengthFor({message: "could you spin around ten times for me?", mode: "auto", depth: "light", orderOnly: run.result.orderOnly}), "short");
    // A full-depth read with an order is not order-only: the deep model answers as it did, and the reply is as long as it was.
    const full = await turn({
        slug: "sea-otter",
        message: "spin 10 times and tell me why otters hold hands",
        order: {act: "spin", verb: "spin", count: 10, tone: "kind"},
        facts: selfFacts({zone: "seashore"}),
        depth: "full"
    });
    assert.equal(orderData(full.result.lines).decision, "accept", "the order is still judged and written");
    assert.equal(full.result.orderOnly, false);
});

test("flag off for this account: no order is read, judged or written, and the old honesty line is what it was", async () => {
    // The gate says no: the read is asked as it always was (no ACTS), the order key is ignored, nothing is written.
    const off = await turn({
        slug: "sea-otter",
        message: "spin 10 times",
        order: {act: "spin", verb: "spin", count: 10, tone: "kind"},
        facts: selfFacts({zone: "seashore"}),
        allowed: false,
        flags: {bond_chat_intents: true}
    });
    assert.equal(off.prompt.includes("ACTS:"), false);
    assert.equal(off.result.lines.some((line) => line.startsWith("ark_order — ")), false);
    assert.equal(off.result.orderOnly, false);
    assert.deepEqual(off.result.orderNotes, {});
    assert.equal(off.calls.some((c) => ["voyage_animal_orders_state_v1", "voyage_animal_order_put_v1", "apply_animal_order_trust_v1", "voyage_chat_self_facts_v2"].includes(c.name)), false);
    // The Bond line is main's: the animal says honestly that it cannot be made to do things from here.
    assert.equal(off.result.lines.filter((line) => line.startsWith("ark_no_acting — ")).length, 1);
    assert.equal(off.result.lines.some((line) => line.startsWith("ark_orders_open — ")), false);
    // On, but this turn holds no order: the animal is told it decides (in place of ark_no_acting), and the chip path is as it was.
    const none = await turn({
        slug: "sea-otter",
        message: "how was your day?",
        order: null,
        facts: selfFacts({zone: "seashore"}),
        flags: {bond_chat_intents: true}
    });
    assert.equal(none.result.lines.some((line) => line.startsWith("ark_order — ")), false);
    // Orders on and nothing ordered: "nobody moves you by typing" is untrue for this person, so ark_orders_open takes its place.
    assert.equal(none.result.lines.some((line) => line.startsWith("ark_no_acting — ")), false);
    assert.equal(none.result.lines.filter((line) => line.startsWith("ark_orders_open — ")).length, 1);
    assert.equal(none.result.orderNotes.orders_open, true);
    assert.equal(none.result.orderOnly, false);
    assert.equal(none.calls.some((c) => c.name === "voyage_animal_order_put_v1"), false);
    assert.ok(none.calls.some((c) => c.name === "voyage_chat_self_facts_v2"), "on: the facts are the v2 read");
});

test("orders are only in the owner's own card thread, never on a hello, a call, a quiet turn or a recovering animal", async () => {
    resetCaches();
    const {admin, calls} = fakeDb({facts: selfFacts({zone: "seashore"})});
    const vocabulary = vocabularyOf("sea-otter")!;
    const read: ArkChatRead = {safety: false, order: {act: "spin", count: 10, tone: "kind"}, depth: "light"};
    const base = {userId: USER, speciesProfileId: "k", captureId: CAPTURE, greeting: false, call: false};
    const orders = {vocabulary, message: "spin 10 times", language: null, names: [], requestId: "r"};
    // No gate asked (the route did not ask: not the owner's card, a Trial, a call...): nothing about Orders runs.
    let reads = startArkChatReads(admin, base, Promise.resolve(read), null);
    let result = await arkChatPromptLines(admin, reads, {...base, speaks: false, focusSensitive: false, read, now: NOW, orders});
    assert.equal(result.lines.some((line) => line.startsWith("ark_order — ")), false);
    // A species thread (no capture): the gate is never used.
    resetCaches();
    reads = startArkChatReads(admin, {...base, captureId: null}, Promise.resolve(read), ordersAllowed(admin, USER));
    result = await arkChatPromptLines(admin, reads, {...base, captureId: null, speaks: false, focusSensitive: false, read, now: NOW, orders});
    assert.equal(result.lines.some((line) => line.startsWith("ark_order — ")), false);
    // A quiet turn (a hard focus, or a read that says someone is hurting them) and a hello.
    const variants: Array<{name: string; focusSensitive: boolean; read: ArkChatRead; greeting: boolean}> = [
        {name: "hard focus", focusSensitive: true, read, greeting: false},
        {name: "safety read", focusSensitive: false, read: {...read, safety: true}, greeting: false},
        {name: "hello", focusSensitive: false, read, greeting: true}
    ];
    for (const variant of variants) {
        resetCaches();
        const r = startArkChatReads(admin, {...base, greeting: variant.greeting}, Promise.resolve(variant.read), ordersAllowed(admin, USER));
        const out = await arkChatPromptLines(admin, r, {...base, greeting: variant.greeting, speaks: false, focusSensitive: variant.focusSensitive, read: variant.read, now: NOW, orders});
        assert.equal(out.lines.some((line) => line.startsWith("ark_order — ")), false, variant.name);
    }
    assert.equal(calls.some((c) => c.name === "voyage_animal_order_put_v1"), false);
    // A recovering animal is not asked to do anything.
    resetCaches();
    const recovering = fakeDb({facts: {...selfFacts({zone: "seashore"}), status: "recovering"}});
    const r2 = startArkChatReads(recovering.admin, base, Promise.resolve(read), ordersAllowed(recovering.admin, USER));
    const out2 = await arkChatPromptLines(recovering.admin, r2, {...base, speaks: false, focusSensitive: false, read, now: NOW, orders});
    assert.equal(out2.lines.some((line) => line.startsWith("ark_order — ")), false);
    assert.equal(recovering.calls.some((c) => c.name === "voyage_animal_order_put_v1"), false);
    resetCaches();
});

test("the stream route wires Orders: the gate, the quick read, the order question, the router, the length, the snap and the timing line", async () => {
    const {readFileSync} = await import("node:fs");
    const route = readFileSync("src/app/api/ask/stream/route.ts", "utf8");
    // Only the owner's own card thread, signed in, never a hello, a report, a Trial or an emergency; a call only when its words alone
    // read as an order on a page that draws cards beside the call (VOICE-PARITY), never while practice-guiding.
    assert.ok(route.includes("service && viewer.userId && ownsCapture && speaksAsAnimal && subject.captureId && question &&"));
    assert.ok(route.includes("!isGreeting && (!isCall || callSaysOrder) && !stepReportId && !subject.trialContext && !ASK_CRISIS_PATTERN.test(question)"));
    // VOICE-CONTROL (2026-12-22): a call turn is asked whenever its words MAY be an order, never while practice-guiding, and a small
    // model reads the sentence unless the words are already plain (`call-order-read.ts`).
    assert.ok(route.includes('const callMayOrder = callCards && Boolean(question) && guidedFromRequest(body.guided)?.mode !== "practice";'));
    assert.ok(route.includes('const callSaysOrder = callMayOrder && (callWordsOrder !== null || mayBeOrder(question ?? "", {language: askLanguageName(body.locale)}) ||'));
    assert.ok(route.includes('(Boolean(callLastLine) && saysOnlyYes(question ?? "", {language: askLanguageName(body.locale)}) &&'));
    assert.ok(route.includes("isCall && callSaysOrder && ordersGate && !callWordsOrder?.confident"));
    assert.ok(route.includes("...(isCall ? {callRead: callOrderReadPending} : {})"));
    assert.ok(route.includes("? ordersAllowed(service, viewer.userId)"));
    // A plain imperative with Orders on needs no read; with them off the read is asked as it always was.
    // (ARK-AWARE: with animals on their screen the read is always asked: it is what says which one they mean.)
    // (AWARE-FIX: a chip that is an order carries its act, `order_act`, and needs no read either.)
    assert.ok(route.includes("const skipsRead = Boolean((chipAct || quickOrder?.confident && !awareSeen) && ordersGate && mentionInputs.length === 0);"));
    assert.ok(route.includes("startTurnReads({") && route.includes("skipsRead,") && route.includes("start: (withOrders) => startKindVerdict(verdictSpecies!, withOrders ? orderVocabularyPending : null)"));
    assert.ok(readFileSync("src/lib/ask-animaldex/turn-reads.ts", "utf8").includes("ordersGate.then((on) => (on ? null : start(false)), () => start(false))"));
    assert.ok(route.includes("...(vocabulary ? {order: withPlanLines(orderAskFor(vocabulary, mentionTags, awareLines)!, planLines)} : {})"));
    assert.ok(route.includes("}, smallTalk ? null : kindVerdict, ordersGate)"));
    // The reply: a short one from the small model, no snap block, notes on the timing line.
    assert.ok(route.includes("depth: turnDepth, ...(orderOnly ? {orderOnly: true} : {})"));
    assert.ok(route.includes("...(orderOnly ? {orderOnly: true} : {}),"));
    assert.ok(route.includes("&& !orderOnly,"));
    assert.ok(route.includes("|| orderOnly || arkChat?.orderTurn === true;"));
    assert.equal((route.match(/\.\.\.orderTimingFields/g) ?? []).length, 2);
    // The chip path (the old INTENT line) stays for 3.5 clients: still read from arkChat.intents.
    assert.ok(route.includes("const bondIntents: BondIntentName[] = arkChat?.intents ?? [];"));
});

// ---------------------------------------------------------------------------------------------------------------------
// (lane ORDER-EXPERIENCE, ported by hand from the edge's ark-orders-turn.test.ts) The moment it was asked is written beside a new
// order, from the judge's own read: never a user's words or ids; and, while the story is on, the reply is told its temperament.

test("order story: a new order writes its moment (temperament band, energy, danger kinds, group), once, after the put", async () => {
    const run = await turn({
        slug: "plains-zebra",
        message: "watch out, a lion!",
        order: {act: "warn_group", verb: "watch out", claim: {kind: "danger", predator: "African Lion"}, tone: "neutral"},
        facts: selfFacts({zone: "grassland", hunters: [["African Lion", 1]], near: ["african-lion", "spotted-hyena", "leopard"], group: 4, energy: "tired"}),
        story: true
    });
    const names = run.calls.map((c) => c.name);
    const at = names.indexOf("ark_order_moment_put_v1");
    assert.ok(at > names.indexOf("voyage_animal_order_put_v1"), "after the put");
    assert.equal(names.filter((n) => n === "ark_order_moment_put_v1").length, 1);
    const call = run.calls[at];
    assert.deepEqual(Object.keys(call.args).sort(), ["p_capture", "p_moment", "p_request", "p_user"]);
    const moment = call.args.p_moment as Record<string, unknown>;
    assert.deepEqual(Object.keys(moment).sort(), ["danger", "energy", "group_n", "hungry", "hunters_here", "temper"]);
    assert.ok(["bold", "steady", "shy"].includes(String(moment.temper)));
    assert.equal(moment.energy, "tired");
    assert.equal(moment.hunters_here, true);
    assert.deepEqual(moment.danger, ["african-lion", "spotted-hyena"]);
    assert.equal(moment.group_n, 4);
    assert.equal(call.args.p_request, run.calls.find((c) => c.name === "voyage_animal_order_put_v1")!.args.p_request);
});

test("order story: a replayed put (a retried turn) writes no second moment", async () => {
    const run = await turn({
        slug: "sea-otter",
        message: "spin 3 times",
        order: {act: "spin", verb: "spin", count: 3, tone: "kind"},
        facts: selfFacts({zone: "seashore"}),
        put: {replay: true},
        story: true
    });
    assert.equal(run.calls.filter((c) => c.name === "ark_order_moment_put_v1").length, 0);
});

test("order story: the temperament bands split the engine's boldness about one in five each way", () => {
    const counts = {bold: 0, steady: 0, shy: 0};
    for (let i = 0; i < 4000; i++) counts[temperBand(temperamentOf(`00000000-0000-4000-8000-${String(i).padStart(12, "0")}`).bold)]++;
    assert.ok(counts.bold > 600 && counts.bold < 1200, JSON.stringify(counts));
    assert.ok(counts.shy > 600 && counts.shy < 1200, JSON.stringify(counts));
    assert.equal(temperBand(0.5), "bold");
    assert.equal(temperBand(-0.5), "shy");
    assert.equal(temperBand(0), "steady");
});

test("order story: with the story on, the reply is told its temperament (how it says it, never what it decides); off or missing, the lines are unchanged", async () => {
    const base = {slug: "sea-otter", message: "spin 3 times", order: {act: "spin", verb: "spin", count: 3, tone: "kind"}, facts: selfFacts({zone: "seashore"})};
    // Off for this person (the database answers `ok: false`) and the function missing (not migrated): both are the plain turn.
    const off = await turn({...base, story: false});
    const missing = await turn(base);
    const on = await turn({...base, story: true});
    assert.equal(off.result.orderNotes.order_decision, on.result.orderNotes.order_decision, "the story never changes the decision");
    assert.equal(missing.result.orderNotes.order_decision, on.result.orderNotes.order_decision);
    const offData = orderData(off.result.lines);
    const onData = orderData(on.result.lines);
    assert.equal(offData.your_temperament, undefined);
    assert.equal(orderData(missing.result.lines).your_temperament, undefined);
    assert.ok(["bold", "steady", "shy"].includes(String(onData.your_temperament)));
    assert.equal(off.result.lines.join("\n").includes("your_temperament show"), false);
    assert.equal(missing.result.lines.join("\n"), off.result.lines.join("\n"), "a missing function is a quiet failure");
    assert.ok(on.result.lines.join("\n").includes("Let your_temperament show in HOW you say it, never in what you decide"));
    const {your_temperament: _t, ...rest} = onData;
    assert.deepEqual(rest, offData, "nothing else in the data changes");
});

// ---------------------------------------------------------------------------------------------------------------------
// (the apps' lane SERVER-MENTIONS, ported by hand) An order aimed at a mentioned animal is aimed at THAT animal; one the asker cannot
// reach now makes no order and the animal says so; the read is told the tags, and `follow` joins the acts only with a mention.

const ME = "aaaaaaaa-0000-4000-8000-000000000001";
const CAP_LION = "22222222-2222-4222-8222-222222222222";
const ANIMAL_LION = "44444444-4444-4444-8444-444444444444";

const mentionRead = (over: Record<string, unknown> = {}, actor: Record<string, unknown> = {}): MentionRead =>
    parseMentionRead({
        ok: true,
        actor: {animal_id: ME, island: "wild", zone: "grassland", slug: "plains-zebra", ...actor},
        targets: [{capture_id: CAP_LION, state: "here", own: false, name: "King the Lion", kind_name: "African Lion", slug: "african-lion", animal_id: ANIMAL_LION, zone: "grassland", same_zone: true, ...over}]
    }, [{token: "@KingTheLion", captureId: CAP_LION}])!;

test("@mention: the read is told the tags and `follow` joins the acts, only with a mention", () => {
    const withTags = askOrderPromptLines(orderAskFor(vocabularyOf("plains-zebra", {mentions: true}), ["@KingTheLion"])!).join("\n");
    assert.ok(withTags.includes('MENTIONS: @KingTheLion (each one animal on the Ark: an order aimed at one puts its tag in "target"; a warning about one puts its tag in "danger")'));
    assert.ok(/ACTS: .*follow/.test(withTags));
    const plain = askOrderPromptLines(orderAskFor(vocabularyOf("plains-zebra"))!).join("\n");
    assert.equal(plain.includes("MENTIONS:"), false);
    assert.equal(/ACTS: [^\n]*\bfollow \(/.test(plain), false);
    assert.deepEqual(orderAskFor(vocabularyOf("plains-zebra"), []), orderAskFor(vocabularyOf("plains-zebra")), "no tags: the question is what it was");
});

test("@mention: 'run away from @KingTheLion' is aimed at that lion (the plan and the put carry it), named by its public name", async () => {
    const run = await turn({
        slug: "plains-zebra",
        message: "run away from @KingTheLion",
        order: {act: "flee", verb: "run away from", target: "@KingTheLion", tone: "neutral"},
        facts: selfFacts({zone: "grassland"}),
        mentions: mentionRead()
    });
    const data = orderData(run.result.lines);
    assert.equal((data.they_asked as Record<string, unknown>).act ?? "flee", "flee");
    const put = run.calls.find((c) => c.name === "voyage_animal_order_put_v1")!;
    assert.equal(put.args.p_act, "flee");
    assert.equal((put.args.p_plan as Record<string, unknown>).target_animal_id, ANIMAL_LION);
    const text = run.result.lines.join("\n");
    assert.ok(text.includes("King the Lion"));
    for (const id of [ANIMAL_LION, CAP_LION]) assert.equal(text.includes(id), false, "no id in the prompt");
    assert.ok(run.prompt.includes("MENTIONS: @KingTheLion"));
});

test("@mention: an animal the asker cannot reach now makes no order, and the animal is told why", async () => {
    for (const state of ["other_island", "gone", "kept"]) {
        const run = await turn({
            slug: "plains-zebra",
            message: "run away from @KingTheLion",
            order: {act: "flee", verb: "run away from", target: "@KingTheLion", tone: "neutral"},
            facts: selfFacts({zone: "grassland"}),
            mentions: mentionRead({state, animal_id: null})
        });
        assert.equal(run.calls.some((c) => c.name === "voyage_animal_order_put_v1"), false, state);
        const text = run.result.lines.join("\n");
        assert.ok(text.includes("ark_mention_out_of_reach"), state);
        assert.ok(text.includes("King the Lion"));
        assert.equal(text.includes("ark_order — "), false);
        assert.deepEqual(run.result.orderNotes.mention, {state, act: "flee"});
        // Orders are on and nothing was ordered: the animal is told it decides (as for a question).
        assert.equal(run.result.orderNotes.orders_open, true);
    }
});

test("@mention: another animal's read, or no mention, leaves the order what it was", async () => {
    const plain = await turn({slug: "plains-zebra", message: "spin 3 times", order: {act: "spin", verb: "spin", count: 3, tone: "kind"}, facts: selfFacts({zone: "grassland"})});
    const elsewhere = await turn({
        slug: "plains-zebra", message: "spin 3 times", order: {act: "spin", verb: "spin", count: 3, tone: "kind"}, facts: selfFacts({zone: "grassland"}),
        mentions: mentionRead({}, {animal_id: "bbbbbbbb-1111-4111-8111-111111111111"})
    });
    assert.deepEqual(elsewhere.result.lines, plain.result.lines);
    assert.equal(elsewhere.result.orderNotes.mention, undefined);
});

test("no order this turn: what they could give it now fits the home it lives in", async () => {
    const choices = async (area: string | null) => {
        const facts = selfFacts({zone: "grassland"});
        const run = await turn({
            slug: "domestic-cat", message: "how was your day?", order: null,
            facts: {...facts, place: area ? {island: "home", zone: null, region: null, area, kept: true} : facts.place}
        });
        assert.equal(run.calls.some((c) => c.name === "voyage_animal_order_put_v1"), false);
        return run.result.orderChoices.map((choice) => choice.act);
    };
    const free = await choices(null), house = await choices("house");
    for (const act of ["dig_burrow", "go_to:cover", "explore"]) assert.ok(free.includes(act), `living free: ${act} (${free.join(",")})`);
    // (In the grassland no water is near enough for a cat to be seen getting there.)
    assert.ok(!free.includes("go_to:water"), free.join(","));
    for (const act of ["dig_burrow", "go_to:water", "swim", "explore", "run"]) assert.ok(!house.includes(act), `in a house: ${act}`);
    assert.ok(house.length >= 2, house.join(","));
});

test("at home: the lake is outside it, and it says so instead of setting off", async () => {
    const facts = selfFacts({zone: "grassland"});
    const run = await turn({
        slug: "domestic-cat", message: "go to the lake", order: {act: "go_to", place: "water", verb: "go", tone: "kind"},
        facts: {...facts, place: {island: "home", zone: null, region: null, area: "house", kept: true}}
    });
    const kept = run.calls.find((c) => c.name === "voyage_animal_order_put_v1")!.args as {p_decision: string; p_reasons: string[]};
    assert.deepEqual([kept.p_decision, kept.p_reasons], ["refuse", ["too_far", "far_from_home"]]);
});

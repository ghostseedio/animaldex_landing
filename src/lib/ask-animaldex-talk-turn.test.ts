/**
 * The new Talk in the website's chat (`talk-chat.ts`), replayed through the real route with a stand-in database and model (no network, no paid
 * call), as the apps' `talk-turn.test.ts` does it: a story told to the end counts once, a referral names up to two animals or a wild one, a
 * Trial is called a Trial, a call answers short first; and for a page that does not say "talk_two_kinds", somebody not let in, somebody
 * else's card and a reader without an account, the model is asked exactly what it was.
 */
import assert from "node:assert/strict";
import test, {beforeEach} from "node:test";

const shim = (name: string, exports: unknown) => {
    const id = require.resolve(name);
    require.cache[id] = {id, filename: id, loaded: true, exports} as unknown as NodeModule;
};
shim("server-only", {});
shim("next/headers", {cookies: () => ({getAll: () => [], get: () => undefined, set() {}}), headers: () => new Headers()});
shim("next/cache", {unstable_cache: (load: unknown) => load, revalidateTag() {}, revalidatePath() {}, unstable_noStore() {}});

process.env.SUPABASE_URL = "http://sb.test";
process.env.SUPABASE_ANON_KEY = "anon-key";
process.env.SUPABASE_SERVICE_ROLE_KEY = "service-key";
process.env.CLAUDE_API_KEY = "stub-key";
process.env.LLM_PROVIDER = "anthropic";
for (const name of ["GEMINI_API_KEY", "OPENAI_API_KEY", "CLAUDE_API_KEY_2", "ANTHROPIC_API_KEY", "ANIMAL_CHAT_PROVIDER", "NEXT_PUBLIC_SUPABASE_URL"]) delete process.env[name];

const OWNER = "a0000000-0000-4000-8000-0000000000a1";
const OTHER = "a0000000-0000-4000-8000-0000000000a2";
const CARD = "c0000000-0000-4000-8000-0000000000c1";
const CAT = "b0000000-0000-4000-8000-0000000000b2";
const HERON = "b0000000-0000-4000-8000-0000000000b9";
const REFERRAL = "e0000000-0000-4000-8000-0000000000e1";

type Seen = {kind: "model" | "read" | "json" | "rpc"; name: string; body: string};
let seen: Seen[] = [];
let reply = "";
let readAnswer = "";
let crisisAnswer = '{"risk":"none","category":null}';
let owner = OWNER;
let talkOn: unknown = true;
let done: string[] = [];
let settings: Record<string, unknown> = {};
let roster: unknown[] = [];
let told: unknown;
let flags: unknown = null;
let tester = false;
let focus: unknown = null;
let progress: unknown = null;
/** Rows of tables a test fills itself. */
let rowsOf: Record<string, unknown[]> = {};
/** How many characters the model sends at a time (0: all at once). */
let pieces = 0;
const PROBLEM = '{"kind":"problem","depth":"full","needs":"what to do","open_to_action":true}';
const CHAT = '{"kind":"chat","depth":"light"}';
const CATS = {species_profile_id: CAT, capture_id: "c0000000-0000-4000-8000-0000000000c2", animal: "Cat", nickname: "Momo", power: "Night Ears", lesson: "Listen before you move."};
/** The wolf the chats below are with: a kind the site's own catalogue has. */
const WOLF = "59f1a1a9-cf08-4418-9baf-b20ddd00ceb3";
const TOLD = {ok: true, awarded: 5, already: false, lesson: {done: 1, of: 5, next: "warmup"}};

const RPC: Record<string, (args: Record<string, unknown>) => unknown> = {
    take_animal_chat_turn_v2: (args) => ({
        allowed: true, remaining: 29, limit: 30, is_pro: false, resets_at: "2026-12-26T00:00:00Z",
        request_id: args.p_request_id, paid_with: "allowance", credit_cost: 1, credit_balance: 12
    }),
    animal_chat_settings_for: () => ({history_sync: true, suggest_steps: true, personalisation_enabled: true, ...settings}),
    take_animal_chat_greeting: () => true,
    animal_companion_state: () => ({focus, open_trial: null, your_trials_done: 0, recent_done: [], referral: null}),
    animal_companion_roster: () => roster,
    app_feature_flags_v1: () => flags,
    animal_chat_owner_progress: () => progress,
    talk_on_v1: () => talkOn,
    lesson_parts_v1: () => ({ok: true, parts: ["story", "warmup", "trial_1", "trial_2", "trial_3"].map((id) => ({id, done: done.includes(id)}))}),
    lesson_told_v1: () => told,
    talk_candidates_for_user: () => [
        {kind: "own", species_profile_id: CAT, animal: "Cat", power_name: "Night Ears", power_lesson: "Listen."},
        {kind: "wild", species_profile_id: HERON, animal: "Gray Heron", power_name: "Wetland Timing", power_lesson: "Wait for the ripple."}
    ],
    create_animal_referral: () => REFERRAL,
    set_animal_companion_trial: () => REFERRAL
};
/** (The cat's icon art is filed under "cat", its chat under "domestic-cat".) */
const SPECIES: Record<string, {normalized_identity_key: string; landing_page_slug: string; display_name: string}> = {
    [CAT]: {normalized_identity_key: "cat", landing_page_slug: "domestic-cat", display_name: "Domestic Cat"},
    [HERON]: {normalized_identity_key: "gray_heron", landing_page_slug: "gray-heron", display_name: "Gray Heron"}
};
const table = (name: string, query: URLSearchParams): unknown[] => {
    if (rowsOf[name]) return rowsOf[name];
    if (name === "profiles" && query.get("select") === "is_dev_tester") return [{is_dev_tester: tester}];
    if (name === "captures" && query.get("id") === `eq.${CARD}`) return [{user_id: owner, title: "Luna", captured_at: "2026-11-30T01:00:00Z"}];
    if (name === "species_profiles" && query.get("id")?.startsWith("in.")) {
        return Object.entries(SPECIES).filter(([id]) => query.get("id")!.includes(id)).map(([id, row]) => ({id, ...row}));
    }
    if (name === "species_catalog_v1" && query.get("offset") === "0") return Object.entries(SPECIES).map(([id, row]) => ({species_profile_id: id, ...row}));
    return [];
};

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {status, headers: {"Content-Type": "application/json"}});
function modelStream(text: string): Response {
    const parts = pieces > 0 ? text.match(new RegExp(`[\\s\\S]{1,${pieces}}`, "g")) ?? [text] : [text];
    const events: Array<Record<string, unknown>> = [
        {type: "message_start", message: {id: "m", type: "message", role: "assistant", model: "m", content: [], stop_reason: null, usage: {input_tokens: 1, output_tokens: 0}}},
        {type: "content_block_start", index: 0, content_block: {type: "text", text: ""}},
        ...parts.map((part) => ({type: "content_block_delta", index: 0, delta: {type: "text_delta", text: part}})),
        {type: "content_block_stop", index: 0},
        {type: "message_delta", delta: {stop_reason: "end_turn"}, usage: {output_tokens: 1}},
        {type: "message_stop"}
    ];
    return new Response(events.map((event) => `event: ${String(event.type)}\ndata: ${JSON.stringify(event)}\n\n`).join(""), {headers: {"Content-Type": "text/event-stream"}});
}

globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    const body = request.method === "GET" || request.method === "HEAD" ? "" : await request.text();
    if (url.hostname === "api.anthropic.com") {
        const sent = JSON.parse(body) as {stream?: boolean; model: string};
        const crisis = !sent.stream && body.includes("for an emergency");
        seen.push({kind: sent.stream ? "model" : crisis ? "json" : "read", name: sent.model, body});
        if (sent.stream) return modelStream(reply);
        return json({
            id: "m", type: "message", role: "assistant", model: sent.model, stop_reason: "end_turn",
            content: [{type: "text", text: crisis ? crisisAnswer : readAnswer}], usage: {input_tokens: 1, output_tokens: 1}
        });
    }
    if (url.hostname === "generativelanguage.googleapis.com") {
        const streamed = url.pathname.endsWith(":streamGenerateContent");
        const crisis = !streamed && body.includes("for an emergency");
        seen.push({kind: streamed ? "model" : crisis ? "json" : "read", name: url.pathname, body});
        const said = {
            candidates: [{content: {role: "model", parts: [{text: streamed ? reply : crisis ? crisisAnswer : readAnswer}]}, finishReason: "STOP"}],
            usageMetadata: {promptTokenCount: 1, candidatesTokenCount: 1}
        };
        return streamed ? new Response(`data: ${JSON.stringify(said)}\n\n`, {headers: {"Content-Type": "text/event-stream"}}) : json(said);
    }
    assert.equal(url.hostname, "sb.test", `no other host: ${request.url}`);
    if (url.pathname.startsWith("/auth/")) return json({id: OWNER, aud: "authenticated", role: "authenticated"});
    const rpc = /\/rest\/v1\/rpc\/(.+)$/.exec(url.pathname)?.[1];
    if (rpc) {
        seen.push({kind: "rpc", name: rpc, body});
        return json(RPC[rpc]?.(body ? JSON.parse(body) as Record<string, unknown> : {}) ?? null);
    }
    if (request.method !== "GET" && request.method !== "HEAD") return json([], 201);
    const rows = table(url.pathname.replace("/rest/v1/", ""), url.searchParams);
    if (!request.headers.get("Accept")?.includes("vnd.pgrst.object")) return json(rows);
    return rows.length > 0 ? json(rows[0]) : json({code: "PGRST116", details: "The result contains 0 rows", message: "no rows"}, 406);
}) as typeof fetch;

const MARK = "\u00a7\u00a7FOLLOW_UPS\u00a7\u00a7";
const OLD = ["step", "card", "debate", "next"];
const NEW = [...OLD, "talk_two_kinds"];
const STORY = "Every winter the herd thins and the snow lies deep. The young ones run at every shape and go hungry. We walk in one line and take turns " +
    "in front. We call it Cooperation: nobody breaks the snow alone. You have it too, in the friend you could ask tomorrow.";
const RAISE = "Should I ask my boss for a raise or wait?";
const say = (words: string, ...hidden: string[]) => `${words}\n${MARK}\nGo on\nWhat then?\n${hidden.join("\n")}`;
const rpcs = (name: string, calls = seen) => calls.filter((call) => call.kind === "rpc" && call.name === name).map((call) => JSON.parse(call.body) as Record<string, unknown>);

beforeEach(() => {
    owner = OWNER;
    talkOn = true;
    done = [];
    settings = {};
    roster = [CATS];
    readAnswer = CHAT;
    crisisAnswer = '{"risk":"none","category":null}';
    told = TOLD;
    flags = null;
    tester = false;
    focus = null;
    progress = null;
    rowsOf = {};
    pieces = 0;
});

async function turn(query: Record<string, unknown> = {}, options: {signedIn?: boolean; card?: string | null} = {}) {
    const {POST} = await import("@/app/api/ask/stream/route");
    seen = [];
    const response = await POST(new Request("http://site.test/api/ask/stream", {
        method: "POST",
        headers: {"Content-Type": "application/json", ...(options.signedIn === false ? {} : {Authorization: "Bearer a.b.c"})},
        body: JSON.stringify({
            question: "Tell me your story",
            request_id: "f0000000-0000-4000-8000-0000000000f1",
            supported_visuals: NEW,
            history: [],
            subject: {scope: "species", slug: "gray-wolf", name: "Gray Wolf", path: "/talk/gray-wolf", ...(options.card === null ? {} : {captureId: CARD})},
            ...query
        })
    }));
    const text = await response.text();
    await new Promise((resolve) => setTimeout(resolve, 150));
    const frames = text.split("\n\n").flatMap((frame) => (frame.startsWith("data:") ? [JSON.parse(frame.slice(5)) as Record<string, unknown>] : []));
    const end = (frames.find((frame) => frame.done) ?? {}) as Record<string, unknown> & {companion?: Record<string, unknown>; lesson_done?: Record<string, unknown>};
    const model = seen.find((call) => call.kind === "model")?.body ?? "";
    return {status: response.status, text, shown: frames.map((frame) => frame.delta ?? "").join(""), end, seen: [...seen], prompt: model};
}
/** What the model is asked, without what is made anew for every request. */
const asked = (body: string) => {
    const {system, messages, model, max_tokens} = JSON.parse(body) as Record<string, unknown>;
    return {system, messages, model, max_tokens};
};
const TALK_READS = ["talk_on_v1", "lesson_parts_v1", "talk_candidates_for_user", "lesson_told_v1"];
const TALK_WORDS = ["lesson_progress", "wild_animals", "Its name is Trial", "LESSON_TOLD", "Short first", "Last of all"];

test("a story told to the end counts once, is said in `done`, and its hidden line is never shown", async () => {
    reply = say(STORY, "LESSON_TOLD: yes");
    const result = await turn();
    assert.equal(result.status, 200, result.text.slice(0, 300));
    assert.equal(result.shown, STORY);
    assert.ok(!result.text.includes("LESSON_TOLD"));
    assert.deepEqual(rpcs("lesson_told_v1"), [{p_user: OWNER, p_capture: CARD}]);
    assert.deepEqual(result.end.lesson_done, {part: "story", xp: 5, lesson: TOLD.lesson});
    assert.deepEqual(result.end.follow_up_prompts, ["Go on", "What then?"]);
    assert.ok(result.prompt.includes("lesson_progress") && result.prompt.includes("whatever the length above says"));
    assert.ok(result.prompt.includes("Your story, told to the end"));
});

test("nothing is counted for a promise, a reply without the line, a hello, or a story they already had", async () => {
    for (const [words, hidden] of [["Later, by the water.", "LESSON_TOLD: yes"], [STORY, ""], [STORY, "LESSON_TOLD: not yet"]]) {
        reply = say(words, hidden);
        const result = await turn();
        assert.deepEqual(rpcs("lesson_told_v1"), [], words.slice(0, 20) + hidden);
        assert.ok(!("lesson_done" in result.end));
    }
    reply = say(STORY, "LESSON_TOLD: yes");
    const hello = await turn({greeting: true, question: undefined});
    assert.deepEqual(rpcs("lesson_told_v1"), [], "a hello");
    assert.equal(hello.shown, STORY, "the hello was asked for and shown");
    assert.ok(!hello.text.includes("LESSON_TOLD") && !("lesson_done" in hello.end));
    done = ["story"];
    const again = await turn();
    assert.deepEqual(rpcs("lesson_told_v1"), []);
    assert.ok(!again.prompt.includes("Your story, told to the end") && !again.text.includes("LESSON_TOLD"));
    done = [];
    told = {ok: true, awarded: 0, already: true, lesson: {}};
    assert.ok(!("lesson_done" in (await turn()).end), "counted on another phone a moment ago: said once only");
});

test("somebody who lets no animal remember them can be told the story too", async () => {
    settings = {personalisation_enabled: false};
    reply = say(STORY, "LESSON_TOLD: yes");
    const result = await turn();
    assert.equal(result.end.lesson_done?.part, "story");
    assert.equal(rpcs("animal_companion_roster").length, 0);
});

test("a page that does not say so, and somebody not let in, get the very prompt and answer they had", async () => {
    readAnswer = PROBLEM;
    reply = say("Ask once, then stand still.", "REFER: a1 | They want to ask for a raise. | It hears more.", "FOCUS: Asking for a raise");
    const old = await turn({question: RAISE, supported_visuals: OLD});
    for (const name of TALK_READS) assert.deepEqual(rpcs(name), [], name);
    talkOn = false;
    const out = await turn({question: RAISE});
    assert.deepEqual(rpcs("talk_on_v1"), [{p_user: OWNER, p_platform: "web", p_app_version: null}]);
    for (const name of ["talk_candidates_for_user", "lesson_told_v1"]) assert.deepEqual(rpcs(name), [], name);
    assert.deepEqual(asked(out.prompt), asked(old.prompt), "not let in: word for word the same");
    for (const word of TALK_WORDS) assert.ok(!old.prompt.includes(word), word);
    for (const result of [old, out]) {
        assert.equal((result.end.companion?.referral as {animal?: string})?.animal, "Cat");
        assert.ok(!("referrals" in result.end.companion!) && !("lesson_done" in result.end));
        assert.equal(rpcs("create_animal_referral", result.seen)[0].p_problem, "They want to ask for a raise. | It hears more.");
    }
});

test("somebody else's card, a kind's public chat, a Trial's thread and a reader without an account: nothing is asked and nothing changes", async () => {
    const same = async (what: string, query: Record<string, unknown>, options: {signedIn?: boolean; card?: string | null} = {}) => {
        readAnswer = PROBLEM;
        reply = say("Ask once, then stand still.");
        const [without, withIt] = [await turn({question: RAISE, ...query, supported_visuals: OLD}, options), await turn({question: RAISE, ...query, supported_visuals: NEW}, options)];
        assert.equal(withIt.status, 200, what);
        assert.ok(without.prompt.length > 1000, what);
        assert.deepEqual(asked(withIt.prompt), asked(without.prompt), what);
        for (const name of TALK_READS) assert.deepEqual(rpcs(name, withIt.seen), [], `${what}: ${name}`);
        for (const word of TALK_WORDS) assert.ok(!withIt.prompt.includes(word), `${what}: ${word}`);
    };
    await same("a kind's public chat", {}, {card: null});
    await same("no account", {}, {signedIn: false, card: null});
    await same("a card, no account", {}, {signedIn: false});
    await same("a Trial's thread", {subject: {scope: "species", slug: "gray-wolf", name: "Gray Wolf", captureId: CARD, path: "/talk/gray-wolf", trialContext: "Say one thing you need today."}});
    owner = OTHER;
    await same("somebody else's card", {});
});

test("a referral: their own animal with its reason, where it always stood and in the new list, by its chat's own name", async () => {
    readAnswer = PROBLEM;
    reply = say("Ask once, then stand still. Momo the cat knows the rest.", "REFER: a1 | They want to ask for a raise. | It hears a no before it is said.");
    const result = await turn({question: RAISE});
    const cat = {id: REFERRAL, species_profile_id: CAT, capture_id: CATS.capture_id, animal: "Cat", nickname: "Momo"};
    assert.deepEqual(result.end.companion?.referral, cat);
    assert.deepEqual(result.end.companion?.referrals, [{...cat, reason: "It hears a no before it is said.", wild: false, slug: "cat", talk_slug: "domestic-cat"}]);
    assert.equal(rpcs("create_animal_referral")[0].p_problem, "They want to ask for a raise.");
    assert.ok(result.prompt.includes("wild_animals") && result.prompt.includes("Gray Heron"));
    assert.ok(!result.prompt.includes(HERON), "no id in the prompt");
});

test("a wild kind when none of theirs fits: nothing is passed on, and it stands only in the new list", async () => {
    roster = [];
    readAnswer = PROBLEM;
    reply = say("I never hunt alone. A heron would know.", "REFER: w1 | They want to do it all alone. | It waits by itself.");
    const question = "I would rather do all of the work alone, what should I do?";
    const result = await turn({question});
    assert.deepEqual(rpcs("talk_candidates_for_user"), [{p_user_id: OWNER, p_text: question, p_include_wild: true, p_exclude: [WOLF]}]);
    assert.ok(!("referral" in result.end.companion!));
    assert.deepEqual(result.end.companion?.referrals, [
        {id: null, species_profile_id: HERON, capture_id: null, animal: "Gray Heron", nickname: null, reason: "It waits by itself.", wild: true, slug: "gray-heron", talk_slug: "gray-heron"}
    ]);
    assert.deepEqual(rpcs("create_animal_referral"), []);
});

test("wild kinds are only looked for when something real is on the table and they have few animals of their own", async () => {
    reply = say("Hm.");
    await turn({question: "How is the snow up there today?"});
    assert.deepEqual(rpcs("talk_candidates_for_user"), []);
    readAnswer = '{"kind":"problem","depth":"full","sensitive":true}';
    await turn({question: "I can't sleep since the funeral"});
    assert.deepEqual(rpcs("talk_candidates_for_user"), []);
    readAnswer = PROBLEM;
    roster = Array.from({length: 13}, (_, index) => ({...CATS, animal: `Cat ${index}`, species_profile_id: CAT.replace(/.$/, String(index % 10))}));
    await turn({question: "Should I take the new job?"});
    assert.deepEqual(rpcs("talk_candidates_for_user"), []);
});

test("their step is a Trial in its mouth, in the site's word for it, and is set exactly as before", async () => {
    readAnswer = PROBLEM;
    reply = say("Here is your Trial: ask on Monday, once.", "TRIAL: Ask for the raise on Monday, once | 3");
    const result = await turn({question: RAISE, locale: "id"});
    assert.ok(result.prompt.includes("Its name is Trial") && result.prompt.includes('writes it \\"Uji Coba\\"'));
    assert.ok(!result.prompt.includes("You may call it their Trial"));
    assert.equal(rpcs("set_animal_companion_trial").length, 1);
    assert.equal((result.end.companion?.open_step as {step?: string})?.step, "Ask for the raise on Monday, once");
});

test("a call: short first for a page that says so, as it was for another; a story told on it counts", async () => {
    reply = `${STORY}\n${MARK}\nLESSON_TOLD: yes`;
    const result = await turn({call: true, supported_visuals: ["voice_cards", "card", "step", "talk_two_kinds"]});
    assert.equal(result.end.lesson_done?.part, "story");
    assert.ok(result.prompt.includes("Short first: one or two spoken sentences") && !result.prompt.includes("How much you say follows what they need"));
    assert.ok(result.prompt.includes("nothing happened on the Ark because they said it"));
    reply = say("Fine, thank you.");
    const old = await turn({call: true, supported_visuals: ["voice_cards", "card", "step"]});
    assert.ok(old.prompt.includes("How much you say follows what they need") && old.prompt.includes("gets your full five-part answer"));
    assert.ok(!old.prompt.includes("Short first"));
});

test("one Trial in a reply: with a ready-made one on a card, the animal sets none of its own; the old chat is as it was", async () => {
    const card = '```animaldex-card\n{"kind":"trial","title":"Say the Sky Is Still Covered","body":"Send a quiet all-clear.","cta":"Open the Trial"}\n```';
    const trial = "TRIAL: Send a short all-clear signal twice today. | 1";
    reply = say(`Keep watch for others today.\n\n${card}`, trial);
    const result = await turn({question: "Give me your Trial"});
    assert.ok(result.shown.includes("Say the Sky Is Still Covered"));
    assert.deepEqual(rpcs("set_animal_companion_trial"), []);
    assert.ok(!result.end.companion?.trial_set);
    reply = say("Text one person an all-clear today.", trial);
    await turn({question: "Give me your Trial"});
    assert.equal(rpcs("set_animal_companion_trial").length, 1, "without a card its own Trial is set");
    reply = say(`Keep watch for others today.\n\n${card}`, trial);
    await turn({question: "Give me your Trial", supported_visuals: OLD});
    assert.equal(rpcs("set_animal_companion_trial").length, 1, "a page without the new Talk gets what it always got");
});

test("what it offers them to send to a friend arrives whole; the animal's own guilt, and the old chat, are filtered as before", async () => {
    const {resetBondFlagCache} = await import("@/lib/ask-animaldex/ark-bond");
    flags = {bond_guard: true};
    resetBondFlagCache();
    try {
        const words = 'For example, send one short text: "I hate that we fought. I miss you."';
        const question = "I had a fight with my friend, what should I do?";
        reply = say(`${words}\n\nI miss you.`);
        const shown = (await turn({question})).shown;
        assert.ok(shown.includes(words) && !shown.includes("\n\nI miss you."), shown);
        const old = (await turn({question, supported_visuals: OLD})).shown;
        assert.ok(old.includes("I hate that we fought.") && !old.includes("I miss you"), old);
        // A referral's reason is shown to them too: what the filter leaves out of an answer never stands there.
        readAnswer = PROBLEM;
        reply = say("Ask Momo.", "REFER: a1 | They had a fight with a friend. | You left me all alone.");
        const [referral] = (await turn({question})).end.companion?.referrals as Array<{animal: string; reason: string | null}>;
        assert.deepEqual([referral.animal, referral.reason], ["Cat", null]);
    } finally {
        flags = null;
        resetBondFlagCache();
    }
});

/** What asks for a drawing or says how one is made, in the rules and in the turn's guide. */
const DRAWN = ["rich markdown", "```text", "text diagram", "animaldex-flow", "animaldex-scale", "animaldex-chart", "animaldex-loop", "animaldex-image", "At most ONE drawing", "this_reply_example"];
const ASKS_HARD = "I can't sleep since the funeral, what should I do?";
const RICH = ["rich", "loop", "image"];

test("a turn that touches something sensitive is answered in words alone; any other, and the old chat, draw as before", async () => {
    reply = say("Lie down where it is warm.");
    const asks = async (read: Record<string, unknown>, visuals = NEW, query: Record<string, unknown> = {}) => {
        readAnswer = JSON.stringify({kind: "problem", depth: "full", ...read});
        return (await turn({question: ASKS_HARD, supported_visuals: [...visuals, ...RICH], text_columns: 40, ...query})).prompt;
    };
    const ordinary = await asks({sensitive: false});
    for (const word of DRAWN) assert.ok(ordinary.includes(word), word);
    assert.ok(!ordinary.includes("words_only"));
    const held = {id: REFERRAL, focus: "Sleeping again", sensitive: true};
    for (const [read, on] of [[{sensitive: true}, null], [{safety: true}, null], [{sensitive: false}, held]] as const) {
        focus = on;
        const hard = await asks(read);
        for (const word of DRAWN) assert.ok(!hard.includes(word), `${JSON.stringify([read, on])}: ${word}`);
        assert.ok(hard.includes("words_only") && hard.includes("animaldex-card"), "the line says it, and a card stays: it is an offer");
    }
    focus = null;
    // Everybody else: the drawing rules as they were, and the question about the example as it was.
    const old = await asks({sensitive: true}, OLD);
    for (const word of DRAWN) assert.ok(old.includes(word), word);
    assert.ok(old.includes("their message touches something sensitive, so check first") && !old.includes("words_only"));
    talkOn = false;
    assert.deepEqual(asked(await asks({sensitive: true})), asked(old));
});

test("under an answer in words alone, and an emergency's, the page is told to draw no ideas; any other answer says nothing of it", async () => {
    reply = say("Lie down where it is warm.");
    const quiet = async (read: Record<string, unknown>, query: Record<string, unknown> = {}) => {
        readAnswer = JSON.stringify({kind: "problem", depth: "full", ...read});
        const {end, shown} = await turn({question: ASKS_HARD, ...query});
        assert.ok(end.done && shown);
        return "talk_quiet" in end ? end.talk_quiet : "absent";
    };
    assert.equal(await quiet({sensitive: false}), "absent", "ordinary");
    assert.equal(await quiet({sensitive: true}), true, "sensitive");
    assert.equal(await quiet({safety: true}), true, "danger");
    focus = {id: REFERRAL, focus: "Sleeping again", sensitive: true};
    assert.equal(await quiet({sensitive: false}), true, "a sensitive problem they work on");
    focus = null;
    assert.equal(await quiet({sensitive: true}, {supported_visuals: OLD}), "absent", "a page without the new Talk");
    talkOn = false;
    assert.equal(await quiet({sensitive: true}), "absent", "somebody not let in");
    // An emergency's fixed answer says it to every page, and in one piece too.
    crisisAnswer = '{"risk":"crisis","category":"suicide"}';
    const emergency = {question: "I don't want to be here anymore"};
    for (const visuals of [NEW, OLD]) assert.equal(await quiet({}, {...emergency, supported_visuals: visuals}), true, "emergency");
    const whole = JSON.parse((await turn({...emergency, mode: "complete"})).text) as Record<string, unknown>;
    assert.deepEqual([typeof whole.answer, whole.talk_quiet], ["string", true]);
});

test("a sensitive turn thinks short for whom the setting names; where someone may be in danger, or unread, as long as before", async () => {
    const levels = async (read: string, query: Record<string, unknown> = {}) => {
        readAnswer = read;
        reply = say("Lie down where it is warm.");
        const {prompt, shown} = await turn({question: ASKS_HARD, ...query});
        assert.equal(shown, "Lie down where it is warm.");
        return (JSON.parse(prompt) as {generationConfig: {thinkingConfig: {thinkingLevel: string}}}).generationConfig.thinkingConfig.thinkingLevel;
    };
    const hard = '{"kind":"problem","depth":"full","sensitive":true}';
    Object.assign(process.env, {LLM_PROVIDER: "gemini", GEMINI_API_KEY: "stub-key"});
    try {
        assert.equal(await levels(hard), "medium", "no setting: nobody");
        process.env.ANIMAL_CHAT_QUICK_SENSITIVE = "testers";
        assert.equal(await levels(hard), "medium", "not one of them");
        tester = true;
        assert.equal(await levels(hard), "low");
        assert.equal(await levels(hard, {supported_visuals: OLD}), "low", "in the old chat too");
        for (const read of ['{"kind":"problem","depth":"full","sensitive":true,"safety":true}', '{"kind":"problem","depth":"full"}', "no read"]) {
            assert.equal(await levels(read), "medium", read);
        }
        process.env.ANIMAL_CHAT_QUICK_SENSITIVE = "on";
        assert.equal(await levels(hard), "medium", "a word it doesn't know: nobody");
    } finally {
        process.env.LLM_PROVIDER = "anthropic";
        delete process.env.GEMINI_API_KEY;
        delete process.env.ANIMAL_CHAT_QUICK_SENSITIVE;
    }
});

const CARD_BLOCK = (kind: string) => `\`\`\`animaldex-card\n{"kind":"${kind}","title":"T","body":"B","cta":"Open","frequency":"MID"}\n\`\`\``;
const PROGRESS = {warmup: {available: true, passed: false}, trials: [], loop_step: "your_step"};
const TRIAL_ROW = {frequency: "MID", title: "Take the Front Once", objective: "Go first in one hard thing.", instructions: "Do it today."};

test("a sketch too wide for the phone is broken at its arrows: in pieces, all at once and in one piece, for every page", async () => {
    const sketch = (body: string) => `Three moves.\n\n\`\`\`text\n${body}\n\`\`\`\n\nWhich dish first?`;
    const wide = sketch("Rest quietly → Pick the minute → Wash them all fast");
    const fits = sketch("Rest quietly\n→ Pick the minute\n→ Wash them all fast");
    const question = "How do I start on the dishes?";
    for (const visuals of [NEW, OLD, ["rich", ...NEW]]) {
        for (pieces of [0, 4]) {
            reply = say(wide);
            assert.equal((await turn({question, supported_visuals: visuals, text_columns: 49})).shown.trimEnd(), fits, `${visuals.length} kinds, pieces of ${pieces}`);
        }
        const before = readAnswer;
        readAnswer = JSON.stringify({answer: wide, follow_up_prompts: ["Go on"]});
        const whole = JSON.parse((await turn({question, supported_visuals: visuals, mode: "complete"})).text) as {answer?: string};
        readAnswer = before;
        assert.equal(whole.answer, fits, "in one piece");
    }
});

test("one button for one thing: no offer under a card that does the same, on every page", async () => {
    progress = PROGRESS;
    readAnswer = PROBLEM;
    rowsOf = {species_trials: [TRIAL_ROW]};
    const next = async (words: string, line: string, visuals: string[], ...hidden: string[]) => {
        reply = say(words, line, ...hidden);
        return ((await turn({question: "Quiz me", supported_visuals: visuals})).end.next as {type?: string} | undefined)?.type ?? null;
    };
    for (const visuals of [NEW, OLD]) {
        assert.equal(await next("My lesson is taking turns.", "NEXT: training | Start Warmup", visuals), "training", "without a card it is offered");
        assert.equal(await next(`Two quick ones.\n\n${CARD_BLOCK("training")}`, "NEXT: training | Start Warmup", visuals), null);
        assert.equal(await next(`Two quick ones.\n\n${CARD_BLOCK("training")}`, "NEXT: ask | How do you hunt?", visuals), "ask", "another thing stays");
        assert.equal(await next("We take turns in front.", "NEXT: trial | Show me your Trials", visuals), "trial");
        assert.equal(await next(`They ask you to go first once.\n\n${CARD_BLOCK("trial")}`, "NEXT: trial | Show me your Trials", visuals), null);
        assert.equal(await next("Wash one plate at seven.", "NEXT: trial | Show me your Trials", visuals, "TRIAL: Wash one plate at seven. | 1"), null, "beside one of their own");
    }
});

test("a wrong answer in the Warmup: the animal gets the question, their answer and the right one, the page never; nothing is read for any other message", async () => {
    progress = PROGRESS;
    rowsOf = {
        species_training_quizzes: [{
            content_version: 1,
            questions: [
                {prompt: "Who breaks the snow?", choices: ["The oldest", "Each in turn", "Nobody"], answer: 1, explain: "Turns keep all of them strong."},
                {prompt: "When do they howl?", choices: ["At noon", "While eating", "To find each other"], answer: 2, explain: "A howl carries for miles."}
            ]
        }],
        user_species_training_attempts: [{content_version: 1, answers: [1, 0], correct: [true, false], passed: false}]
    };
    reply = say("We howl to find each other.");
    const user = (body: string) => JSON.stringify((JSON.parse(body) as {messages: unknown}).messages);
    const facts = ["warmup_missed", "When do they howl?", "At noon", "To find each other", "A howl carries for miles."];
    for (const visuals of [NEW, OLD]) {
        const result = await turn({question: "I got 1 of 2 on your warmup.", supported_visuals: visuals});
        for (const fact of facts) {
            assert.ok(user(result.prompt).includes(fact), fact);
            assert.ok(!result.text.includes(fact), `the page never gets it: ${fact}`);
        }
        assert.ok(!user(result.prompt).includes("Who breaks the snow?"), "what they got right is no news");
        assert.ok(!user((await turn({question: "When do you howl?", supported_visuals: visuals})).prompt).includes("warmup_missed"));
    }
    owner = OTHER;
    assert.ok(!(await turn({question: "I got 1 of 2 on your warmup."})).prompt.includes("warmup_missed"), "somebody else's card");
    owner = OWNER;
    rowsOf.user_species_training_attempts = [{content_version: 1, answers: [1, 2], correct: [true, true], passed: true}];
    assert.ok(!(await turn({question: "I got 1 of 2 on your warmup."})).prompt.includes("warmup_missed"), "never a guess");
});

test("the new Talk knows which Trials stand on its card; without it, and for somebody who wants no steps, nothing is added", async () => {
    progress = PROGRESS;
    rowsOf = {species_trials: [TRIAL_ROW]};
    reply = say(`They ask you to go first once.\n\n${CARD_BLOCK("trial")}`);
    const line = 'trial_cards — the Trials of yours they see, each with its own button, when you send the trial card: ' +
        '[{"title":"Take the Front Once","asks":"Go first in one hard thing."}]';
    const user = (body: string) => JSON.stringify((JSON.parse(body) as {messages: unknown}).messages);
    const asks = async (query: Record<string, unknown> = {}) => user((await turn({question: "Give me your Trial", ...query})).prompt);
    assert.ok((await asks()).includes(JSON.stringify(line).slice(1, -1)));
    assert.ok(!(await asks({supported_visuals: OLD})).includes("trial_cards"));
    settings = {suggest_steps: false};
    assert.ok(!(await asks()).includes("trial_cards"));
});

/** One request to the route with a signed-in token, and what it asked of the database (the sign-in check too). */
async function called(body: Record<string, unknown>, token: string) {
    const {POST} = await import("@/app/api/ask/stream/route");
    const asks: string[] = [];
    const under = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(input instanceof Request ? input.url : String(input));
        if (url.hostname === "sb.test") asks.push(url.pathname.replace(/^\/(rest|auth)\/v1\//, ""));
        return under(input, init);
    }) as typeof fetch;
    seen = [];
    try {
        const response = await POST(new Request("http://site.test/api/ask/stream", {
            method: "POST",
            headers: {"Content-Type": "application/json", Authorization: `Bearer ${token}`},
            body: JSON.stringify({
                locale: "en", supported_visuals: ["voice_cards", "card", "step"], history: [], call: true,
                subject: {scope: "species", slug: "gray-wolf", name: "Gray Wolf", path: "/talk/gray-wolf", captureId: CARD},
                ...body
            })
        }));
        const text = await response.text();
        await new Promise((resolve) => setTimeout(resolve, 150));
        return {status: response.status, text, asks, seen: [...seen]};
    } finally {
        globalThis.fetch = under;
    }
}
const signedToken = (name: string) => `h.${Buffer.from(JSON.stringify({sub: name, exp: Math.floor(Date.now() / 1000) + 3600})).toString("base64url")}.${name}`;
const TURN = {question: "Where do you sleep at night", request_id: "f0000000-0000-4000-8000-0000000000f2"};
const PREPARE = {action: "call_prepare"};

test("call_prepare reads what the turn then does not: no model, no message taken, never the safety rules, age or sleep for keeps", async () => {
    const {forgetCallShelves} = await import("@/lib/ask-animaldex/call-shelf");
    reply = say("Under the pines.");
    // Without it, to count against (the first turn also fills the process's own caches).
    process.env.CALL_PREPARE = "off";
    let off;
    try {
        await called(TURN, signedToken("off"));
        off = await called(TURN, signedToken("off"));
        assert.deepEqual(JSON.parse((await called(PREPARE, signedToken("off"))).text), {prepared: false});
    } finally {
        delete process.env.CALL_PREPARE;
    }
    forgetCallShelves();
    const token = signedToken("on");
    const prepare = await called(PREPARE, token);
    assert.deepEqual(JSON.parse(prepare.text), {prepared: true, hum_on: true}, prepare.text.slice(0, 300));
    assert.deepEqual(prepare.seen.filter((one) => one.kind !== "rpc"), [], "no model");
    for (const name of prepare.asks) assert.doesNotMatch(name, /take_animal_chat|refund|record_|note_|set_|mark_|create_|request_|insert|safety/, name);
    const turnAfter = await called(TURN, token);
    assert.equal(turnAfter.status, 200);
    assert.ok(turnAfter.text.includes("Under the pines."), turnAfter.text.slice(0, 300));
    // Read by every turn, prepared or not.
    for (const name of off.asks.filter((one) => /safety|new_york|take_animal_chat_turn|ark_talk|asleep|sleep/.test(one))) assert.ok(turnAfter.asks.includes(name), name);
    const count = (list: string[]) => list.reduce<Record<string, number>>((all, one) => ({...all, [one]: (all[one] ?? 0) + 1}), {});
    const before = count(off.asks);
    const after = count([...prepare.asks, ...turnAfter.asks]);
    const more = Object.fromEntries(Object.entries(after).map(([name, n]) => [name, n - (before[name] ?? 0)]).filter(([, n]) => (n as number) > 0));
    console.info("reads off", off.asks.length, "prepare", prepare.asks.length, "turn", turnAfter.asks.length, "more", JSON.stringify(more), "turn only", JSON.stringify(turnAfter.asks));
    // Only the age and the closed-chats question are asked once more, by `call_prepare` before it reads anything.
    assert.ok(Object.values(more).reduce<number>((sum, n) => sum + (n as number), 0) <= 2, JSON.stringify(more));
    // Answered: the next turn reads anew.
    const next = await called(TURN, token);
    assert.ok(next.asks.length > turnAfter.asks.length);
    // Asked again at once: nothing is read.
    await called(PREPARE, token);
    assert.deepEqual((await called(PREPARE, token)).asks, []);
});

test("with Google's voice: call_prepare hands out the \"Hmm\", reads the voice for the turn, and CALL_HUM=off says no", async () => {
    const {forgetCallShelves} = await import("@/lib/ask-animaldex/call-shelf");
    forgetCallShelves();
    reply = say("Under the pines.");
    const under = globalThis.fetch;
    const sound = Buffer.alloc(19_200);
    for (let i = 0; i < 9_600; i += 1) sound.writeInt16LE(Math.round(12_000 * Math.sin(i / 8)), i * 2);
    process.env.GOOGLE_TTS_API_KEY = "stub-voice";
    // (The stream goes past `fetch`: off, so nothing leaves this Mac.)
    process.env.CALL_VOICE_STREAM = "off";
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => String(input instanceof Request ? input.url : input).includes("texttospeech")
        ? json({audioContent: sound.toString("base64")})
        : under(input, init)) as typeof fetch;
    try {
        const token = signedToken("voice");
        const prepare = JSON.parse((await called({...PREPARE, wants_hum: true}, token)).text) as {hum_on: boolean; hum?: {takes: string[]; sample_rate: number}};
        assert.deepEqual([prepare.hum_on, prepare.hum?.takes.length, prepare.hum?.sample_rate], [true, 3, 24_000]);
        const turnAfter = await called(TURN, token);
        assert.ok(turnAfter.text.includes('"available":true') && turnAfter.text.includes('"audio":'), turnAfter.text.slice(0, 300));
        assert.ok(!turnAfter.asks.includes("animal_chat_voices"), "the voice was read ahead");
        process.env.CALL_HUM = "off";
        assert.deepEqual(JSON.parse((await called({...PREPARE, wants_hum: true}, token)).text), {prepared: true, hum_on: false});
    } finally {
        globalThis.fetch = under;
        delete process.env.GOOGLE_TTS_API_KEY;
        delete process.env.CALL_VOICE_STREAM;
        delete process.env.CALL_HUM;
    }
});

test("a typed turn throws away what a call read before it", async () => {
    const {forgetCallShelves} = await import("@/lib/ask-animaldex/call-shelf");
    forgetCallShelves();
    reply = say("Under the pines.");
    const token = signedToken("typed");
    const lines: string[] = [];
    const info = console.info;
    console.info = (...parts: unknown[]) => void lines.push(parts.join(" "));
    const found = () => lines.filter((line) => line.startsWith("[ask-animaldex] call shelf")).map((line) => (JSON.parse(line.slice(line.indexOf("{"))) as {found: number}).found);
    try {
        await called(PREPARE, token);
        await called(TURN, token);
        await called(PREPARE, token);
        const typed = await called({...TURN, call: undefined, request_id: "f0000000-0000-4000-8000-0000000000f3"}, token);
        assert.equal(typed.status, 200, typed.text.slice(0, 300));
        await called(TURN, token);
    } finally {
        console.info = info;
    }
    const [prepared, after] = found();
    assert.ok(prepared > 0, "a prepared turn takes the reads");
    assert.equal(after, 0, "not after a typed one");
});

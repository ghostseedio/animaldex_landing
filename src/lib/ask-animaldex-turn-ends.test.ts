/**
 * How a chat message's run ends, as the database is told it (`endAskTurn`, `refundAskTurn`), through the real route with a stand-in database
 * and model (no network, no paid call). The apps' chat function does the same.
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

type Args = Record<string, unknown>;
const READER = "a0000000-0000-4000-8000-0000000000a1";
const REQUEST = "f0000000-0000-4000-8000-0000000000f1";
const WORDS = "Wait with me a little, and watch the water. ";
/** With the migration a run has a number; without it an argument the database does not know is refused, as PostgREST does. */
let migrated = true;
let told: Array<[string, Args]> = [];
/** What the model does after its words: ends, breaks off, or waits until the test is over. */
let model: {words: string[]; then: "ends" | "breaks" | "waits"} = {words: [], then: "ends"};
let release: Array<() => void> = [];

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {status, headers: {"Content-Type": "application/json"}});
function modelStream(): Response {
    const frame = (event: Args) => new TextEncoder().encode(`event: ${String(event.type)}\ndata: ${JSON.stringify(event)}\n\n`);
    const {words, then} = model;
    return new Response(new ReadableStream<Uint8Array>({
        async start(controller) {
            controller.enqueue(frame({type: "message_start", message: {id: "m", type: "message", role: "assistant", model: "m", content: [], stop_reason: null, usage: {input_tokens: 1, output_tokens: 0}}}));
            controller.enqueue(frame({type: "content_block_start", index: 0, content_block: {type: "text", text: ""}}));
            for (const text of words) {
                controller.enqueue(frame({type: "content_block_delta", index: 0, delta: {type: "text_delta", text}}));
                await new Promise((resolve) => setTimeout(resolve, 5));
            }
            if (then === "breaks") return controller.error(new Error("connection reset"));
            if (then === "waits") await new Promise<void>((resolve) => release.push(resolve));
            try {
                controller.enqueue(frame({type: "content_block_stop", index: 0}));
                controller.enqueue(frame({type: "message_delta", delta: {stop_reason: "end_turn"}, usage: {output_tokens: 1}}));
                controller.enqueue(frame({type: "message_stop"}));
                controller.close();
            } catch {
                // The reader has gone.
            }
        }
    }), {headers: {"Content-Type": "text/event-stream"}});
}

globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    const body = request.method === "GET" || request.method === "HEAD" ? "" : await request.text();
    if (url.hostname === "api.anthropic.com") {
        const sent = JSON.parse(body) as {stream?: boolean; model: string};
        if (sent.stream) {
            const answer = modelStream();
            const {signal} = init ?? {};
            if (!signal) return answer;
            // As the real network: leaving cuts the model's stream too.
            const reader = answer.body!.getReader();
            return new Response(new ReadableStream<Uint8Array>({
                async pull(controller) {
                    const gone = new Promise<never>((_, reject) => signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), {once: true}));
                    gone.catch(() => undefined);
                    if (signal.aborted) throw new DOMException("Aborted", "AbortError");
                    const {done, value} = await Promise.race([reader.read(), gone]);
                    if (done) controller.close();
                    else controller.enqueue(value);
                }
            }), {headers: {"Content-Type": "text/event-stream"}});
        }
        const whole = body.includes("applied_insight") || body.includes("follow_up_prompts");
        if (whole && model.then === "breaks") return json({type: "error", error: {type: "invalid_request_error", message: "no"}}, 400);
        const text = whole
            ? JSON.stringify({applied_insight: model.words.join(""), answer: model.words.join(""), follow_up_prompts: []})
            : body.includes("for an emergency") ? '{"risk":"none","category":null}' : '{"kind":"chat","depth":"light"}';
        return json({id: "m", type: "message", role: "assistant", model: sent.model, stop_reason: "end_turn", content: [{type: "text", text}], usage: {input_tokens: 1, output_tokens: 1}});
    }
    assert.equal(url.hostname, "sb.test", `no other host: ${request.url}`);
    if (url.pathname.startsWith("/auth/")) return json({id: READER, aud: "authenticated", role: "authenticated"});
    const rpc = /\/rest\/v1\/rpc\/(.+)$/.exec(url.pathname)?.[1];
    if (rpc && rpc.includes("animal_chat_turn")) {
        const args = JSON.parse(body) as Args;
        told.push([rpc, args]);
        if (!migrated && ("p_marks_answers" in args || "p_take" in args)) return json({code: "PGRST202", message: "Could not find the function in the schema cache"}, 404);
        if (!rpc.startsWith("take_")) return json(rpc.startsWith("refund_") ? {refunded: true} : true);
        return json({
            allowed: true, remaining: 9, limit: 10, is_pro: false, resets_at: "2027-01-02T00:00:00Z", request_id: args.p_request_id, paid_with: "allowance",
            ...(args.p_marks_answers ? {take: 101} : {})
        });
    }
    if (rpc) return json(rpc === "new_york_closed_v1" ? false : null);
    if (request.method !== "GET" && request.method !== "HEAD") return json([], 201);
    return request.headers.get("Accept")?.includes("vnd.pgrst.object") ? json({code: "PGRST116", details: "The result contains 0 rows", message: "no rows"}, 406) : json([]);
}) as typeof fetch;

/** Asks once and says what the database was told. `leave`: the reader goes, after the first words or before them. */
async function ask(query: Args = {}, leave?: "after words" | "before words"): Promise<{told: Array<[string, Args]>; text: string}> {
    const {POST} = await import("@/app/api/ask/stream/route");
    told = [];
    release = [];
    const reader = new AbortController();
    const response = await POST(new Request("http://site.test/api/ask/stream", {
        method: "POST",
        signal: reader.signal,
        headers: {"Content-Type": "application/json", Authorization: "Bearer a.b.c"},
        body: JSON.stringify({
            question: "How do I start a report?", requestId: REQUEST, history: [], supported_visuals: [],
            subject: {scope: "species", slug: "gray-wolf", name: "Gray Wolf", path: "/talk/gray-wolf"}, ...query
        })
    }));
    let text = "";
    if (leave) {
        const body = response.body!.getReader();
        while (leave === "after words" && !text.includes("Wait with me")) text += new TextDecoder().decode((await body.read()).value);
        await new Promise((resolve) => setTimeout(resolve, 50));
        reader.abort();
    } else text = await response.text();
    await new Promise((resolve) => setTimeout(resolve, 50));
    for (const go of release) go();
    await new Promise((resolve) => setTimeout(resolve, 100));
    return {told, text};
}
const ANSWERED = ["animal_chat_turn_answered_v1", {p_user_id: READER, p_request_id: REQUEST, p_take: 101}];
const OVER = ["refund_animal_chat_turn_v2", {p_user_id: READER, p_request_id: REQUEST, p_take: 101}];
/** Everything after the turn was taken. */
const ends = (result: {told: Array<[string, Args]>}) => {
    assert.deepEqual(result.told.map(([name]) => name).filter((name) => name.startsWith("take_")), ["take_animal_chat_turn_v2"]);
    assert.equal(result.told[0][1].p_marks_answers, true);
    return result.told.slice(1);
};

beforeEach(() => {
    migrated = true;
    model = {words: [WORDS, WORDS], then: "ends"};
});

test("an answer that went out is marked once, streamed and in one piece", async () => {
    for (const query of [{}, {mode: "complete"}, {call: true}]) {
        const result = await ask(query);
        assert.ok(result.text.includes("Wait with me"), JSON.stringify(query) + result.text.slice(0, 300));
        assert.deepEqual(ends(result), [ANSWERED], JSON.stringify(query));
    }
});

test("stopped after its first words the message stands, whether the reader went or the model broke off", async () => {
    model.then = "waits";
    assert.deepEqual(ends(await ask({}, "after words")), [ANSWERED]);
    model.then = "breaks";
    assert.deepEqual(ends(await ask()), [ANSWERED]);
});

test("without a word the run is over, and says which one it was", async () => {
    model = {words: [], then: "breaks"};
    for (const query of [{}, {mode: "complete"}]) assert.deepEqual(ends(await ask(query)), [OVER], JSON.stringify(query));
    model.then = "waits";
    assert.deepEqual(ends(await ask({}, "before words")), [OVER]);
});

test("a hello takes nothing and says nothing", async () => {
    assert.deepEqual((await ask({greeting: true, question: undefined})).told, []);
});

test("a database without the migration is asked as before, and told nothing more", async () => {
    migrated = false;
    const first = await ask();
    assert.ok(first.text.includes("Wait with me"));
    const {p_marks_answers: marks, ...before} = first.told[0][1];
    assert.equal(marks, true);
    assert.equal(typeof before.p_fingerprint, "string");
    assert.deepEqual(first.told.slice(1), [["take_animal_chat_turn_v2", before]]);
    // For ten minutes it is not said again; what goes back goes back as it did.
    model = {words: [], then: "breaks"};
    assert.deepEqual((await ask()).told, [["take_animal_chat_turn_v2", before], ["refund_animal_chat_turn_v2", {p_user_id: READER, p_request_id: REQUEST}]]);
    model.then = "waits";
    assert.deepEqual((await ask({}, "before words")).told, [["take_animal_chat_turn_v2", before]]);
});

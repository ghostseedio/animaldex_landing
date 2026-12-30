import assert from "node:assert/strict";
import {beforeEach, describe, it} from "node:test";
import {anthropicApiKey, anthropicKeyFallbackFetch} from "./anthropic-keys";
import {claudeShape, claudeTimeMs, resetClaudeFirstForTests} from "./claude-first";
import {llmProvider} from "./gemini-bridge";

const KEYS = {CLAUDE_CREDITS_API_KEY: "credits", CLAUDE_API_KEY: "old", GEMINI_API_KEY: "g"};
const envOf = (values: Record<string, string>) => (name: string) => values[name];
const ALL = envOf({...KEYS, LLM_PROVIDER: "claude-first"});
const PUBLIC = envOf({...KEYS, LLM_PROVIDER: "claude-first-public"});

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), {status, headers: {"content-type": "application/json"}});
const claudeSays = () => json(200, {id: "msg_1", model: "claude-opus-5-5", content: [{type: "text", text: "from claude"}]});
const geminiSays = () => json(200, {candidates: [{content: {parts: [{text: "from gemini"}]}, finishReason: "STOP"}], usageMetadata: {}});

/** Both companies behind one fetch; `asked` lists who was asked, Claude with its key. */
function world(claude: (init: RequestInit) => Response | Promise<Response>) {
    const asked: string[] = [];
    const fetchImpl = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
        const isClaude = String(input).startsWith("https://api.anthropic.com/");
        asked.push(isClaude ? `claude:${new Headers(init.headers).get("x-api-key")}` : "gemini");
        return isClaude ? claude(init) : geminiSays();
    }) as typeof fetch;
    return {asked, fetchImpl};
}

const BODY: Record<string, unknown> = {model: "claude-opus-5-5", max_tokens: 100, messages: [{role: "user", content: "otters"}]};

async function ask(w: ReturnType<typeof world>, env: (name: string) => string | undefined, body = BODY, publicContent = false, headers: Record<string, string> = {}, chat = false) {
    const response = await anthropicKeyFallbackFetch(w.fetchImpl, env, {publicContent, chat})("https://api.anthropic.com/v1/messages", {
        method: "POST", headers: {"x-api-key": anthropicApiKey(env)!, ...headers}, body: JSON.stringify(body)
    });
    return ((await response.json()) as {content: Array<{text: string}>}).content[0].text;
}

describe("Claude first, Gemini behind it", () => {
    beforeEach(resetClaudeFirstForTests);

    it("asks Claude with the credits key, and nobody else", async () => {
        const w = world(claudeSays);
        assert.equal(await ask(w, ALL), "from claude");
        assert.deepEqual(w.asked, ["claude:credits"]);
    });

    it("no credit left: Gemini answers, and Claude is not asked again for a while", async () => {
        const w = world(() => json(400, {error: {type: "invalid_request_error", message: "Your credit balance is too low"}}));
        assert.equal(await ask(w, ALL), "from gemini");
        assert.equal(await ask(w, ALL), "from gemini");
        assert.deepEqual(w.asked, ["claude:credits", "gemini", "gemini"]);
    });

    it("overloaded, a refused request, a network fault or too slow: Gemini answers", async () => {
        const slow = (init: RequestInit) => new Promise<Response>((_, reject) => init.signal?.addEventListener("abort", () => reject(init.signal!.reason)));
        for (const claude of [
            () => json(529, {error: {type: "overloaded_error"}}),
            () => json(400, {error: {type: "invalid_request_error", message: "tool_choice"}}),
            () => Promise.reject(new TypeError("reset")),
            slow
        ]) {
            const w = world(claude);
            assert.equal(await ask(w, ALL, BODY, false, {"x-stainless-timeout": "0.1"}), "from gemini");
            assert.deepEqual(w.asked, ["claude:credits", "gemini"]);
        }
    });

    it("claude-first-public: people's own words stay on Gemini, animal facts go to Claude", async () => {
        const w = world(claudeSays);
        assert.equal(await ask(w, PUBLIC), "from gemini");
        assert.equal(await ask(w, PUBLIC, BODY, true), "from claude");
        assert.deepEqual([llmProvider(PUBLIC), llmProvider(ALL)], ["gemini", "anthropic"]);
    });

    it("claude-first-chats: an animal's reply goes to Claude too, every other word of a person stays on Gemini", async () => {
        const chats = envOf({...KEYS, LLM_PROVIDER: "claude-first-chats"});
        const w = world(claudeSays);
        assert.equal(await ask(w, chats, BODY, false, {}, true), "from claude");
        assert.equal(await ask(w, chats, BODY, true), "from claude");
        assert.equal(await ask(w, chats), "from gemini");
        assert.equal(await ask(w, PUBLIC, BODY, false, {}, true), "from gemini");
        assert.equal(llmProvider(chats), "gemini"); // Whoever asks "who answers the rest" hears Gemini.
    });

    it("a photo never goes to Claude while its gate is shut", async () => {
        const photo = {...BODY, messages: [{role: "user", content: [{type: "image", source: {type: "base64", media_type: "image/jpeg", data: "/9j/"}}]}]};
        const w = world(claudeSays);
        assert.equal(await ask(w, ALL, photo, true), "from gemini");
        assert.deepEqual(w.asked, ["gemini"]);
    });

    it("Claude gets 70% of the time, and the shape its models take", () => {
        assert.equal(claudeTimeMs(new Headers({"x-stainless-timeout": "100"}), false), 70_000);
        assert.deepEqual(claudeShape({model: "claude-sonnet-5-5", temperature: 0.2, thinking: {type: "disabled"}}), {model: "claude-sonnet-5-5", thinking: {type: "between_tools"}});
    });
});

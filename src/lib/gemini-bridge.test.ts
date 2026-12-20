import assert from "node:assert/strict";
import {describe, it} from "node:test";
import {geminiMessagesResponse, geminiModelFor, llmProvider, toClaudeMessage, toGeminiRequest} from "./gemini-bridge";
import {anthropicApiKey, anthropicKeyFallbackFetch} from "./anthropic-keys";

const envOf = (values: Record<string, string>) => (name: string) => values[name];

describe("gemini bridge", () => {
    it("defaults to gemini and maps models", () => {
        assert.equal(llmProvider(envOf({})), "gemini");
        assert.equal(llmProvider(envOf({LLM_PROVIDER: "anthropic"})), "anthropic");
        assert.equal(geminiModelFor("claude-haiku-5-5", envOf({})), "gemini-3.5-flash-lite");
        assert.equal(geminiModelFor("claude-opus-5-5", envOf({})), "gemini-3.8-flash");
    });

    it("rewrites a Claude request for Gemini", async () => {
        const request = await toGeminiRequest({
            model: "claude-sonnet-5-5",
            max_tokens: 500,
            thinking: {type: "disabled"},
            system: [{type: "text", text: "Fox", cache_control: {type: "ephemeral"}}],
            messages: [{role: "user", content: "hi"}, {role: "assistant", content: "hello"}, {role: "user", content: "how?"}]
        }, envOf({}));
        const body = request.body as Record<string, any>;
        assert.equal(body.systemInstruction.parts[0].text, "Fox");
        assert.deepEqual(body.contents.map((c: {role: string}) => c.role), ["user", "model", "user"]);
        assert.deepEqual(body.generationConfig.thinkingConfig, {thinkingLevel: "low"});
    });

    it("rewrites a Gemini answer for Claude", () => {
        const message = toClaudeMessage({candidates: [{content: {parts: [{text: "Hi"}]}, finishReason: "STOP"}], usageMetadata: {promptTokenCount: 5, candidatesTokenCount: 1}}, "gemini-3.8-flash");
        assert.deepEqual(message.content, [{type: "text", text: "Hi"}]);
        assert.equal(message.stop_reason, "end_turn");
    });

    it("streams through the key fetch without calling Anthropic", async () => {
        const urls: string[] = [];
        const fake = ((input: RequestInfo | URL) => {
            urls.push(String(input));
            const data = [{candidates: [{content: {parts: [{text: "Hello"}]}, finishReason: "STOP"}], usageMetadata: {promptTokenCount: 3, candidatesTokenCount: 1}}];
            return Promise.resolve(new Response(data.map((d) => `data: ${JSON.stringify(d)}\n\n`).join(""), {status: 200}));
        }) as typeof fetch;
        const response = await anthropicKeyFallbackFetch(fake, envOf({GEMINI_API_KEY: "g"}))("https://api.anthropic.com/v1/messages", {
            method: "POST",
            body: JSON.stringify({model: "claude-opus-5-5", max_tokens: 50, stream: true, messages: [{role: "user", content: "hi"}]})
        });
        const text = await response.text();
        assert.ok(text.includes("event: message_start") && text.includes("\"text\":\"Hello\"") && text.includes("event: message_stop"));
        assert.ok(urls.every((url) => url.startsWith("https://generativelanguage.googleapis.com/")));
    });

    it("maps Gemini errors to Claude errors", async () => {
        const response = await geminiMessagesResponse(JSON.stringify({model: "claude-opus-5-5", max_tokens: 5, messages: []}), {
            env: envOf({GEMINI_API_KEY: "g"}),
            fetchImpl: (() => Promise.resolve(new Response("slow down", {status: 429}))) as typeof fetch
        });
        assert.equal(response.status, 429);
    });

    it("gives callers a key when only Gemini is configured", () => {
        assert.equal(anthropicApiKey(envOf({GEMINI_API_KEY: "g"})), "gemini-bridge");
        assert.equal(anthropicApiKey(envOf({GEMINI_API_KEY: "g", LLM_PROVIDER: "anthropic"})), undefined);
    });
});

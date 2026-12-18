import assert from "node:assert/strict";
import {readdirSync, readFileSync, statSync} from "node:fs";
import path from "node:path";
import test from "node:test";
import {fileURLToPath} from "node:url";
import {aiFetch, assertAiFeature, currentAiFeature, runWithAiFeature} from "./ai-usage-context";
import {anthropicClient} from "./anthropic-keys";
import {makeLoggingFetch, onUntaggedAiCall} from "./ai-usage";

// GUARDRAILS (2026-12-18). 45% of a week's AI spend (mostly Opus) was logged as web:prod:unattributed: calls whose
// name the logger could not work out. These tests are what stops a new call site from reaching the ledger without a
// feature: a paid AI call must name itself (anthropicClient({feature}) or aiFetch(feature)), and the name must survive
// where the stack does not (a stream callback, a background job).

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

function walk(dir: string, out: string[] = []): string[] {
    for (const name of readdirSync(dir)) {
        const full = path.join(dir, name);
        if (name === "node_modules" || name === ".next") continue;
        const info = statSync(full);
        if (info.isDirectory()) walk(full, out);
        else if (/\.(ts|tsx|mts|mjs)$/.test(name) && !/\.test\.(ts|tsx|mts)$/.test(name)) out.push(full);
    }
    return out;
}

/** The code without its comments (a URL's "//" is left alone), same length so offsets still point into the file. */
function withoutComments(text: string): string {
    const blank = (match: string) => match.replace(/[^\n]/g, " ");
    return text.replace(/\/\*[\s\S]*?\*\//g, blank).replace(/(^|[ \t;{}),])\/\/[^\n]*/gm, (match, lead: string) => lead + blank(match.slice(lead.length)));
}

const SOURCES = [...walk(path.join(ROOT, "src")), ...walk(path.join(ROOT, "scripts"))].map((file) => ({
    file: path.relative(ROOT, file),
    text: withoutComments(readFileSync(file, "utf8")),
}));

/** The text of a call's argument list, from the "(" at `open`, brackets matched (strings and templates included). */
function argumentsOf(text: string, open: number): string {
    let depth = 0;
    let quote: string | null = null;
    for (let i = open; i < text.length; i += 1) {
        const c = text[i];
        if (quote) {
            if (c === "\\") i += 1;
            else if (c === quote) quote = null;
            continue;
        }
        if (c === '"' || c === "'" || c === "`") quote = c;
        else if (c === "(") depth += 1;
        else if (c === ")") {
            depth -= 1;
            if (depth === 0) return text.slice(open + 1, i);
        }
    }
    return text.slice(open + 1);
}

// ---------------------------------------------------------------------------------------------------------------------
// 1. Every call site names itself.

test("every anthropicClient() call names its feature", () => {
    const missing: string[] = [];
    let calls = 0;
    for (const {file, text} of SOURCES) {
        if (file === "src/lib/anthropic-keys.ts") continue;
        for (const match of text.matchAll(/(?<![\w.])anthropicClient\(/g)) {
            if (/function anthropicClient|import /.test(text.slice(Math.max(0, match.index - 20), match.index))) continue;
            calls += 1;
            const args = argumentsOf(text, match.index + match[0].length - 1);
            if (!/\bfeature\s*:\s*["'`]/.test(args)) missing.push(`${file}: ${args.replace(/\s+/g, " ").slice(0, 80)}`);
        }
    }
    assert.ok(calls >= 15, `expected to find the Claude call sites (found ${calls})`);
    assert.deepEqual(missing, [], "anthropicClient({feature: \"area/name\"}) is required: an unnamed Claude call is logged as unattributed");
});

test("no code builds a Claude client around the shared one", () => {
    const direct = SOURCES.filter(({file, text}) => file !== "src/lib/anthropic-keys.ts" && /new Anthropic\(/.test(text)).map(({file}) => file);
    assert.deepEqual(direct, [], "use anthropicClient({feature}), which names the call and carries the key fallback");
});

/** Hosts whose calls the ledger prices (src/lib/ai-usage-core.ts HOSTS). */
const AI_HOSTS = /api\.anthropic\.com|api\.openai\.com|generativelanguage\.googleapis\.com|api\.elevenlabs\.io|texttospeech\.googleapis\.com/;

/** Files allowed to reach an AI host without aiFetch, and why. Adding a file here is a decision, not a habit. */
const ALLOWED_RAW = new Map<string, string>([
    ["src/lib/ai-usage-core.ts", "the host table itself"],
    ["src/lib/ai-spend.ts", "the Anthropic and OpenAI cost-report reads: free admin GETs, never priced"],
    ["src/lib/api-status.ts", "every probe runs inside probe(), which names it admin/api-status"],
    ["src/lib/api-status-core.ts", "reply classification only, no request"],
    ["src/lib/anthropic-keys.ts", "the client every Claude call goes through"],
]);

test("every request to a paid AI host is named: aiFetch, anthropicClient or a named job", () => {
    const bare: string[] = [];
    for (const {file, text} of SOURCES) {
        if (file.startsWith("scripts/")) continue; // a script's frame names it (featureFromStack: scripts/<name>)
        if (!AI_HOSTS.test(text) || ALLOWED_RAW.has(file)) continue;
        const named = /aiFetch\(|anthropicClient\(|runWithAiFeature\(/.test(text);
        if (!named) bare.push(file);
        // And no bare fetch( straight at the host.
        for (const match of text.matchAll(/(?<![\w.])fetch\(/g)) {
            const near = text.slice(match.index, match.index + 260);
            if (AI_HOSTS.test(near)) bare.push(`${file}: fetch( at offset ${match.index} goes straight to an AI host`);
        }
    }
    assert.deepEqual(bare, [], "wrap the call: aiFetch(\"area/name\")(url, init)");
});

test("the feature names in the code are well formed", () => {
    const bad: string[] = [];
    let found = 0;
    for (const {file, text} of SOURCES) {
        for (const match of text.matchAll(/(?:\bfeature\s*:|aiFetch\()\s*"([^"]*)"/g)) {
            found += 1;
            try {
                assertAiFeature(match[1]);
            } catch {
                bad.push(`${file}: ${match[1]}`);
            }
        }
    }
    assert.ok(found >= 25, `expected the named call sites (found ${found})`);
    assert.deepEqual(bad, []);
});

// ---------------------------------------------------------------------------------------------------------------------
// 2. The name is on the request itself, not in the stack.

test("the store is shared by every copy of the context module (the bug that hid the job names in production)", () => {
    const key = Symbol.for("animaldex.aiFeatureStorage");
    runWithAiFeature("blog-generator/auto-generate", () => {
        // A second bundle's copy of the module finds the same store through the registered symbol.
        const store = (globalThis as Record<symbol, {getStore(): string | undefined}>)[key];
        assert.equal(store?.getStore(), "blog-generator/auto-generate");
    });
});

test("anthropicClient names the request when it is made, in a callback with no useful stack", async () => {
    const seen: Array<string | null> = [];
    const spy = (async () => {
        seen.push(currentAiFeature());
        return new Response(JSON.stringify({id: "m", type: "message", role: "assistant", model: "claude-haiku-5-5", content: [{type: "text", text: "hi"}], stop_reason: "end_turn", usage: {input_tokens: 1, output_tokens: 1}}), {status: 200, headers: {"content-type": "application/json"}});
    }) as typeof fetch;
    const client = anthropicClient({apiKey: "test-key", fetch: spy, maxRetries: 0, feature: "test/named"});
    // Started from a timer, as a stream callback or an after-the-response job is: nothing of the request is on the stack.
    await new Promise<void>((resolve, reject) => setTimeout(() => {
        client.messages.create({model: "claude-haiku-5-5", max_tokens: 5, messages: [{role: "user", content: "hi"}]}).then(() => resolve(), reject);
    }, 1));
    assert.deepEqual(seen, ["test/named"]);
    assert.equal(currentAiFeature(), null, "the name does not leak past the request");
});

test("a job's own, more specific name beats the client's", async () => {
    const seen: Array<string | null> = [];
    const spy = (async () => {
        seen.push(currentAiFeature());
        return new Response("{}", {status: 200});
    }) as typeof fetch;
    await runWithAiFeature("blog-generator/images", () => aiFetch("blog-generator/claude", spy)("https://api.anthropic.com/v1/messages", {method: "POST"}));
    await aiFetch("blog-generator/claude", spy)("https://api.anthropic.com/v1/messages", {method: "POST"});
    assert.deepEqual(seen, ["blog-generator/images", "blog-generator/claude"]);
});

test("a call with no name is refused at the type and at run time", () => {
    assert.throws(() => anthropicClient({apiKey: "k"} as unknown as Parameters<typeof anthropicClient>[0]), /AI feature name required/);
    assert.throws(() => aiFetch("Not A Name"), /AI feature name required/);
    assert.throws(() => aiFetch(""), /AI feature name required/);
});

// ---------------------------------------------------------------------------------------------------------------------
// 3. The ledger row, end to end (the logger around a fake fetch; production-shaped stacks).

const CHUNK_ONLY_STACK = "Error\n    at wrapped (/app/.next/server/chunks/8812.js:1:200)\n    at async runJob (/app/.next/server/chunks/4471.js:1:9000)\n    at async /app/node_modules/next/dist/server/lib/patch-fetch.js:40:1";

function claudeReply() {
    return new Response(JSON.stringify({type: "message", model: "claude-opus-5-5", usage: {input_tokens: 100, cache_read_input_tokens: 50, output_tokens: 20}}), {status: 200, headers: {"content-type": "application/json"}});
}

test("a named Claude call lands in the ledger under its feature; an unnamed one is flagged", async () => {
    const rows: Array<Record<string, unknown>> = [];
    const logging = makeLoggingFetch((async () => claudeReply()) as typeof fetch, {
        source: "prod",
        persist: async (row) => void rows.push(row),
        stack: () => CHUNK_ONLY_STACK,
    });
    const untagged: string[] = [];
    const stop = onUntaggedAiCall((detail) => untagged.push(`${detail.provider}${detail.path}`));
    const quiet = console.error;
    const errors: string[] = [];
    console.error = (...args: unknown[]) => void errors.push(args.join(" "));
    try {
        const client = anthropicClient({apiKey: "k", fetch: logging, maxRetries: 0, feature: "ask/answer"});
        await client.messages.create({model: "claude-opus-5-5", max_tokens: 5, messages: [{role: "user", content: "hi"}]});
        // The same kind of call straight through the logger, with nothing naming it and a stack of chunks only.
        await logging("https://api.anthropic.com/v1/messages", {method: "POST", body: JSON.stringify({model: "claude-opus-5-5"})});
        await new Promise((resolve) => setTimeout(resolve, 30));
    } finally {
        console.error = quiet;
        stop();
    }
    assert.deepEqual(rows.map((row) => row.feature), ["web:prod:ask/answer", "web:prod:unattributed"]);
    assert.deepEqual(untagged, ["anthropic/v1/messages"], "only the unnamed call is reported");
    assert.match(errors.join("\n"), /UNTAGGED anthropic call/);
});

test("no Claude, OpenAI, Gemini or voice call in the code can reach the ledger unnamed in production", () => {
    // The structural guarantee behind the three scans above: the logger's fallback (the stack) is only ever read in
    // a dev server or a script, where it names the file; a production build has chunks, so it is the call site's name
    // or nothing. If this assertion changes, so must the scans.
    assert.match(readFileSync(path.join(ROOT, "src/lib/ai-usage.ts"), "utf8"), /const named = currentAiFeature\(\) \?\? featureFromStack\(stack\);/);
});

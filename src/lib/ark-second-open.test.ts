import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import path from "node:path";
import test from "node:test";
import {brotliDecompressSync, gunzipSync} from "node:zlib";
import {arkCompress} from "@/lib/ark-encoded-body";

/** What a second open of the apps' Ark panel asks for again, and what a signed-in reader's `/api/ark/voyage` costs on the wire. */

const root = path.resolve(__dirname, "../..");
type Rule = {source: string; has?: Array<{type: string; key: string}>; headers: Array<{key: string; value: string}>};
const rulesOf = () => (createRequire(__filename)(path.join(root, "next.config.js")) as {headers: () => Promise<Rule[]>}).headers();
const KEPT = "public, max-age=31536000, immutable";

/** The pattern of a `/ark/:file(a|b).json` or literal source. */
function pattern(source: string): RegExp {
    return new RegExp(`^${source.replace(/\./g, "\\.").replace(/:file\(([^)]*)\)/, "(?:$1)")}$`);
}

test("every versioned file the panel reads beside its scripts is kept for good; the same address without a version is not", async () => {
    const script = readFileSync(path.join(root, "scripts/build-ark-bundle.mjs"), "utf8");
    const lazy = Array.from(script.matchAll(/out: "([a-z0-9-]+\.json)"/g), (m) => `/ark/${m[1]}`);
    assert.ok(lazy.length >= 4, "the build's lazy data files are named");
    const kept = (await rulesOf()).filter((rule) => rule.headers.some((h) => h.key === "Cache-Control" && h.value === KEPT));
    for (const file of [...lazy, "/ark/ark-ui.css", "/ark/positions-atlas.json"]) {
        const rules = kept.filter((rule) => !rule.source.includes("[^/]+") && pattern(rule.source).test(file));
        assert.equal(rules.length, 1, `${file} has one keep-for-good rule`);
        assert.deepEqual(rules[0].has, [{type: "query", key: "v"}], `${file}: only with ?v=`);
    }
});

test("the entry page has no rule of its own: it is asked again on every open, so a deploy shows at once", async () => {
    for (const rule of await rulesOf()) assert.doesNotMatch(rule.source, /embed/, rule.source);
});

test("arkCompress: brotli and gzip of the same bytes", async () => {
    const json = Buffer.from(JSON.stringify({animals: Array.from({length: 500}, (_, id) => ({id, mine: id === 3}))}));
    assert.deepEqual(brotliDecompressSync(await arkCompress(json, "br")), json);
    assert.deepEqual(gunzipSync(await arkCompress(json, "gzip")), json);
});

test("a signed-in answer is never stored and never goes through the shared anonymous body", () => {
    const route = readFileSync(path.join(root, "src/app/api/ark/voyage/route.ts"), "utf8");
    const signedIn = route.slice(route.indexOf("if (requestHasSupabaseAuthCookie"), route.indexOf("// Anonymous: the same bytes"));
    assert.match(signedIn, /"private, no-store"/);
    assert.doesNotMatch(signedIn, /anonymousBody|ANONYMOUS_CACHE|ETag|public,/);
});

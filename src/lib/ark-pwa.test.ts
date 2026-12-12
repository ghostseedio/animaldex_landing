import assert from "node:assert/strict";
import {existsSync, readFileSync} from "node:fs";
import test from "node:test";
import vm from "node:vm";

/** GROWTH item 5: the installable Ark. Opens /ark in its own window; the worker never serves anything live. */

const manifest = JSON.parse(readFileSync("public/site.webmanifest", "utf8"));
const worker = readFileSync("public/ark-sw.js", "utf8");

test("the manifest: installable, opens the Ark standalone, real icons of the sizes asked", () => {
    assert.equal(manifest.display, "standalone");
    assert.match(manifest.start_url, /^\/ark(\?|$)/);
    assert.equal(manifest.id, "/ark");
    for (const [size, purpose] of [["192x192", "any"], ["512x512", "any"], ["512x512", "maskable"]]) {
        const icon = manifest.icons.find((entry: {sizes: string; purpose?: string}) => entry.sizes === size && entry.purpose === purpose);
        assert.ok(icon, `${size} ${purpose}`);
        // (The icon URLs carry a `?v=` cache-buster since the logo rollout of 12-10; the file is the path before it.)
        assert.ok(existsSync(`public${String(icon.src).split("?")[0]}`), icon.src);
    }
    assert.ok(existsSync("public/ark-offline.html"));
});

type Listener = (event: {request?: {mode: string; method: string; url: string}; respondWith?: (r: unknown) => void; waitUntil?: (p: Promise<unknown>) => void}) => void;

test("the worker: answers only a failed page load (the offline page), never a live read", async () => {
    const listeners: Record<string, Listener> = {};
    const cached: string[] = [];
    const context = {
        self: {addEventListener: (name: string, fn: Listener) => (listeners[name] = fn), skipWaiting: () => undefined, clients: {claim: () => undefined}},
        caches: {open: async () => ({add: async (request: {url: string}) => cached.push(request.url)}), keys: async () => [], delete: async () => true, match: async (url: string) => ({offline: url})},
        fetch: async () => {
            throw new Error("offline");
        },
        Request: class {
            constructor(public url: string) {}
        },
        Response: {error: () => ({error: true})},
        Promise
    };
    vm.runInNewContext(worker, context);
    let installed: Promise<unknown> | null = null;
    listeners.install({waitUntil: (p) => (installed = p)});
    await installed;
    assert.deepEqual(cached, ["/ark-offline.html"], "one file cached, the offline page");
    for (const request of [{mode: "cors", method: "GET", url: "/api/ark/voyage"}, {mode: "no-cors", method: "GET", url: "/ark/assets/x.glb"}, {mode: "navigate", method: "POST", url: "/ark"}]) {
        let answered = false;
        listeners.fetch({request, respondWith: () => (answered = true)});
        assert.equal(answered, false, request.url);
    }
    let answer: Promise<unknown> | null = null;
    listeners.fetch({request: {mode: "navigate", method: "GET", url: "/ark?from=app"}, respondWith: (r) => (answer = r as Promise<unknown>)});
    assert.deepEqual(await answer, {offline: "/ark-offline.html"});
    assert.ok(!/\.put\(/.test(worker), "nothing is ever written to the cache but the offline page");
});

test("registered by the Ark page with scope /ark; the worker and manifest are never cached long", () => {
    assert.match(readFileSync("src/app/[locale]/(composited)/ark/ark-growth.tsx", "utf8"), /serviceWorker\.register\("\/ark-sw\.js", \{scope: "\/ark"\}\)/);
    assert.match(readFileSync("next.config.js", "utf8"), /source: "\/:file\(ark-sw\\\\\.js\|site\\\\\.webmanifest\)"/);
});

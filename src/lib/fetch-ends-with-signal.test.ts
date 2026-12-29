/** Every request of the server ends with its time limit (`fetch-ends-with-signal.ts`), whatever Node makes of it. */
import {after, test} from "node:test";
import assert from "node:assert/strict";
import {getEventListeners, once} from "node:events";
import {createServer} from "node:http";
import type {AddressInfo} from "node:net";
import {gzipSync} from "node:zlib";
import {endsWithItsSignal, installFetchEndsWithSignal} from "@/lib/fetch-ends-with-signal";

// (A server is always up. Here nothing else would be, and a time limit does not keep a process going.)
const open = setInterval(() => undefined, 1000);
after(() => clearInterval(open));

const limit = {name: "TimeoutError"};
const never = () => new Promise<never>(() => undefined);
/** Node's answer when it loses a request: the head is there, and the rest neither comes nor fails. */
const lost: typeof fetch = async () => new Response(new ReadableStream({pull: never}), {status: 200});

test("an answer that never ends is given up at the time limit, however it is read, and so is one that never begins", {timeout: 5000}, async () => {
    for (const read of ["arrayBuffer", "blob", "json", "text"] as const) {
        const response = await endsWithItsSignal(lost)("https://x.test", {signal: AbortSignal.timeout(20)});
        await assert.rejects(response[read](), limit, read);
        const copied = (await endsWithItsSignal(lost)("https://x.test", {signal: AbortSignal.timeout(20)})).clone();
        await assert.rejects(copied[read](), limit, `${read} of a copy`);
    }
    await assert.rejects(endsWithItsSignal(never)("https://x.test", {signal: AbortSignal.timeout(20)}), limit);
    await assert.rejects(endsWithItsSignal(never)(new Request("https://x.test", {signal: AbortSignal.timeout(20)})), limit, "a limit that comes with the request itself");
});

test("an answer in time is the answer, and leaves nothing behind; without a limit nothing is touched", async () => {
    const plain = new Response("{}");
    assert.equal(await endsWithItsSignal(async () => plain)("https://x.test"), plain);
    assert.ok(!Object.hasOwn(plain, "json"));
    const {signal} = new AbortController();
    const response = await endsWithItsSignal(async () => new Response("{\"n\":1}", {status: 201, headers: {"x-kept": "yes"}}))("https://x.test", {signal});
    assert.deepEqual([response.status, response.headers.get("x-kept"), await response.clone().text(), await response.json()], [201, "yes", "{\"n\":1}", {n: 1}]);
    await new Promise((done) => setImmediate(done));
    assert.equal(getEventListeners(signal, "abort").length, 0);
    await assert.rejects(endsWithItsSignal(async () => { throw new TypeError("fetch failed"); })("https://x.test", {signal}), {message: "fetch failed"});
});

test("the case Node 22.13 loses: everything has arrived, and the limit falls while it is being unpacked", {timeout: 30_000}, async (t) => {
    const body = gzipSync(JSON.stringify(Array.from({length: 20_000}, (_, id) => ({id, text: `${"x".repeat(20)}${Math.random()}`}))));
    const server = createServer((_, response) => {
        response.writeHead(200, {"Content-Encoding": "gzip"});
        response.end(body);
    }).listen(0);
    t.after(() => {
        server.closeAllConnections();
        server.close();
    });
    await once(server, "listening");
    const address = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
    const unpacked: number[] = [];
    for (let i = 0; i < 9; i++) {
        const response = await fetch(address);
        const from = performance.now();
        await response.arrayBuffer();
        unpacked.push(performance.now() - from);
    }
    const whole = unpacked.sort((a, b) => a - b)[4];
    // Node on its own lost about one in three of the requests stopped near the middle.
    const ask = endsWithItsSignal(fetch);
    let ended = 0;
    for (let share = 0.3; share < 0.7; share += 0.01) {
        const stop = new AbortController();
        const response = await ask(address, {signal: stop.signal});
        const from = performance.now();
        const read = response.arrayBuffer().then(() => ended++, () => ended++);
        const tick = (): void => {
            if (performance.now() - from < whole * share) setImmediate(tick);
            else stop.abort();
        };
        tick();
        await read;
    }
    assert.ok(ended >= 40, "each has an end");
});

test("it is installed once", () => {
    const before = globalThis.fetch;
    installFetchEndsWithSignal();
    const installed = globalThis.fetch;
    installFetchEndsWithSignal();
    assert.notEqual(installed, before);
    assert.equal(globalThis.fetch, installed);
    globalThis.fetch = before;
});

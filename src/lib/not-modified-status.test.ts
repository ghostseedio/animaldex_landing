import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import http from "node:http";
import type {AddressInfo} from "node:net";
import {join} from "node:path";
import {test} from "node:test";
import {setTimeout as pause} from "node:timers/promises";
import {installPageStatus} from "@/lib/not-modified-status";

const MARK = '"the-page"';
const PAGE = "<h1>Animals</h1>";

/** A server that does what Next 13.5 does: it answers, and afterwards stores the page under the code of that answer. */
async function siteThatStores(install: boolean) {
    const stored: number[] = [];
    const server = http.createServer((request, response) => {
        const known = request.headers["if-none-match"] === MARK;
        response.statusCode = known ? 304 : request.url === "/nowhere" ? 404 : stored[stored.length - 1] ?? 200;
        response.setHeader("ETag", MARK);
        response.end(known ? undefined : PAGE);
        void pause(20).then(() => stored.push(response.statusCode));
    });
    if (install) installPageStatus(server);
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    const ask = async (path: string, headers: Record<string, string> = {}) => {
        const answer = await new Promise<{status: number; body: string}>((done, failed) => {
            http.get({host: "127.0.0.1", port: (server.address() as AddressInfo).port, path, headers, agent: false}, (response) => {
                let body = "";
                response.on("data", (part) => { body += part; });
                response.on("end", () => done({status: response.statusCode ?? 0, body}));
            }).on("error", failed);
        });
        await pause(40);
        return answer;
    };
    return {stored, ask, close: () => new Promise((done) => server.close(done))};
}

test("a reader who has the page is told so, and the next reader still gets the page", async () => {
    const site = await siteThatStores(true);
    assert.deepEqual(await site.ask("/animals", {"If-None-Match": MARK}), {status: 304, body: ""});
    assert.deepEqual(await site.ask("/animals"), {status: 200, body: PAGE});
    assert.deepEqual(site.stored, [200, 200]);
    await site.close();
});

test("without it, one such reader empties the page for everybody (what this file is for)", async () => {
    const site = await siteThatStores(false);
    await site.ask("/animals", {"If-None-Match": MARK});
    assert.deepEqual(await site.ask("/animals"), {status: 304, body: ""});
    await site.close();
});

test("other answers keep their code", async () => {
    const site = await siteThatStores(true);
    assert.equal((await site.ask("/nowhere")).status, 404);
    assert.equal((await site.ask("/nowhere", {"If-None-Match": '"something-else"'})).status, 404);
    assert.deepEqual(site.stored, [404, 404]);
    await site.close();
});

test("the server puts it in place when it starts", () => {
    const start = readFileSync(join(process.cwd(), "src/instrumentation.ts"), "utf8");
    assert.match(start, /await import\("@\/lib\/not-modified-status"\);\s+installPageStatus\(\);/);
});

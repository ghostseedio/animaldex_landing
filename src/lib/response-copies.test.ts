/** A copy of an answer never closes the answer it was made of (`response-copies.ts`). */
import {test} from "node:test";
import assert from "node:assert/strict";
import {once} from "node:events";
import {readFileSync} from "node:fs";
import {createServer} from "node:http";
import type {AddressInfo} from "node:net";
import {setFlagsFromString} from "node:v8";
import {runInNewContext} from "node:vm";
import {gzipSync} from "node:zlib";
import {endsWithItsSignal} from "@/lib/fetch-ends-with-signal";
import {holdsItsCopy, installResponseCopies} from "@/lib/response-copies";

// The clean-up of the memory, by hand. On a busy server it comes by itself, between two reads of one page.
setFlagsFromString("--expose_gc");
const cleanUp = runInNewContext("gc") as () => void;
const moment = () => new Promise((done) => setTimeout(done, 5));

/** What React does for a page that asks one question four times: each copy is read and thrown away before the next is made. */
async function asksFourTimes(kept: Response, copyOf: (answer: Response) => Response): Promise<unknown[]> {
    const read: unknown[] = [];
    for (let i = 0; i < 4; i++) {
        read.push(await copyOf(kept).json());
        await moment();
        cleanUp();
        await moment();
    }
    return read;
}

test("an answer gives a copy to everybody who asks, whatever became of the copies before", async () => {
    // (With Node 22.13.0's own `clone` each of these fails at the second copy.)
    const clone = holdsItsCopy(Response.prototype.clone);
    for (let i = 0; i < 8; i++) {
        assert.deepEqual(await asksFourTimes(new Response("{\"user\":\"a\"}"), (answer) => clone.call(answer)), Array(4).fill({user: "a"}));
    }
});

test("so it is on the server: answers from the net, packed or not, with a time limit and without, also a copy of a copy", {timeout: 30_000}, async (t) => {
    const own = Response.prototype.clone;
    t.after(() => {
        Response.prototype.clone = own;
        delete (globalThis as {__adexResponseCopies?: true}).__adexResponseCopies;
    });
    installResponseCopies();
    const installed = Response.prototype.clone;
    installResponseCopies();
    assert.notEqual(installed, own);
    assert.equal(Response.prototype.clone, installed, "once");

    const server = createServer((request, response) => {
        const packed = request.url === "/packed";
        response.writeHead(200, packed ? {"Content-Encoding": "gzip"} : {});
        response.end(packed ? gzipSync("{\"user\":\"a\"}") : "{\"user\":\"a\"}");
    }).listen(0);
    t.after(() => {
        server.closeAllConnections();
        server.close();
    });
    await once(server, "listening");
    const ask = endsWithItsSignal(fetch);
    for (const path of ["/plain", "/packed"]) {
        const address = `http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`;
        for (const init of [undefined, {signal: AbortSignal.timeout(20_000)}]) {
            const kept = await ask(address, init);
            assert.deepEqual(await asksFourTimes(kept, (answer) => answer.clone()), Array(4).fill({user: "a"}), path);
            assert.deepEqual(await asksFourTimes(kept.clone(), (answer) => answer.clone()), Array(4).fill({user: "a"}), `${path}, copies of a copy`);
            assert.deepEqual(await kept.json(), {user: "a"}, "and the answer itself can still be read");
        }
    }
});

test("it is there from the start of the server", () => {
    assert.match(readFileSync("src/instrumentation.ts", "utf8"), /installResponseCopies\(\)/);
});

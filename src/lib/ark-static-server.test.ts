import assert from "node:assert/strict";
import {mkdtemp, mkdir, rm, writeFile, readFile} from "node:fs/promises";
import http from "node:http";
import {tmpdir} from "node:os";
import path from "node:path";
import test from "node:test";
import {brotliCompressSync} from "node:zlib";
import {arkPrecompressed, installArkStatic} from "@/lib/ark-static-server";

/** The server's own step before Next (src/lib/ark-static-server.ts), on a plain server standing in for Next. */

const script = Buffer.from("var ark = 1;\n".repeat(500));

async function publicDir() {
    const dir = await mkdtemp(path.join(tmpdir(), "ark-static-"));
    await mkdir(path.join(dir, "ark"));
    await writeFile(path.join(dir, "ark/good.js"), script);
    await writeFile(path.join(dir, "ark/good.js.br"), brotliCompressSync(script));
    await writeFile(path.join(dir, "ark/stale.js"), script);
    await writeFile(path.join(dir, "ark/stale.js.br"), brotliCompressSync(Buffer.from("old")));
    await writeFile(path.join(dir, "ark/broken.js"), script);
    await writeFile(path.join(dir, "ark/broken.js.br"), "not brotli");
    await writeFile(path.join(dir, "ark/orphan.js.br"), brotliCompressSync(script));
    await writeFile(path.join(dir, "ark/plain.js"), script);
    return dir;
}

test("only a .br that decompresses to its script's exact bytes is served", async () => {
    const dir = await publicDir();
    assert.deepEqual(Array.from(await arkPrecompressed(dir)), ["/ark/good.js"]);
    assert.equal((await arkPrecompressed(path.join(dir, "nowhere"))).size, 0);
    await rm(dir, {recursive: true});
});

test("a brotli reader is pointed at the .br; everyone else and everything else is as before; errors are not cached", async () => {
    const dir = await publicDir();
    const server = http.createServer(async (request, response) => {
        const [pathname] = (request.url ?? "").split("?");
        response.setHeader("x-asked", request.url ?? "");
        try {
            const body = await readFile(path.join(dir, pathname));
            response.end(body);
        } catch {
            response.setHeader("Cache-Control", "public, max-age=31536000, immutable");
            response.statusCode = 404;
            response.end("no");
        }
    });
    installArkStatic(dir, server);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const {port} = server.address() as {port: number};
    const get = (url: string, accept: string) => new Promise<{status: number; headers: http.IncomingHttpHeaders; body: Buffer}>((resolve, reject) => {
        http.get({port, host: "127.0.0.1", path: url, headers: {"accept-encoding": accept}}, (response) => {
            const chunks: Buffer[] = [];
            response.on("data", (chunk) => chunks.push(chunk));
            response.on("end", () => resolve({status: response.statusCode!, headers: response.headers, body: Buffer.concat(chunks)}));
        }).on("error", reject);
    });
    try {
        for (let i = 0; i < 100 && (await get("/ark/good.js", "br")).headers["content-encoding"] !== "br"; i++) await new Promise((r) => setTimeout(r, 20));
        const br = await get("/ark/good.js?v=1", "gzip, deflate, br");
        assert.equal(br.headers["x-asked"], "/ark/good.js.br?v=1");
        assert.equal(br.headers["content-encoding"], "br");
        assert.equal(br.headers["cache-control"], "public, max-age=31536000, immutable");
        assert.equal(br.headers.vary, "Accept-Encoding");
        assert.deepEqual(br.body, await readFile(path.join(dir, "ark/good.js.br")));
        assert.equal((await get("/ark/good.js", "br")).headers["cache-control"], "public, no-cache");
        for (const [url, accept] of [["/ark/good.js?v=1", "gzip"], ["/ark/good.js?v=1", "br;q=0, gzip"], ["/ark/stale.js?v=1", "br"], ["/ark/broken.js?v=1", "br"], ["/ark/plain.js?v=1", "br"]]) {
            const r = await get(url, accept);
            assert.equal(r.headers["x-asked"], url, `${url} ${accept}`);
            assert.equal(r.headers["content-encoding"], undefined, `${url} ${accept}`);
            assert.deepEqual(r.body, script);
        }
        const missing = await get("/ark/nonexistent.js?v=1", "br");
        assert.equal(missing.status, 404);
        assert.equal(missing.headers["cache-control"], "no-store");
        // Outside /ark/ nothing is touched.
        assert.equal((await get("/other.js", "br")).headers["cache-control"], "public, max-age=31536000, immutable");
    } finally {
        server.close();
        await rm(dir, {recursive: true});
    }
});

test("the build writes the copies only for the image, and the server installs them", async () => {
    const root = path.resolve(__dirname, "../..");
    const build = await readFile(path.join(root, "scripts/build-ark-bundle.mjs"), "utf8");
    assert.match(build, /precompressArk\(path\.join\(root, "public\/ark"\), process\.env\.ARK_STAMP_EMBED === "1"\)/);
    assert.match(await readFile(path.join(root, "src/instrumentation.ts"), "utf8"), /installArkStatic\(\)/);
    const {ARK_PRECOMPRESSED, precompressArk} = await import("../../scripts/ark-precompress.mjs");
    const dir = await mkdtemp(path.join(tmpdir(), "ark-pack-"));
    for (const name of ARK_PRECOMPRESSED) await writeFile(path.join(dir, name), script);
    await precompressArk(dir, true);
    for (const name of ARK_PRECOMPRESSED) await writeFile(path.join(dir, name), script);
    await mkdir(path.join(dir, "ark"));
    await precompressArk(dir, false);
    for (const name of ARK_PRECOMPRESSED) await assert.rejects(readFile(path.join(dir, `${name}.br`)), `a leftover ${name}.br is removed`);
    await rm(dir, {recursive: true});
});

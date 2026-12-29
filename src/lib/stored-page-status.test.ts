import assert from "node:assert/strict";
import {mkdtempSync, promises as files, readFileSync, rmSync, mkdirSync} from "node:fs";
import {tmpdir} from "node:os";
import {dirname, join} from "node:path";
import {after, before, test} from "node:test";
import {IncrementalCache} from "next/dist/server/lib/incremental-cache";
import {installStoredPageStatus} from "@/lib/stored-page-status";

// Next's own store, as the live server uses it: pages go to a folder and to memory.
const folder = mkdtempSync(join(tmpdir(), "stored-pages-"));
const nextFiles = {
    readFile: (file: string, how: BufferEncoding) => files.readFile(file, how),
    readFileSync: (file: string) => readFileSync(file, "utf8"),
    writeFile: (file: string, what: string | Buffer) => files.writeFile(file, what),
    mkdir: (where: string) => files.mkdir(where, {recursive: true}),
    stat: (file: string) => files.stat(file),
};
const store = () => new IncrementalCache({
    fs: nextFiles, dev: false, appDir: true, flushToDisk: true, serverDistDir: folder, requestHeaders: {},
    getPrerenderManifest: () => ({version: 4, routes: {}, dynamicRoutes: {}, notFoundRoutes: [], preview: {previewModeId: "", previewModeSigningKey: "", previewModeEncryptionKey: ""}}),
} as unknown as ConstructorParameters<typeof IncrementalCache>[0]);
const page = (status?: number, pageData = '0:["the page"]') => ({kind: "PAGE" as const, html: "<h1>Animals</h1>", pageData, headers: {}, status}) as unknown as Parameters<IncrementalCache["set"]>[1];
const statusAfterStoring = async (address: string, ...what: Parameters<typeof page>) => {
    const site = store();
    await site.set(address, page(...what), {revalidate: 60});
    const kept = (await site.get(address))?.value as {html: string; status?: number};
    assert.equal(kept.html, "<h1>Animals</h1>");
    return kept.status;
};

before(() => mkdirSync(join(folder, "app"), {recursive: true}));
after(() => rmSync(folder, {recursive: true, force: true}));

test("Next keeps a page under any code it is given (what this file is for)", async () => {
    assert.equal(await statusAfterStoring("/before", 304), 304);
    assert.equal(await statusAfterStoring("/before", 404), 404);
});

test("a page is stored under its own code, not under that of an earlier answer", async () => {
    await installStoredPageStatus();
    assert.equal(await statusAfterStoring("/animals", 200), 200);
    assert.equal(await statusAfterStoring("/animals", 304), 200);
    // There was nothing here, and now there is.
    assert.equal(await statusAfterStoring("/blog/published-today", 404), 200);
    // There is nothing here: the page says so itself.
    assert.equal(await statusAfterStoring("/nowhere", 404, '2:E{"digest":"NEXT_NOT_FOUND"}'), 404);
    const site = store();
    await site.set("/gone", null, {revalidate: 60});
    assert.equal((await site.get("/gone"))?.value ?? null, null);
});

test("the server puts it in place before it stores anything", () => {
    const start = readFileSync(join(process.cwd(), "src/instrumentation.ts"), "utf8");
    assert.match(start, /await import\("@\/lib\/stored-page-status"\);\s+await installStoredPageStatus\(\);/);
    // (The image build tries it on the finished image: .github/workflows/build-selfhost-image.yml.)
    // Next still stores the code of the answer, and still runs instrumentation.ts before it handles a request.
    const server = dirname(require.resolve("next/dist/server/base-server"));
    assert.match(readFileSync(join(server, "base-server.js"), "utf8"), /status: isAppPath \? res\.statusCode : undefined/);
    assert.match(readFileSync(join(server, "next-server.js"), "utf8"), /async prepareImpl\(\) \{[\s\S]{0,700}instrumentationHook\.register/);
});

import assert from "node:assert/strict";
import {existsSync, mkdtempSync, promises as files, readFileSync, rmSync, mkdirSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {dirname, join} from "node:path";
import {after, before, test} from "node:test";
import {permanentRedirect, redirect} from "next/dist/client/components/redirect";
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

/** What Next stores for a page that leads to another address: its empty shell, and the error of `redirect` in the page's data. */
const SHELL = '<!DOCTYPE html><html id="__next_error__"><head></head><body></body></html>';
const errorLine = (leave: () => never) => {
    try { leave(); } catch (error) { return `6:E${JSON.stringify({digest: (error as {digest: string}).digest})}\n`; }
};
const forward = (leave: () => never, status?: number) => ({...page(status, `0:["the site around it"]\n${errorLine(leave)}`), html: SHELL}) as unknown as Parameters<IncrementalCache["set"]>[1];
const toTheCat = () => permanentRedirect("/talk/domestic-cat");
/** What the server is given for an address, and with it answers. */
const answer = async (site: IncrementalCache, address: string) => {
    const {kind, status, headers} = (await site.get(address))?.value as {kind: string; status?: number; headers?: Record<string, string>};
    return {kind, status, to: headers?.location, lasts: headers?.["cache-control"]};
};
const isTheForward = {kind: "ROUTE", status: 308, to: "/talk/domestic-cat", lasts: "s-maxage=60, stale-while-revalidate"};

before(() => mkdirSync(join(folder, "app"), {recursive: true}));
after(() => rmSync(folder, {recursive: true, force: true}));

test("Next keeps a page under any code it is given, and a forward without its target (what this file is for)", async () => {
    assert.equal(await statusAfterStoring("/before", 304), 304);
    assert.equal(await statusAfterStoring("/before", 404), 404);
    const site = store();
    await site.set("/talk/before", forward(toTheCat, 308), {revalidate: 60});
    assert.deepEqual(await answer(site, "/talk/before"), {kind: "PAGE", status: 308, to: undefined, lasts: undefined});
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

test("a stored forward names its target to everybody, and is stored as the page it is", async () => {
    const site = store();
    await site.set("/talk/cat", forward(toTheCat, 308), {revalidate: 60});
    assert.deepEqual(await answer(site, "/talk/cat"), isTheForward);
    await site.set("/for-now", forward(() => redirect("/id/talk/lion?from=cat#top"), 307), {revalidate: false});
    assert.deepEqual(await answer(site, "/for-now"), {kind: "ROUTE", status: 307, to: "/id/talk/lion?from=cat#top", lasts: "s-maxage=31536000, stale-while-revalidate"});
    // A header takes plain characters alone.
    await site.set("/far", forward(() => permanentRedirect("/talk/größe 100%25"), 308), {revalidate: 60});
    assert.equal((await answer(site, "/far")).to, "/talk/gr%C3%B6%C3%9Fe%20100%25");
    // The page cannot be drawn anew: Next stores what it was given once more. The files stay a page's, and so does the answer.
    const given = (await site.get("/talk/cat"))!.value;
    await site.set("/talk/cat", given, {revalidate: 60});
    assert.deepEqual(await answer(site, "/talk/cat"), isTheForward);
    assert.equal(existsSync(join(folder, "app/talk/cat.body")), false);
    assert.equal(readFileSync(join(folder, "app/talk/cat.html"), "utf8"), SHELL);
});

test("a forward drawn while building names its target too, though Next notes no code for it", async () => {
    mkdirSync(join(folder, "app/built"), {recursive: true});
    const {html, pageData} = forward(toTheCat) as unknown as {html: string; pageData: string};
    writeFileSync(join(folder, "app/built/cat.html"), html);
    writeFileSync(join(folder, "app/built/cat.rsc"), pageData);
    writeFileSync(join(folder, "app/built/cat.meta"), JSON.stringify({headers: {}}));
    const {kind, status, to} = await answer(store(), "/built/cat");
    assert.deepEqual({kind, status, to}, {kind: "ROUTE", status: 308, to: "/talk/domestic-cat"});
});

test("an address that leads elsewhere no more is an ordinary page again, whatever its words say", async () => {
    // A long text stands in a page's data as it was written, so a reader's own words can look like the line of a forward.
    const words = `5:T4f,${errorLine(() => permanentRedirect("https://example.com"))}`;
    for (const [address, code, data] of [["/a", 308, '0:["the page"]'], ["/b", 307, '0:["the page"]'], ["/c", 308, words], ["/d", 200, words]] as const) {
        const site = store();
        await site.set(address, page(code, data), {revalidate: 60});
        assert.deepEqual(await answer(site, address), {kind: "PAGE", status: 200, to: undefined, lasts: undefined}, address);
    }
    // A page that is missing has the same shell, and stays missing.
    const site = store();
    await site.set("/nothing", {...page(404, '6:E{"digest":"NEXT_NOT_FOUND"}'), html: SHELL} as Parameters<IncrementalCache["set"]>[1], {revalidate: 60});
    assert.deepEqual(await answer(site, "/nothing"), {kind: "PAGE", status: 404, to: undefined, lasts: undefined});
});

test("the server puts it in place before it stores anything", () => {
    const start = readFileSync(join(process.cwd(), "src/instrumentation.ts"), "utf8");
    assert.match(start, /await import\("@\/lib\/stored-page-status"\);\s+await installStoredPageStatus\(\);/);
    // (The image build tries it on the finished image: .github/workflows/build-selfhost-image.yml.)
    // Next still stores the code of the answer, and still runs instrumentation.ts before it handles a request.
    const server = dirname(require.resolve("next/dist/server/base-server"));
    assert.match(readFileSync(join(server, "base-server.js"), "utf8"), /status: isAppPath \? res\.statusCode : undefined/);
    assert.match(readFileSync(join(server, "next-server.js"), "utf8"), /async prepareImpl\(\) \{[\s\S]{0,700}instrumentationHook\.register/);
    // It still sends the headers of a stored route and nothing but the code of a stored page, and its empty shell still starts like that.
    const answering = readFileSync(join(server, "base-server.js"), "utf8");
    assert.match(answering, /cachedData\.kind === "ROUTE"\) \{\s+const headers = \{\s+\.\.\.cachedData\.headers\s+\};/);
    assert.match(answering, /if \(cachedData\.status\) \{\s+res\.statusCode = cachedData\.status;\s+\}\s+return \{\s+type: isDataReq \? "rsc" : "html"/);
    assert.match(readFileSync(join(server, "app-render/app-render.js"), "utf8"), /createElement\("html", \{\s+id: "__next_error__"\s+\}/);
});

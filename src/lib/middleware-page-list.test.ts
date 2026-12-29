import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {readFileSync} from "node:fs";
import path from "node:path";
import test from "node:test";
import {pathToFileURL} from "node:url";

const root = process.cwd();
const script = () => import(pathToFileURL(path.join(root, "scripts/shorten-middleware-page-list.mjs")).href) as Promise<{shortPageList: (file: string) => string}>;
const keys = {previewModeId: "id", previewModeSigningKey: "sign", previewModeEncryptionKey: "lock"};
const asNextWritesIt = (list: object) => `self.__PRERENDER_MANIFEST=${JSON.stringify(JSON.stringify(list))}`;
const read = (file: string) => JSON.parse(JSON.parse(file.replace("self.__PRERENDER_MANIFEST=", "")));

test("the middleware's page list keeps the draft mode's keys and leaves the pages out", async () => {
    const {shortPageList} = await script();
    const short = shortPageList(asNextWritesIt({version: 4, routes: {"/en/animals/lion": {srcRoute: "/[locale]/animals/[slug]"}}, dynamicRoutes: {"/x": {}}, notFoundRoutes: ["/y"], preview: keys}));
    assert.deepEqual(read(short), {version: 4, routes: {}, dynamicRoutes: {}, notFoundRoutes: [], preview: keys});
    assert.equal(shortPageList(short), short, "a second run changes nothing");
});

test("a list in another form stops the build instead of going out half understood", async () => {
    const {shortPageList} = await script();
    assert.throws(() => shortPageList("self.__SOMETHING_ELSE={}"));
    assert.throws(() => shortPageList(asNextWritesIt({version: 5, routes: {}})));
});

test("it is still needed, still safe, and still runs", () => {
    const next = readFileSync(path.join(root, "node_modules/next/dist/server/web/adapter.js"), "utf8");
    assert.match(next, /JSON\.parse\(self\.__PRERENDER_MANIFEST\)/, "Next no longer parses the list for every page view: delete the script");
    assert.deepEqual([...next.matchAll(/prerenderManifest\.(\w+)/g)].map((use) => use[1]), ["preview"], "the middleware reads more of the list than its preview keys");
    const scripts = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")).scripts as Record<string, string>;
    assert.equal(scripts.postbuild, "node scripts/shorten-middleware-page-list.mjs");
    let edge = "";
    try {
        edge = execFileSync("grep", ["-rlE", "runtime *= *[\"'](experimental-)?edge", "src/app"], {encoding: "utf8"});
    } catch { /* (grep found none) */ }
    assert.equal(edge, "", "an edge route reads this list too: look at what it needs first");
});

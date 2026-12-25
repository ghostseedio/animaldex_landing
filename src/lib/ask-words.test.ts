/**
 * The chat's words: not in the pages, read once when a chat opens or somebody comes near a control that opens one.
 * The loader, the route and the browser's store are the real ones; only the network is stood in for.
 */
import test, {beforeEach} from "node:test";
import assert from "node:assert/strict";
import {readFileSync, readdirSync} from "node:fs";
import {join} from "node:path";

for (const name of ["SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_URL"]) delete process.env[name];
const stub = (name: string, exports: unknown) => {
    const id = require.resolve(name);
    require.cache[id] = {id, filename: id, loaded: true, exports} as unknown as NodeModule;
};
stub("server-only", {});

let asked: string[] = [];
let answers: Array<() => Response> = [];
globalThis.fetch = (async (input: RequestInfo | URL) => {
    asked.push(String(input));
    return (answers.shift() ?? (() => new Response(JSON.stringify({close: "Close"}))))();
}) as typeof fetch;
beforeEach(() => {
    asked = [];
    answers = [];
});

const words = async (locale: string) => {
    const {GET} = await import("@/app/api/ask/words/route");
    return GET(new Request(`https://animaldex.app/api/ask/words?locale=${encodeURIComponent(locale)}`));
};

test("the route gives the words the Talk page is handed, in the language asked for", async () => {
    const {getAskDrawerLabels} = await import("@/loaders/ask-labels");
    const [en, id] = [await (await words("en")).json(), await (await words("id")).json()];
    assert.deepEqual(en, JSON.parse(JSON.stringify(await getAskDrawerLabels("en"))));
    assert.deepEqual(id, JSON.parse(JSON.stringify(await getAskDrawerLabels("id"))));
    assert.ok(en.send && id.send && en.companions && en.talk && en.usage.title);
    assert.notDeepEqual(en, id);
});

test("an unknown language gets the default one, and the answer is the same for everybody", async () => {
    const response = await words("../../etc");
    assert.equal(response.status, 200);
    assert.match(response.headers.get("cache-control") ?? "", /^public, /);
    assert.deepEqual(await response.json(), await (await words("en")).json());
    assert.doesNotMatch(readFileSync("src/app/api/ask/words/route.ts", "utf8"), /cookies|headers\(\)/);
});

test("the words travel compressed, and are the same words", async () => {
    const {GET} = await import("@/app/api/ask/words/route");
    const {brotliDecompressSync, gunzipSync} = await import("node:zlib");
    const plain = await (await words("en")).text();
    for (const [encoding, open] of [["br", brotliDecompressSync], ["gzip", gunzipSync]] as const) {
        const response = await GET(new Request("https://animaldex.app/api/ask/words?locale=en", {headers: {"Accept-Encoding": encoding}}));
        assert.equal(response.headers.get("content-encoding"), encoding);
        assert.equal(response.headers.get("vary"), "Accept-Encoding");
        const bytes = Buffer.from(await response.arrayBuffer());
        assert.ok(bytes.length * 2 < plain.length, `${encoding}: ${bytes.length} of ${plain.length}`);
        assert.equal(open(bytes).toString("utf8"), plain);
    }
});

test("the pill's words are the only ones a page carries", async () => {
    const {getAskLauncherWords} = await import("@/loaders/ask-labels");
    const pill = await getAskLauncherWords("en");
    assert.deepEqual(Object.keys(pill), ["launcher", "speakLauncher"]);
    assert.match(pill.speakLauncher, /\{animal\}/);
    const layout = readFileSync("src/app/[locale]/layout.tsx", "utf8");
    assert.match(layout, /<AskAnimalDexSurface words=\{launcherWords\} \/>/);
    assert.doesNotMatch(layout, /getAskDrawerLabels/);
});

test("the words are asked for once a language, however many ask", async () => {
    const {loadAskDrawerLabels} = await import("@/components/ask-animaldex/ask-labels-store");
    const [a, b] = await Promise.all([loadAskDrawerLabels("en"), loadAskDrawerLabels("en")]);
    assert.equal(a, b);
    assert.equal(await loadAskDrawerLabels("en"), a);
    assert.deepEqual(asked, ["/api/ask/words?locale=en"]);
});

test("a failed read is tried again; after three it gives up, and the next opening asks anew", async () => {
    const {loadAskDrawerLabels} = await import("@/components/ask-animaldex/ask-labels-store");
    const refused = () => new Response("{}", {status: 503});
    answers = [refused, refused, refused];
    await assert.rejects(loadAskDrawerLabels("id"));
    assert.equal(asked.length, 3);
    answers = [refused];
    assert.deepEqual(await loadAskDrawerLabels("id"), {close: "Close"});
    assert.equal(asked.length, 5);
});

test("every control that opens the chat says so, for the words to start as a finger comes near", () => {
    const files = (readdirSync("src", {recursive: true} as object) as unknown as string[]).filter((file) => file.endsWith(".tsx") && !file.includes("/dev/"));
    const openers = files.filter((file) => /askAboutAnimal\(/.test(readFileSync(join("src", file), "utf8")));
    assert.ok(openers.length >= 4);
    for (const file of openers) assert.match(readFileSync(join("src", file), "utf8"), /data-ask-open=""/, file);
    const surface = readFileSync("src/components/ask-animaldex/ask-animaldex-surface.tsx", "utf8");
    assert.match(surface, /closest\("\[data-ask-open\]"\)\) warmConversation\(locale\)/);
    // A phone gives no sign before the tap: an animal's page brings them once it is idle, ahead of the chat's code.
    assert.match(surface, /if \(!mounted \|\| quiet \|\| !speaksAsAnimal\) return;\s+return onIdle\(\(\) => warmConversation\(locale\), 2500\);/);
    assert.match(surface, /void loadAskDrawerLabels\(locale\)\.catch\(\(\) => undefined\);\s+void import\("@\/components\/ask-animaldex\/ask-drawer"\)/);
    // Closed, the site-wide surface asks for nothing.
    assert.match(surface, /const labels = useAskDrawerLabels\(false\);/);
});

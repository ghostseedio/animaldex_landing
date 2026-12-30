import assert from "node:assert/strict";
import {readdirSync, readFileSync} from "node:fs";
import path from "node:path";
import test from "node:test";
import ts from "typescript";
import {CURRENCY_SYMBOLS, DISPLAY_CURRENCY_CODES} from "@/lib/account-settings";

const stub = (name: string, exports: unknown) => {
    const id = require.resolve(name);
    require.cache[id] = {id, filename: id, loaded: true, exports} as unknown as NodeModule;
};
stub("server-only", {});
stub("next/headers", {cookies: () => ({getAll: () => [], get: () => undefined, set() {}}), headers: () => new Headers()});
stub("next/cache", {unstable_cache: (load: unknown) => load, revalidateTag() {}, revalidatePath() {}, unstable_noStore() {}});

/** Small things on the signed-in pages that a reader, or a screen reader, went without. */
const app = (file: string) => readFileSync(path.join(process.cwd(), "src/app/[locale]/(authenticated)/app", file), "utf8");

test("every currency of the list has its own sign", () => {
    assert.deepEqual(Object.keys(CURRENCY_SYMBOLS).sort(), [...DISPLAY_CURRENCY_CODES].sort());
    for (const [code, sign] of Object.entries(CURRENCY_SYMBOLS)) assert.ok(sign.length > 0 && sign.length <= 3, code);
});

test("a list of choices says which one is chosen", () => {
    assert.match(app("settings/_components/settings-ui.tsx"), /aria-pressed=\{selected\}/);
    const lists = app("settings/_components/settings-client.tsx");
    // Each tick stands beside a row that says the same in words.
    assert.equal((lists.match(/<SelectedMark/g) ?? []).length, (lists.match(/^\s+selected=\{/gm) ?? []).length);
});

test("each password field has a label, not only a grey word that goes away", () => {
    const form = app("settings/_components/settings-client.tsx");
    const fields = form.match(/<input type="password"[^>]*>/g) ?? [];
    assert.equal(fields.length, 3);
    for (const field of fields) assert.doesNotMatch(field, /placeholder=/);
    assert.equal((form.match(/<label className=\{label\}>\s*\{w\.\w+\}\s*<input type="password"/g) ?? []).length, 3);
});

test("a feature that is switched off says so before its page offers anything", () => {
    for (const [file, flag] of [["train/packs/page.tsx", "card_packs"], ["trades/page.tsx", "trades"], ["import/instagram/page.tsx", "instagram_import"]] as const) {
        const page = app(file).split("export default")[1];
        // The first thing the page can answer is the paused one.
        assert.equal(page.match(/return\s+(\w+)?/)?.[1], "pausedFeature", file);
        assert.match(page.slice(0, page.indexOf("pausedFeature")), new RegExp(`!isAppFeatureOn\\(await loadAppFeatureFlags\\(\\), "${flag}"\\)`), file);
    }
});

test("the shelf of binders is sent without the animals in them", async () => {
    const {binderForShelf} = await import("@/data/collection-binders");
    type Binder = Parameters<typeof binderForShelf>[0];
    const binder = {
        definition: {id: "birds", title: "Birds"}, collectedCount: 2, totalCount: 3, completionPercent: 67, isComplete: false,
        coverImageSrc: null, href: "/app/collection/binders/birds", items: [{name: "Robin"}, {name: "Wren"}, {name: "Kiwi"}]
    } as unknown as Binder;
    const sent = binderForShelf(binder);
    assert.equal(sent.collectedCount, 2);
    assert.doesNotMatch(JSON.stringify(sent), /Robin|Wren|Kiwi/);
});

test("a binder shows what is caught first, and keeps the missing ones folded and in portions", () => {
    const view = app("collection/binder-detail-view.tsx");
    assert.match(view, /slots\.slice\(0, shown\)/);
    // Folded, unless nothing is caught yet.
    assert.match(view, /useKept\("missing", binder\.collectedCount \? "0" : String\(MISSING_AT_ONCE\)\)/);
    const page = view.slice(view.lastIndexOf("return ("));
    assert.ok(page.indexOf("showsCollected ?") > 0 && page.indexOf("showsCollected ?") < page.indexOf("<details"));
});

test("Back leads to the reader's place, in the same list", () => {
    // How far down, and without a glide down the whole page.
    assert.match(app("layout.tsx"), /<KeepPlace \/>/);
    // The binder's filter, search and opened part.
    assert.equal((app("collection/binder-detail-view.tsx").match(/= useKept\(/g) ?? []).length, 3);
    // The catalog's search and filters, and how many animals were drawn.
    const catalog = app("collection/collection-catalog.tsx");
    assert.match(catalog, /useHeld\("catalog", \{appliedFilters, appliedQuery, layout, drawnOf\}/);
    // Counts that an effect puts back to the first portion would be put back after Back, too.
    assert.doesNotMatch(catalog, /useEffect\(\(\) => \{\s*setDrawnOf/);
});

test("the shop keeps the saved payout method in sight, and a request ends under its button", () => {
    const page = app("earnings/earnings-client.tsx");
    // Where the money goes, and when: also with nothing to withdraw, and while payouts are paused.
    assert.match(page, /\{b && \(setupComplete \|\| open\) \? <div .*\{b\.payout\}<\/div> : null\}/);
    // An accepted request closes its steps, so the next one starts with its own amounts. The note stays.
    assert.match(page, /setRequestMessage\(words\.earningsRequestPayoutHeldNote\);\s*setShowRequestSheet\(false\);/);
    assert.match(page, /role="status"[^>]*>\{requestMessage \?\? state\.reason\}/);
    // An answer that can't be read is an error, never a balance of nothing.
    assert.match(page, /if \(!res\.ok \|\| !json\) throw new Error\(words\.earningsErrorLoad\)/);
});

test("a page's name in the browser's tab comes from the words, in the reader's language", () => {
    const under = (folder: string): string[] => readdirSync(path.join(process.cwd(), folder), {withFileTypes: true}).flatMap((entry) =>
        entry.isDirectory() ? under(path.join(folder, entry.name)) : /^(page|layout)\.tsx$/.test(entry.name) ? [path.join(folder, entry.name)] : []);
    const files = under("src/app/[locale]/(authenticated)");
    assert.ok(files.length > 40, "the folders were read");
    assert.deepEqual(files.filter((file) => /export const metadata[^;]*\btitle:/.test(readFileSync(path.join(process.cwd(), file), "utf8"))), []);
});

test("a picture that may wait says so before it names its address", () => {
    // React sets an element's words one by one, in the order they are written. With the address first, the browser asks for a picture
    // before it hears that the picture may wait: the Collection fetched the photo of every animal at once.
    const under = (folder: string): string[] => readdirSync(path.join(process.cwd(), folder), {withFileTypes: true}).flatMap((entry) =>
        entry.isDirectory() ? under(path.join(folder, entry.name)) : entry.name.endsWith(".tsx") ? [path.join(folder, entry.name)] : []);
    const files = ["src/app/[locale]/(authenticated)", "src/app/[locale]/(composited)/u/[handle]", "src/components"].flatMap(under);
    assert.ok(files.length > 100, "the folders were read");
    const late: string[] = [];
    let waiting = 0;
    for (const file of files) {
        const text = readFileSync(path.join(process.cwd(), file), "utf8");
        if (!text.includes("<img")) continue;
        const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
        const look = (node: ts.Node) => {
            if ((ts.isJsxSelfClosingElement(node) || ts.isJsxOpeningElement(node)) && node.tagName.getText() === "img") {
                const names = node.attributes.properties.map((word) => ts.isJsxAttribute(word) ? word.name.getText() : "...");
                const loading = names.indexOf("loading");
                if (loading >= 0) waiting += 1;
                if (loading >= 0 && names.slice(0, loading).some((name) => ["src", "srcSet", "..."].includes(name))) {
                    late.push(`${file}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`);
                }
            }
            ts.forEachChild(node, look);
        };
        look(source);
    }
    assert.ok(waiting > 20, "the pictures were found");
    assert.deepEqual(late, []);
});

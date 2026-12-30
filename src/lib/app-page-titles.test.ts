import assert from "node:assert/strict";
import {existsSync, readdirSync, readFileSync} from "node:fs";
import path from "node:path";
import test from "node:test";

/**
 * The browser's tab, its history and its bookmarks: every page of the signed-in website says which page it is. They all used to
 * carry the home page's title.
 */
const APP = path.join(process.cwd(), "src/app/[locale]/(authenticated)/app");
const read = (file: string) => readFileSync(file, "utf8");

function filesUnder(folder: string, wanted: (name: string) => boolean): string[] {
    return readdirSync(folder, {withFileTypes: true}).flatMap((entry) => {
        const full = path.join(folder, entry.name);
        return entry.isDirectory() ? filesUnder(full, wanted) : wanted(entry.name) ? [full] : [];
    });
}

const hasTitle = (source: string) => /export (?:const generateMetadata|(?:async )?function generateMetadata|\{generateMetadata\}|const metadata = \{title:)/.test(source);
/** A page that only sends its reader on: nothing is drawn, not even by calling another page's body. */
const onlyForwards = (source: string) => /\bredirect\(/.test(source) && !/<[A-Za-z]/.test(source.replace(/^import .*$/gm, "")) && !/return \w+\(/.test(source);

test("every signed-in page has a title of its own", () => {
    const pages = filesUnder(APP, (name) => name === "page.tsx");
    assert.ok(pages.length > 40);
    const without = pages.filter((file) => {
        const source = read(file);
        const layout = path.join(path.dirname(file), "layout.tsx");
        return !hasTitle(source) && !onlyForwards(source) && !(path.dirname(file) !== APP && existsSync(layout) && hasTitle(read(layout)));
    });
    assert.deepEqual(without.map((file) => path.relative(APP, file)), []);
});

test("the words these titles, the back links and the paused pages name are there in both languages", () => {
    const messages = ["en", "id"].map((locale) => [locale, JSON.parse(read(path.join(process.cwd(), `src/data/locales/${locale}.json`)))] as const);
    let named = 0;
    for (const file of filesUnder(APP, (name) => name.endsWith(".tsx"))) {
        const source = read(file);
        const calls = source.match(/\b(?:pageTitle|titleFromWords|joinedWords|pausedFeature|trainBackLink)\([^)]*\)/g) ?? [];
        for (const word of calls.flatMap((call) => call.match(/"[a-zA-Z]+(?:\.[a-zA-Z]+)+"/g) ?? [])) {
            named += 1;
            for (const [locale, all] of messages) {
                const value = word.slice(1, -1).split(".").reduce<unknown>((at, key) => (at as Record<string, unknown> | undefined)?.[key], all);
                assert.ok(typeof value === "string" && value.trim(), `${path.relative(APP, file)}: ${word} is missing in ${locale}.json`);
                assert.doesNotMatch(value, /\{/, `${word}: a title has nothing to fill in`);
            }
        }
    }
    assert.ok(named > 40, String(named));
});

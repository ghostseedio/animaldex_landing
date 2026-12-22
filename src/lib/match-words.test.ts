import assert from "node:assert/strict";
import {readFileSync, readdirSync} from "node:fs";
import test from "node:test";
import {MATCH_WORDS_EN} from "@/lib/match-words";
import {ARK_LEVELS_WORDS_EN} from "@/lib/card-level-words";
import {ARK_BUNDLE_LANGUAGES} from "@/lib/ark-languages";

// The web-match pass (2026-12-19): the words the chat, card and profile took from iOS are in every app language
// (`companions.ark.match`, and the card's `companions.ark.levels`), English the source, placeholders kept.

const read = (path: string) => JSON.parse(readFileSync(path, "utf8")) as {companions: {ark: Record<string, Record<string, string>>}};
const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort().join(",");

const NEW_LEVEL_KEYS = ["rowTraining", "checkLesson", "tryTrial", "lessonLearned", "trialDone", "maxLevel", "checkNotReady", "checkLoadFailed", "checkCapture"] as const;

test("en.json says what the code says, for the match words and the card's new level words", () => {
    const en = read("src/data/locales/en.json").companions.ark;
    assert.deepEqual(en.match, MATCH_WORDS_EN);
    for (const key of NEW_LEVEL_KEYS) assert.equal(en.levels[key], ARK_LEVELS_WORDS_EN[key], key);
});

test("every app language has every match word and level word, with the same {placeholders} as English", () => {
    const files = [["id", "src/data/locales/id.json"], ...ARK_BUNDLE_LANGUAGES.map((language) => [language, `src/data/locales/ark/${language}.json`])];
    assert.equal(files.length, 44, "id and the 43 bundles");
    for (const [language, path] of files) {
        const ark = read(path).companions.ark;
        for (const [key, english] of Object.entries(MATCH_WORDS_EN)) {
            const value = ark.match?.[key];
            assert.equal(typeof value, "string", `${language}: match.${key}`);
            assert.ok(value.trim().length > 0, `${language}: match.${key} is empty`);
            assert.equal(placeholders(value), placeholders(english), `${language}: match.${key} keeps its placeholders`);
        }
        for (const key of NEW_LEVEL_KEYS) {
            const value = ark.levels?.[key];
            assert.equal(typeof value, "string", `${language}: levels.${key}`);
            assert.equal(placeholders(value), placeholders(ARK_LEVELS_WORDS_EN[key]), `${language}: levels.${key} keeps its placeholders`);
        }
    }
});

test("the bundles are all there (no language dropped)", () => {
    assert.equal(readdirSync("src/data/locales/ark").filter((name) => name.endsWith(".json")).length, ARK_BUNDLE_LANGUAGES.length);
});

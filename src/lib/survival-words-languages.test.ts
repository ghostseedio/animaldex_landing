import assert from "node:assert/strict";
import test from "node:test";
import {ARK_BUNDLE_LANGUAGES} from "@/lib/ark-languages";
import {survival36Words} from "@/lib/survival-36-words";
import {survivalWords} from "@/lib/survival-words";
import {loadSurvivalWords} from "@/lib/survival-words-loaded";

const flat = (value: object, prefix = ""): Record<string, string> => Object.entries(value).reduce((all, [key, item]) =>
    ({...all, ...(typeof item === "string" ? {[prefix + key]: item} : flat(item, `${prefix}${key}.`))}), {} as Record<string, string>);
const holes = (line: string) => (line.match(/\{\w+\}/g) ?? []).filter((hole) => hole.toLowerCase() !== "{a}").sort();

test("Survival's Ark words read in every Ark language, with the same placeholders", async () => {
    const english = flat(survivalWords("en"));
    const more = survival36Words("en") as unknown as Record<string, string>;
    for (const language of ARK_BUNDLE_LANGUAGES) {
        await loadSurvivalWords(language);
        const own = flat(survivalWords(language));
        assert.deepEqual(Object.keys(own).sort(), Object.keys(english).sort(), language);
        for (const [key, line] of Object.entries(english)) {
            assert.ok(own[key]?.trim(), `${language} ${key}`);
            assert.deepEqual(holes(own[key]), holes(line), `${language} ${key}`);
        }
        const theirs = survival36Words(language) as unknown as Record<string, string>;
        for (const key of ["homeOrWild", "wildLine", "letGoBody", "how", "howTitle", "causeWounds"]) {
            assert.notEqual(theirs[key], more[key], `${language} ${key}`);
            assert.deepEqual(holes(theirs[key]), holes(more[key]), `${language} ${key}`);
        }
    }
});

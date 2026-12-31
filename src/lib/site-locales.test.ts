import assert from "node:assert/strict";
import {readdirSync, readFileSync} from "node:fs";
import path from "node:path";
import test from "node:test";
import {parse, TYPE, type MessageFormatElement} from "@formatjs/icu-messageformat-parser";
import {APP_SHELL_WORDS_EN} from "./app-shell-words";
import {SETTINGS_WORDS_EN} from "./settings-words";
import {CATALOG_WORDS_EN} from "./collection-catalog-words";
import {APP_HOME_WORDS_EN} from "./app-home-words";
import {APP_MARKET_WORDS_EN} from "./app-market-words";
import {APP_GUIDES_WORDS_EN} from "./app-guides-words";
import {APP_IMPORT_WORDS_EN} from "./app-import-words";
import {CREDIT_REASON_WORDS_EN} from "./credit-reason-words";
import {SEASON_WORDS_EN} from "./season-words";
import {ARK_PAGE_WORDS_EN} from "./ark-week/page-words";
import {ARK_WEEK_WORDS_EN} from "./ark-week/words";
import {ANSWERS_WORDS_EN} from "./page-answers-words";
import {PAGE_EARN_WORDS_EN} from "./page-earn-words";
import {PAGE_TOPICS_WORDS_EN} from "./page-topics-words";
import {PAGE_PROFILE_WORDS_EN} from "./page-profile-words";
import {PAGE_LOCATIONS_WORDS_EN} from "./page-locations-words";
import {PAGE_HYBRIDS_WORDS_EN} from "./page-hybrids-words";
import {PAGE_TRIALS_WORDS_EN} from "./page-trials-words";
import {PAGE_COMPARE_HUB_WORDS_EN} from "./page-compare-hub-words";

/**
 * The site's two locale files stay in step: every English string has an
 * Indonesian one, non-empty, naming the same ICU arguments. Arrays (meta
 * keywords) are lists of their own per language, so only their presence is
 * checked. The Ark's 43 other languages have their own test (ark-languages).
 */

const LOCALES = path.join(__dirname, "..", "data", "locales");
type Messages = Record<string, unknown>;

function readJson(file: string): Messages {
    return JSON.parse(readFileSync(path.join(LOCALES, file), "utf8")) as Messages;
}

function flatten(messages: Messages, prefix = "", out = new Map<string, unknown>()): Map<string, unknown> {
    for (const [key, value] of Object.entries(messages)) {
        if (value && typeof value === "object" && !Array.isArray(value)) flatten(value as Messages, `${prefix}${key}.`, out);
        else out.set(`${prefix}${key}`, value);
    }
    return out;
}

function argumentsOf(elements: MessageFormatElement[], into = new Set<string>()): Set<string> {
    for (const element of elements) {
        if (element.type === TYPE.argument || element.type === TYPE.number || element.type === TYPE.date || element.type === TYPE.time) into.add(element.value);
        if (element.type === TYPE.plural || element.type === TYPE.select) {
            into.add(element.value);
            for (const option of Object.values(element.options)) argumentsOf(option.value, into);
        }
        if (element.type === TYPE.tag) argumentsOf(element.children, into);
    }
    return into;
}

function icuArguments(text: string): string[] | null {
    try {
        return Array.from(argumentsOf(parse(text, {ignoreTag: true}))).sort();
    } catch {
        return null;
    }
}

const english = flatten(readJson("en.json"));
const indonesian = flatten(readJson("id.json"));

test("id.json has every key en.json has", () => {
    const missing = Array.from(english.keys()).filter((key) => !indonesian.has(key));
    assert.deepEqual(missing, [], `id.json lacks ${missing.length} keys`);
});

test("every Indonesian string is a non-empty string where English has one, with the same ICU arguments", () => {
    const problems: string[] = [];
    for (const [key, source] of Array.from(english)) {
        const text = indonesian.get(key);
        if (Array.isArray(source)) {
            if (!Array.isArray(text)) problems.push(`${key}: not a list`);
            continue;
        }
        // An empty English string is a deliberate blank (a line switched off); Indonesian may stay blank too.
        if (typeof source !== "string" || !source.trim()) continue;
        if (typeof text !== "string" || !text.trim()) {
            problems.push(`${key}: empty or not a string`);
            continue;
        }
        const want = icuArguments(source);
        if (!want) continue;
        const got = icuArguments(text);
        if (!got) problems.push(`${key}: ICU does not parse: ${text}`);
        else if (want.join(",") !== got.join(",")) problems.push(`${key}: arguments {${got.join(", ")}} differ from English {${want.join(", ")}}`);
    }
    assert.deepEqual(problems, []);
});

test("the app shell's and Settings' English live in code and en.json alike", () => {
    const shell = (readJson("en.json").appShell ?? {}) as Messages;
    assert.deepEqual(Object.keys(APP_SHELL_WORDS_EN).filter((key) => !(key in shell)), [], "en.json appShell lacks keys");
    for (const [key, value] of Object.entries(APP_SHELL_WORDS_EN)) assert.equal(shell[key], value, `appShell.${key}`);
    const settings = (readJson("en.json").appSettings ?? {}) as Messages;
    assert.deepEqual(settings, SETTINGS_WORDS_EN);
    const collection = (readJson("en.json").appCollection ?? {}) as Messages;
    for (const [key, value] of Object.entries(CATALOG_WORDS_EN)) assert.equal(collection[key], value, `appCollection.${key}`);
});

test("each Ark bundle is translated, not English carried over (a few cognates and brand names may match)", () => {
    const ark = (messages: Messages) => {
        const talk = (messages.talkPage ?? {}) as Messages;
        return flatten({
            ark: messages.ark ?? {},
            talkPage: Object.fromEntries(Object.entries(talk).filter(([key]) => key.startsWith("ark") || key === "animalTitleA" || key === "animalTitleAn")),
            companions: {ark: ((messages.companions ?? {}) as Messages).ark ?? {}},
            home: {ark: ((messages.home ?? {}) as Messages).ark ?? {}},
            arkGathering: messages.arkGathering ?? {},
            arkDialogue: messages.arkDialogue ?? {}
        });
    };
    const source = ark(readJson("en.json"));
    const wordy = (value: unknown) => typeof value === "string" && /[A-Za-z]{4,}/.test(value.replace(/\{[^}]*\}/g, ""));
    for (const file of readdirSync(path.join(LOCALES, "ark")).filter((name) => name.endsWith(".json"))) {
        const local = ark(readJson(path.join("ark", file)));
        const same = Array.from(source).filter(([key, value]) => wordy(value) && local.get(key) === value).map(([key]) => key);
        // 40 since the web-match-2 pass (2026-12-19): the iOS frame names ("Bronze", "Gold", "Apex Max"), "Level {level}: {value}" and the five iOS strings that are still English-only there
        // (their bundles carry the English until iOS translates them; I18N-AUDIT) match the English in Dutch, German and French.
        assert.ok(same.length <= 40, `${file}: ${same.length} Ark strings are still the English: ${same.slice(0, 10).join(", ")}`);
    }
});

test("the /app screens' and public pages' words (Translations 48 web): en.json is the code's English, id.json has every key", () => {
    const en = readJson("en.json");
    const id = readJson("id.json");
    const areas = {appHome: APP_HOME_WORDS_EN, appMarket: APP_MARKET_WORDS_EN, appGuides: APP_GUIDES_WORDS_EN, appImport: APP_IMPORT_WORDS_EN, appCreditReasons: CREDIT_REASON_WORDS_EN, appSeason: SEASON_WORDS_EN, arkWeek: ARK_WEEK_WORDS_EN, arkPages: ARK_PAGE_WORDS_EN,
        pageAnswers: ANSWERS_WORDS_EN, pageEarn: PAGE_EARN_WORDS_EN, pageTopics: PAGE_TOPICS_WORDS_EN, pageProfile: PAGE_PROFILE_WORDS_EN,
        pageLocations: PAGE_LOCATIONS_WORDS_EN, pageHybrids: PAGE_HYBRIDS_WORDS_EN, pageTrials: PAGE_TRIALS_WORDS_EN, pageCompareHub: PAGE_COMPARE_HUB_WORDS_EN};
    for (const [namespace, english] of Object.entries(areas)) {
        assert.deepEqual(en[namespace], english, `en.json ${namespace}`);
        const translated = (id[namespace] ?? {}) as Messages;
        assert.deepEqual(Object.keys(translated), Object.keys(english), `id.json ${namespace} keys`);
    }
});

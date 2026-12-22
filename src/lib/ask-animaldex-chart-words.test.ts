import assert from "node:assert/strict";
import test from "node:test";
import {chartLocaleCode, chartWordsForLocale} from "@/lib/ask-animaldex/chart-words";
import {CHART_WORDS_EN, CHART_WORD_KEYS} from "@/lib/ask-animaldex/data-chart";

// I18N-AUDIT (2026-12-19): the chart's labels in the app's language, from server_strings (`server_texts_for_locale`), never blocking a chart.

test("only a real non-English app language code asks the database", () => {
    assert.equal(chartLocaleCode("de"), "de");
    assert.equal(chartLocaleCode("pt-BR"), "pt-BR");
    assert.equal(chartLocaleCode("zh_Hans"), "zh-Hans");
    assert.equal(chartLocaleCode("en"), null);
    assert.equal(chartLocaleCode("en-GB"), null);
    assert.equal(chartLocaleCode(""), null);
    assert.equal(chartLocaleCode(undefined), null);
    assert.equal(chartLocaleCode("de; drop table"), null);
});

test("the words come from the database in the person's language, English where it has none, and any failure is English", async () => {
    const calls: Array<[string, Record<string, unknown>]> = [];
    const admin = {
        rpc: async (fn: string, args: Record<string, unknown>) => {
            calls.push([fn, args]);
            return {data: {locale: "de", texts: {"chart.stat.speed": "Tempo", "chart.ark.title": "Meine Art auf der Arche"}}, error: null};
        }
    };
    const words = await chartWordsForLocale(admin, "de");
    assert.equal(words.speed, "Tempo");
    assert.equal(words.arkTitle, "Meine Art auf der Arche");
    assert.equal(words.smarts, CHART_WORDS_EN.smarts);
    assert.equal(calls.length, 1);
    assert.equal(calls[0][0], "server_texts_for_locale");
    assert.equal(calls[0][1].p_locale, "de");
    assert.deepEqual(calls[0][1].p_keys, Object.values(CHART_WORD_KEYS));

    assert.deepEqual(await chartWordsForLocale(admin, "en"), CHART_WORDS_EN);
    assert.equal(calls.length, 1, "English asks nothing");
    assert.deepEqual(await chartWordsForLocale(null, "de"), CHART_WORDS_EN);
    assert.deepEqual(await chartWordsForLocale({rpc: async () => ({data: null, error: {message: "no such function"}})}, "de"), CHART_WORDS_EN);
    assert.deepEqual(await chartWordsForLocale({rpc: async () => { throw new Error("down"); }}, "fr"), CHART_WORDS_EN);
});

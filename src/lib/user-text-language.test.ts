import {test, beforeEach} from "node:test";
import assert from "node:assert/strict";
import {
    clearUserTextLanguageMemoForTests,
    detectUserTextLanguage,
    foreignLanguage,
    heuristicLanguage,
    isSameLanguage
} from "./user-text-language";

/** Owner 12-09: a post in another language than the app's gets a Translate button. Same cases as iOS and Android. */
const SPANISH = "Cada vez que estudio un examen difícil lo hago a trozos, estudio una parte y otra cada minuto";
const ENGLISH = "Every time I study for a hard exam I break it into small pieces and learn one part at a time";
const INDONESIAN = "Setiap kali saya belajar untuk ujian yang sulit, saya membaginya menjadi bagian kecil dan itu sangat membantu";
const noBrowser = async () => null;

beforeEach(() => clearUserTextLanguageMemoForTests());

test("Spanish in an English app is foreign", async () => {
    assert.equal(foreignLanguage(await detectUserTextLanguage(SPANISH, noBrowser), "en"), "es");
});

test("same language gets no button", async () => {
    assert.equal(foreignLanguage(await detectUserTextLanguage(SPANISH, noBrowser), "es"), null);
    assert.equal(foreignLanguage(await detectUserTextLanguage(ENGLISH, noBrowser), "en"), null);
    assert.equal(foreignLanguage(await detectUserTextLanguage(INDONESIAN, noBrowser), "id"), null);
});

test("English in an Indonesian app is foreign, and the other way round", async () => {
    assert.equal(foreignLanguage(await detectUserTextLanguage(ENGLISH, noBrowser), "id"), "en");
    assert.equal(foreignLanguage(await detectUserTextLanguage(INDONESIAN, noBrowser), "en"), "id");
});

test("short text is never called", async () => {
    assert.equal(await detectUserTextLanguage("Hola amigo", noBrowser), null);
});

test("text with too few telling words stays unsure", () => {
    assert.equal(heuristicLanguage("Ziggy Stardust Starman Moonage Daydream"), null);
});

test("other scripts are named by the script", () => {
    assert.equal(heuristicLanguage("오늘 공원에서 다람쥐를 보았어요 정말 귀여웠어요")?.code, "ko");
    assert.equal(heuristicLanguage("今日は公園でリスを見ました。とてもかわいかったです")?.code, "ja");
    assert.equal(heuristicLanguage("Сегодня в парке я видел белку, она была очень милая")?.code, "ru");
});

test("the browser's own detector wins when it is ready, and an unsure one gets no button", async () => {
    const browser = (language: string, confidence: number) => async () => ({
        detect: async () => [{detectedLanguage: language, confidence}]
    });
    assert.equal(await detectUserTextLanguage(ENGLISH, browser("de", 0.9)), "de");
    clearUserTextLanguageMemoForTests();
    assert.equal(await detectUserTextLanguage(ENGLISH, browser("de", 0.3)), null);
});

test("codes compare by language", () => {
    assert.ok(isSameLanguage("zh-Hans", "zh-hans"));
    assert.ok(!isSameLanguage("zh-Hant", "zh-hans"));
    assert.ok(isSameLanguage("zh", "zh-hant"));
    assert.ok(isSameLanguage("pt-BR", "pt"));
    assert.ok(isSameLanguage("fil", "tl"));
    assert.ok(isSameLanguage("no", "nb"));
    assert.ok(isSameLanguage("in", "id"));
    assert.ok(!isSameLanguage("es", "en"));
});

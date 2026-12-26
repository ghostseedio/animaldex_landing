// The chat's status on the Ark's line: the level with what a level is for, and the Credits earned (the owner, 2026-12-26).
import assert from "node:assert/strict";
import {readdirSync, readFileSync} from "node:fs";
import test from "node:test";
import React, {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import TalkStatus from "@/components/ask-animaldex/talk-status";
import {COMPANION_WORDS_EN} from "@/lib/companion-bond";
import {creditsAmount, levelMeans, talkGrowth} from "@/lib/talk-growth";

(globalThis as {React?: typeof React}).React = React;

const earned = (total: number, perDay: number) => ({level: 12, earned: {today: 0, total, perDay, reason: null}});

test("the level is the survival card's, else the chat's own; Credits only once it earns", () => {
    assert.deepEqual(talkGrowth(earned(3.4, 0.2), 4), {level: 12, earned: 3.4});
    assert.deepEqual(talkGrowth(null, 4), {level: 4, earned: null});
    assert.deepEqual(talkGrowth(null, undefined), {level: null, earned: null});
    // It earns from today: a zero is right. It earns nothing: nobody reads a zero.
    assert.equal(talkGrowth(earned(0, 0.2), 4).earned, 0);
    assert.equal(talkGrowth(earned(0, 0), 4).earned, null);
    assert.equal(talkGrowth({level: null, earned: null}, 4).level, 4);
});

test("the sentence about levels and the amount read well in all 45 languages", () => {
    const files = [["en", "src/data/locales/en.json"], ["id", "src/data/locales/id.json"],
        ...readdirSync("src/data/locales/ark").map((name) => [name.replace(".json", ""), `src/data/locales/ark/${name}`])];
    assert.equal(files.length, 45);
    for (const [language, path] of files) {
        const ark = JSON.parse(readFileSync(path, "utf8")).companions.ark;
        const means = levelMeans(ark.match.perkAloneDetail);
        assert.ok(means.length > 8 && means.length < ark.match.perkAloneDetail.length, language);
        assert.doesNotMatch(means, /[{}\d]/, language);
        assert.ok(ark.match.statusEarned.trim(), language);
        for (const value of [0, 1, 2, 3.4, 12.345]) {
            const amount = creditsAmount(ark.zooWait.now, value, language);
            assert.ok(amount && !/[{}#·]/.test(amount), `${language}: ${amount}`);
        }
    }
    assert.equal(levelMeans(COMPANION_WORDS_EN.ark.match.perkAloneDetail), "The higher its level, the less help it needs with danger.");
    assert.equal(levelMeans(JSON.parse(readFileSync("src/data/locales/ark/th.json", "utf8")).companions.ark.match.perkAloneDetail), "ยิ่งเลเวลสูง ยิ่งต้องการความช่วยเหลือยามอันตรายน้อยลง");
    assert.equal(creditsAmount(COMPANION_WORDS_EN.ark.zooWait.now, 3.456, "en"), "3.46 Credits");
    assert.equal(creditsAmount(COMPANION_WORDS_EN.ark.zooWait.now, 1, "en"), "1 Credit");
});

test("both stand only with the Ark's own line", () => {
    const draw = (ark: {state: "growing"; text: string} | null, growth: {level: number | null; earned: number | null}) => renderToStaticMarkup(createElement(TalkStatus, {
        status: {lesson: {parts: [true, false], done: 1, of: 2, mastered: false}, ark}, growth, words: COMPANION_WORDS_EN.ark, locale: "en", lessonLine: null, onArk: () => undefined
    })).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    assert.equal(draw({state: "growing", text: "It ate well."}, {level: 12, earned: 3.4}),
        "Its lesson 1 of 2 Growing on the Ark Level 12 It ate well. The higher its level, the less help it needs with danger. Earned 3.4 Credits");
    assert.equal(draw({state: "growing", text: ""}, {level: null, earned: null}), "Its lesson 1 of 2 Growing on the Ark");
    assert.equal(draw(null, {level: 12, earned: 3.4}), "Its lesson 1 of 2");
});

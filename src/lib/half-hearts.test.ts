import assert from "node:assert/strict";
import test from "node:test";
import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {ArkHeartIcons} from "@/app/[locale]/(composited)/ark/ark-heart-icons";
import {ArkHeartGlyphs} from "@/components/ark/ark-heart-glyphs";
import {SurvivalHearts} from "@/components/survival/survival-panel";
import {arkBarHeartsMarkup} from "@/ark-scene/selection-bars";
import {getSupportContent} from "@/data/support-content";
import {arkLifeTag, decodeArkCaptureLife, ARK_LIFE_WORDS_EN} from "@/lib/ark-capture-lives";
import {arkHeartsForScene, arkWithHearts, decodeArkOwnerHearts} from "@/lib/ark-hearts";
import {heartFill, heartsAria, heldHearts} from "@/lib/heart-numbers";
import {decodeSurvivalCard} from "@/lib/survival";
import {survivalWords} from "@/lib/survival-words";

const ID = "11111111-1111-4111-8111-111111111111";
const CARD = "22222222-2222-4222-8222-222222222222";
const row = (held: number) => [0, 1, 2, 3, 4].map((i) => heartFill(i, held)).join(" ");
const fills = (html: string) => (html.match(/data-heart="(\w+)"/g) ?? []).map((one) => one.slice(12, -1)).join(" ");

test("three with a half is two and a half; without the field hearts are whole", () => {
    assert.equal(row(heldHearts(3, true)), "full full half empty empty");
    assert.equal(row(heldHearts(3, undefined)), "full full full empty empty");
    assert.equal(row(heldHearts(1, true)), "half empty empty empty empty");
    assert.equal(row(heldHearts(0, true)), "empty empty empty empty empty");
});

test("a half is spoken", () => {
    assert.equal(heartsAria("{n} of {max} hearts", heldHearts(3, true), 5), "2.5 of 5 hearts");
    assert.equal(heartsAria("{n} of {max} hearts", 3, 5), "3 of 5 hearts");
});

test("every row of hearts draws the half", () => {
    assert.equal(fills(renderToStaticMarkup(createElement(ArkHeartIcons, {hearts: 2, half: true}))), "full half empty");
    assert.equal(fills(renderToStaticMarkup(createElement(ArkHeartIcons, {hearts: 2}))), "full full empty");
    const panel = renderToStaticMarkup(createElement(SurvivalHearts, {hearts: 3, half: true, max: 5, label: "Hearts"}));
    assert.equal(fills(panel), "full full half empty empty");
    assert.match(panel, /aria-label="Hearts: 2\.5\/5"/);
    assert.match(renderToStaticMarkup(createElement(SurvivalHearts, {hearts: 3, max: 5, label: "Hearts"})), /aria-label="Hearts: 3\/5"/);
    assert.equal((renderToStaticMarkup(createElement(ArkHeartGlyphs, {held: 1.5, max: 3, label: "x"})).match(/data-heart="half"/g) ?? []).length, 1);
    const paths = (held: number) => (arkBarHeartsMarkup(held).match(/<path/g) ?? []).length;
    assert.deepEqual([paths(3), paths(2.5), paths(0)], [3, 4, 3]);
});

test("the owner's read: a half only on a living animal, and a restored heart keeps it", () => {
    const read = (more: object) => decodeArkOwnerHearts({animals: {[ID]: {captureId: CARD, hearts: 2, status: "present", ...more}}})!;
    assert.deepEqual(arkHeartsForScene(read({})), {[ID]: 2});
    assert.equal("half" in read({}).animals[ID], false);
    assert.deepEqual(arkHeartsForScene(read({half: true})), {[ID]: 1.5});
    assert.deepEqual(arkHeartsForScene(arkWithHearts(read({half: true}), CARD, 3)), {[ID]: 2.5});
    assert.equal(read({half: true, status: "recovering"}).animals[ID].half, undefined);
});

test("the life sign and the survival card", () => {
    const life = (more: object) => decodeArkCaptureLife({capture_id: CARD, animal_id: ID, status: "alive", hearts: 4, hearts_max: 5, ...more})!;
    assert.equal(arkLifeTag(life({}), ARK_LIFE_WORDS_EN, "en").hearts, 4);
    assert.equal(arkLifeTag(life({half: true}), ARK_LIFE_WORDS_EN, "en").hearts, 3.5);
    const card = (more: object) => decodeSurvivalCard({place: "wild", survival: {level: "safe", hearts: 3, hearts_max: 5, ...more}})!.survival!;
    assert.equal(card({}).heartsHalf, undefined);
    assert.equal(card({hearts_half: true}).heartsHalf, true);
});

test("Help says it only while the rule runs for everyone", () => {
    for (const locale of ["en", "id"]) {
        const help = (survives: boolean | "half-hearts") => JSON.stringify(getSupportContent(locale, survives));
        const line = survivalWords(locale).wound;
        assert.ok(help("half-hearts").includes(line));
        assert.ok(!help(true).includes(line) && !help(false).includes(line));
    }
});

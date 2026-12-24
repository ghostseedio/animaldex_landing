import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import React, {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {AppRouterContext} from "next/dist/shared/lib/app-router-context.shared-runtime";
import {bondPowerLine, companionWords, speciesOwnershipWords, trialDifficultyText, trialWords, type AnimalBond} from "@/lib/companion-bond";
import id from "@/data/locales/id.json";

// A client component's props are part of the page, ahead of its stylesheet: the animal pages hand the browser the
// companion words they show, never the whole list, and say exactly what they said with it.

(globalThis as {React?: typeof React}).React = React;
const languages = {en: companionWords(null), id: companionWords((id as {companions?: unknown}).companions)};
const power = (earned: boolean, via: string | null) => ({power: {name: "X", earned, via, at: null}}) as Pick<AnimalBond, "power">;

for (const [language, all] of Object.entries(languages)) {
    test(`${language}: the picked words say what the whole list says`, () => {
        const own = speciesOwnershipWords(all);
        for (const via of ["your_trial", "trial", "application", null]) assert.equal(bondPowerLine(power(true, via), "Leo", own), bondPowerLine(power(true, via), "Leo", all));
        assert.equal(bondPowerLine(power(false, null), "Leo", own), bondPowerLine(power(false, null), "Leo", all));
        for (const level of ["Easy", "Medium", "Hard"] as const) assert.equal(trialDifficultyText(level, trialWords(all)), trialDifficultyText(level, all));
    });

    test(`${language}: the Trials list and the ownership line are drawn the same`, () => {
        const {TrialRows} = require("@/components/companions/step-views");
        const {default: Ownership} = require("@/components/animal-detail/species-play/species-power-ownership");
        const router = {back() {}, forward() {}, refresh() {}, push() {}, replace() {}, prefetch() {}};
        const draw = (element: React.ReactElement) => renderToStaticMarkup(createElement(AppRouterContext.Provider, {value: router}, element));
        const trials = ["LOW", "MID", "HIGH"].map((frequency) => ({id: frequency, frequency, title: `Trial ${frequency}`, instructions: "Stand still. Listen."}));
        const rows = (words: unknown) => draw(createElement(TrialRows, {trials, name: "Leo", words, openStep: {trialFrequency: "LOW"}, onMakeStep() {}}));
        assert.equal(rows(trialWords(all)), rows(all));
        assert.ok(rows(all).includes("Trial HIGH"));
        const line = (words: unknown) => draw(createElement(Ownership, {speciesProfileId: null, animalName: "Leo", words, labels: {visitor: "Meet {animal}", owner: "Yours"}}));
        assert.equal(line(speciesOwnershipWords(all)), line(all));
        assert.ok(line(all).includes(all.bond.talkToIt));
    });

    test(`${language}: what crosses to the browser stays small`, () => {
        const sent = JSON.stringify([trialWords(all), speciesOwnershipWords(all)]).length;
        assert.ok(sent < 2_000, `${sent} characters`);
    });
}

test("the animal page never hands the whole list to a client component", () => {
    const page = readFileSync(path.join(process.cwd(), "src/app/[locale]/(composited)/animals/[slug]/page.tsx"), "utf8");
    assert.deepEqual(page.match(/words=\{[^}]*ompanionWords[^}]*\}/g), ["words={speciesOwnershipWords(companionWords)}", "words={trialWords(companionWords)}"]);
});

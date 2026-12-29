import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {getAdviceFatigueContent} from "@/data/advice-fatigue";
import {getAnimalsWorkPoints, getPerspectiveFlow} from "@/data/animal-perspective";
import {getHowItWorksContent} from "@/data/how-it-works";
import {getSupportContent} from "@/data/support-content";
import {entryHidden} from "@/lib/hidden-entry-points";
import {llmsText} from "@/lib/machine-copies/llms";
import {ANSWERS_WORDS_EN} from "@/lib/page-answers-words";

// The public pages promise only what the apps open: no debates or trading while their ways in are hidden.

const read = (path: string) => readFileSync(path, "utf8");
const HIDDEN = /debat|\btrading\b(?! cards?)|\btrade (fairly|animals|cards)\b/i;

test("while debates and trades are hidden, no public page advertises them, in English or Indonesian", () => {
    assert.ok(entryHidden("debates") && entryHidden("trades"));
    for (const locale of ["en", "id"]) {
        const pages = {
            how: getHowItWorksContent(locale), points: getAnimalsWorkPoints(locale), flow: getPerspectiveFlow(locale),
            fatigue: getAdviceFatigueContent(locale), help: getSupportContent(locale)
        };
        for (const [name, page] of Object.entries(pages)) assert.doesNotMatch(JSON.stringify(page), HIDDEN, `${locale} ${name}`);
        const words = JSON.parse(read(`src/data/locales/${locale}.json`));
        assert.doesNotMatch(JSON.stringify([words.home.more, words.home.marquee, words.home.faq, words.meta, words.animals.unlockCardDescription,
            words.animals.growthDownloadAppDescription, words.talkPage.capInApp, words.talkPage.capInAppNote, words.talkPage.signUpForMore]), HIDDEN, locale);
        for (const [key, text] of Object.entries(words.pageAnswers as Record<string, string>)) {
            // A species whose identification people argue about is not the feature.
            if (key !== "bestDive2Others") assert.doesNotMatch(String(text), HIDDEN, `${locale} ${key}`);
        }
        assert.doesNotMatch(JSON.stringify(words.pageEarn), HIDDEN, locale);
    }
    assert.doesNotMatch(JSON.stringify(ANSWERS_WORDS_EN), HIDDEN);
    assert.doesNotMatch(llmsText(), HIDDEN);
    const useCases = read("src/data/use-cases.ts").replace(/species-collecting-game-debates-trading-app/g, "");
    assert.doesNotMatch(useCases, HIDDEN);
});

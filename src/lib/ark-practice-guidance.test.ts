/**
 * Practice has live's guidance (coordinator 70 for the owner, 2026-12-05: "You said the lines would stay on player
 * control but the Lines button is nowhere to be seen"; the owner steers in practice): the prompt in live's order and words
 * (`practice-prompt.ts`), the Lines switch, live's relation lines and the first-time card in the panel.
 */
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {join} from "node:path";
import test from "node:test";
import {practicePrompt, type PromptSources} from "@/ark-practice/practice-prompt";
import {HUD_WORDS} from "@/ark-scene/control/hud";

const base: PromptSources = {buttons: [{kind: "hunt"}, {kind: "court"}], threat: null, prey: null, nest: false, partner: null, stamina: 1, busy: false};

test("practice prompt: live's order: danger, then prey, then a partner, then rest", () => {
    assert.equal(practicePrompt(base), null);
    const all = {...base, threat: {name: "Grey Wolf", sense: "smell" as const}, prey: {name: "European Rabbit"}, partner: {name: "Red Fox", inSeason: true}};
    assert.deepEqual(practicePrompt(all), {tone: "danger", text: HUD_WORDS.prompts.threat("Grey Wolf"), glow: null, sense: "smell"});
    assert.deepEqual(practicePrompt({...all, threat: null}), {tone: "hunt", text: HUD_WORDS.prompts.prey("European Rabbit"), glow: "hunt"});
    assert.equal(practicePrompt({...all, threat: null, prey: null})?.glow, "court");
    assert.equal(practicePrompt({...all, threat: null, prey: null, partner: {name: "Red Fox", inSeason: false}})?.text, HUD_WORDS.prompts.outOfSeason("Red Fox"));
    assert.equal(practicePrompt({...base, stamina: 0.2})?.text, HUD_WORDS.prompts.rest);
    // (Spent, a hunter is told to rest, never pointed at prey; a kind with no Hunt is never pointed at prey.)
    assert.equal(practicePrompt({...base, prey: {name: "European Rabbit"}, stamina: 0.2})?.text, HUD_WORDS.prompts.rest);
    assert.equal(practicePrompt({...base, buttons: [], prey: {name: "European Rabbit"}}), null);
    assert.equal(practicePrompt({...base, buttons: [{kind: "eggs"}], nest: true})?.glow, "eggs");
    assert.equal(practicePrompt({...base, nest: true})?.text, HUD_WORDS.prompts.eggs);
});

test("practice panel: the Lines switch, the prompt, live's lines and the first-time card are on its steering screen", () => {
    const panel = readFileSync(join(process.cwd(), "src/ark-practice/practice-panel.tsx"), "utf8");
    assert.ok(panel.includes("data-ark-lines") && panel.includes("arkSetRelationLinesOn(on)"), "the Lines switch");
    assert.ok(panel.includes("data-ark-prompt") && panel.includes("practicePrompt("), "the prompt");
    assert.ok(panel.includes('import("@/app/[locale]/(composited)/ark/ark-steer-lines")'), "live's lines, lazily");
    assert.ok(panel.includes("data-ark-steps") && panel.includes("firstSteps("), "the first-time card, live's one mark");
});

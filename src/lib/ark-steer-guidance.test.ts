/**
 * Lane PC-FEEL (owner 2026-12-04, resume12: "when i control an animal what am I expected to do and how would i know?"):
 * the first-session steps by what its kind can do, the prompt's colours the relation lines' own, and the steered lines
 * going lighter at a run.
 */
import assert from "node:assert/strict";
import test from "node:test";
import {HUD_WORDS, PROMPT_COLOUR, steerSteps} from "@/ark-scene/control/hud";
import {ARK_RELATION_STYLE} from "@/lib/ark-relations";
import {steerLinesAlpha} from "@/app/[locale]/(composited)/ark/ark-steer-lines";
import {MAX_EGG_KINDS, parseClientText, parseServerText} from "@/ark-control/protocol";

test("steer guidance: three steps by its buttons (a hunter follows the blue line, a courting kind the yellow), danger always", () => {
    assert.deepEqual(steerSteps([{id: "hunt"}, {id: "court"}]), [HUD_WORDS.steps.food, HUD_WORDS.steps.danger, HUD_WORDS.steps.partner]);
    assert.deepEqual(steerSteps([{id: "court"}]), [HUD_WORDS.steps.danger, HUD_WORDS.steps.partner, HUD_WORDS.steps.rest]);
    assert.deepEqual(steerSteps([]), [HUD_WORDS.steps.danger, HUD_WORDS.steps.rest]);
});

test("steer guidance: the prompt's colours are the lines' own; the lines go lighter only at a run", () => {
    assert.equal(PROMPT_COLOUR.danger, ARK_RELATION_STYLE.predator.color);
    assert.equal(PROMPT_COLOUR.hunt, ARK_RELATION_STYLE.prey.color);
    assert.equal(PROMPT_COLOUR.court, ARK_RELATION_STYLE.partner.color);
    assert.equal(steerLinesAlpha(0), 1);
    assert.equal(steerLinesAlpha(3), 1);
    assert.ok(steerLinesAlpha(6) < 1 && steerLinesAlpha(6) > 0.45);
    assert.equal(steerLinesAlpha(20), 0.45);
});

test("steer guidance: control-ok's searchM is read when sane, dropped otherwise", () => {
    const base = {t: "control-ok", sessionId: "11111111-1111-4111-8111-111111111111", resumeToken: "0123456789abcdef0123456789abcdef", idx: 1, animalId: "22222222-2222-4222-8222-222222222222", slug: "red-fox", start: {x: 0, y: 0, z: 0, yaw: 0, mode: "ground"}, sessionLeft: 60, dayLeft: 600, stamina: 1};
    const read = (extra: object) => parseServerText(JSON.stringify({...base, ...extra}));
    assert.equal((read({searchM: 35}) as {searchM?: number}).searchM, 35);
    assert.equal((read({searchM: -1}) as {searchM?: number}).searchM, undefined);
    assert.equal((read({searchM: "far"}) as {searchM?: number}).searchM, undefined);
});

test("egg raids: a nest strike is read with its brood id (and the page's point only when sane); the eggs message is bounded", () => {
    const brood = "22222222-2222-4222-8222-222222222222";
    const strike = (target: object) => parseClientText(JSON.stringify({t: "act", act: "strike", seq: 3, target}));
    assert.deepEqual(strike({kind: "nest", broodId: brood}), {t: "act", act: "strike", seq: 3, target: {kind: "nest", broodId: brood}});
    assert.deepEqual(strike({kind: "nest", broodId: brood, at: {x: 1.5, z: -2}}), {t: "act", act: "strike", seq: 3, target: {kind: "nest", broodId: brood, at: {x: 1.5, z: -2}}});
    assert.deepEqual((strike({kind: "nest", broodId: brood, at: {x: "far", z: 0}}) as {target: object}).target, {kind: "nest", broodId: brood});
    assert.equal(strike({kind: "nest", broodId: "not-a-uuid"}), null);
    const kinds = Array.from({length: MAX_EGG_KINDS}, () => "11111111-1111-4111-8111-111111111111");
    const text = JSON.stringify({t: "eggs", kinds});
    assert.ok(text.length <= 2000, `the eggs message fits a text frame: ${text.length}`);
    assert.deepEqual(parseServerText(text), {t: "eggs", kinds});
    assert.equal(parseServerText(JSON.stringify({t: "eggs", kinds: [...kinds, "x"]})), null);
});

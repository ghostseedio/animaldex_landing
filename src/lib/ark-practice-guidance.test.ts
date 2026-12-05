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

test("steering screens: no bar over the world, no first-time card, no Lines pill; the toolbar's lines switch; the controls under the card's ?", () => {
    // (The owner, 12-05: "2 lines buttons instead of just reusing the same line icon button", "REMOVE the How to play
    // popup", "REMOVE the whole top steering bar", the controls text "in a small ? button that is NOT prominent".)
    const panel = readFileSync(join(process.cwd(), "src/ark-practice/practice-panel.tsx"), "utf8");
    const hud = readFileSync(join(process.cwd(), "src/ark-scene/control/hud.ts"), "utf8");
    const view = readFileSync(join(process.cwd(), "src/app/[locale]/(composited)/ark/ark-view.tsx"), "utf8");
    for (const [name, src] of [["practice", panel], ["live", hud]] as const) {
        assert.ok(!src.includes("data-ark-lines") && !src.includes("arkSetRelationLinesOn"), `${name}: no Lines pill of its own`);
        assert.ok(!src.includes("data-ark-steps") && !src.includes("arkSteps") && !src.includes("How to play"), `${name}: no first-time card`);
        assert.ok(src.includes("ark-steer-help") && (src.includes("data-ark-steer-help") || src.includes("arkSteerHelp")), `${name}: the card's ? with the controls`);
        assert.ok(src.includes("data-ark-steer-card") || src.includes("arkSteerCard"), `${name}: the card the live log keeps clear of`);
        assert.ok(!src.includes("holdLiveLog") && !src.includes("tuckUnderRow"), `${name}: the live log and the toolbar stay`);
    }
    assert.ok(!panel.includes("ark-practice-stop") && !hud.includes("HUD_WORDS.stop)"), "no Stop pill: Esc, the card's Steer or another animal");
    assert.ok(panel.includes("data-ark-prompt") && panel.includes("practicePrompt("), "the prompt stays");
    assert.ok(panel.includes('import("@/app/[locale]/(composited)/ark/ark-steer-lines")'), "live's lines, lazily");
    assert.ok(/lines=\{selected \|\| controlling \|\| practiceSteering \?/.test(view), "the toolbar's lines switch while steering, live or practice");
});

test("another animal chosen while steering ends it (live and practice), and the steered one's lines are the selected view's", () => {
    const scene = readFileSync(join(process.cwd(), "src/ark-scene/index.ts"), "utf8");
    const live = readFileSync(join(process.cwd(), "src/ark-scene/control/scene-live.ts"), "utf8");
    const panel = readFileSync(join(process.cwd(), "src/ark-practice/practice-panel.tsx"), "utf8");
    const lines = readFileSync(join(process.cwd(), "src/app/[locale]/(composited)/ark/ark-steer-lines.tsx"), "utf8");
    assert.ok(/if \(id && puppet && id !== puppet\.id\) \{\s*steerAway\(window, id\);/.test(scene), "the scene says so on select");
    assert.ok(live.includes("window.addEventListener(ARK_STEER_AWAY_EVENT, away)") && live.includes('const away = () => finish("player", "player")'), "live ends as Stop does");
    assert.ok(panel.includes("window.addEventListener(ARK_STEER_AWAY_EVENT, away)") && panel.includes("const away = () => stop()"), "practice stops");
    assert.ok(!lines.includes("filter((x) => x.sense !== null)"), "every line in its range, not only what it senses");
});

test("eating (and a few seconds after), no prey or nest is pointed out (coordinator 70, 12-05: a fed predator ignores prey)", () => {
    const all = {...base, buttons: [{kind: "hunt" as const}, {kind: "eggs" as const}], prey: {name: "Bar-headed Goose"}, nest: true};
    assert.equal(practicePrompt({...all, sated: true}), null);
    assert.equal(practicePrompt({...all, sated: true, threat: {name: "Dhole"}})?.tone, "danger", "danger is still said");
    assert.equal(practicePrompt({...all, sated: false})?.text, HUD_WORDS.prompts.prey("Bar-headed Goose"));
});

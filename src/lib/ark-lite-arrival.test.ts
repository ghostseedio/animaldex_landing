import {readFileSync} from "node:fs";
import {behaviourProfile} from "@/ark-scene/behaviour-profile";
import {LITE_STAGE_CALM, LITE_STAGE_WAIT, liteStageHeight, underWater} from "@/ark-scene/lite/arrival-stage";
import {ARRIVAL_LIE_SECONDS, arrivalLiePhase} from "@/ark-scene/arrival-wait";
import assert from "node:assert/strict";
import test from "node:test";
import {LITE_ARRIVAL_MOST, liteArrival, liteStanding, stageRows, type LiteArrivalIn, type StageClips} from "@/ark-scene/lite/arrival-plan";

/** Lane ARRIVAL-SCENE, Ark Lite: how one animal comes in on the small stage. */

const CAT: StageClips = {walk: {seconds: 0.64, ground_speed: 1}, run: {seconds: 0.39, ground_speed: 3.65}, idle: {seconds: 6}, lie_down: {seconds: 1.6}, sleep: {seconds: 3.4}};
const base: LiteArrivalIn = {clips: CAT, flies: false, swims: false, style: null, metres: 0.5, height: 0.6, out: 2.5, asleep: false};
const step = 1 / 60;

test("on the ground: at its walk's own pace, its feet where they were put, to its place", () => {
    const plan = liteArrival(base)!;
    assert.equal(plan.way, "ground");
    let last = plan.pose(0);
    assert.equal(last.left, 2.5);
    for (let t = step; t < plan.stopAt; t += step) {
        const at = plan.pose(t);
        const moved = last.left - at.left;
        assert.ok(moved >= -1e-9 && moved <= step * 1.001, "never back, never quicker than its walk");
        const [a, b] = [last.plays.find((p) => p.name === "walk")!, at.plays.find((p) => p.name === "walk")!];
        const turned = b.phase - a.phase + (b.phase < a.phase - 0.5 ? 1 : 0);
        assert.ok(Math.abs(turned * 0.64 - moved) < 1e-6, "the clip goes on by the way covered");
        last = at;
    }
    assert.equal(plan.pose(plan.stopAt).left, 0);
    assert.deepEqual(plan.pose(plan.stopAt + 1).plays.map((p) => p.name), ["idle"]);
});

test("too slow to cross in time: its next gait, or, with none, the last stretch at its own pace", () => {
    assert.equal(liteArrival({...base, out: 8})!.pose(0.5).plays[0].name, "run");
    const slow = liteArrival({...base, clips: {walk: {seconds: 1, ground_speed: 0.1}, idle: {seconds: 2}}})!;
    assert.ok(slow.pose(0).left <= 0.1 * LITE_ARRIVAL_MOST + 1e-9 && slow.stopAt < LITE_ARRIVAL_MOST + 0.5);
});

test("asleep now: it comes in, lies down, and sleeps", () => {
    const plan = liteArrival({...base, asleep: true})!;
    const names = (t: number) => plan.pose(plan.stopAt + t).plays.map((p) => p.name);
    assert.deepEqual(names(1), ["idle"]);
    assert.deepEqual(names(2.5), ["lie_down"]);
    assert.deepEqual(names(5), ["sleep"]);
    assert.ok(plan.doneAt - plan.stopAt > 3.5);
});

test("asleep now: down over a second and more, its own quick clip slowed; with none, a slow blend", () => {
    const quick = liteArrival({...base, asleep: true, clips: {...CAT, lie_down: {seconds: 0.6}}})!;
    const down = (t: number) => quick.pose(quick.stopAt + t).plays.find((p) => p.name === "lie_down")?.phase ?? null;
    assert.ok(down(1.5 + ARRIVAL_LIE_SECONDS * 0.5)! > 0.45 && down(1.5 + ARRIVAL_LIE_SECONDS * 0.5)! < 0.55);
    assert.ok(ARRIVAL_LIE_SECONDS >= 1 && ARRIVAL_LIE_SECONDS <= 1.5);
    // (Stepped a frame at a time, as in 3D: never back, there in its time, and no drop: a tenth of a second is under an eighth of the way.)
    const cubic = (p: number) => (p < 0.5 ? 4 * p ** 3 : 1 - (2 - 2 * p) ** 3 / 2);
    let phase = 0;
    for (let k = 0; k < 14; k++) {
        const next = arrivalLiePhase(phase, 0.1, 0.6);
        assert.ok(next > phase && cubic(next) - cubic(phase) < 0.12, `${k}: ${phase} ${next}`);
        phase = next;
    }
    assert.ok(phase > 0.99);
    assert.ok(Math.abs(arrivalLiePhase(0.2, 0.2, 2) - 0.3) < 1e-9, "its own long way down as it is");
    const none = liteArrival({...base, asleep: true, clips: {walk: CAT.walk, idle: CAT.idle, sleep: CAT.sleep}})!;
    const weight = none.pose(none.stopAt + 1.5 + 0.6).plays.find((p) => p.name === "sleep")!.weight;
    assert.ok(weight > 0.4 && weight < 0.6);
});

test("by air: down on its wing beat, its landing the last of it, never through the ground", () => {
    const plan = liteArrival({...base, flies: true, clips: {flap: {seconds: 0.155}, land: {seconds: 1, rise_h: 1.2}, idle: {seconds: 2}, walk: {seconds: 0.2, ground_speed: 1.2}}})!;
    assert.equal(plan.way, "air");
    let last = plan.pose(0);
    for (let t = step; t < plan.doneAt; t += step) {
        const at = plan.pose(t);
        assert.ok(at.up >= 0 && at.up <= last.up + 1e-9 && at.left <= last.left + 1e-9);
        assert.ok(Math.abs(at.plays.reduce((sum, p) => sum + p.weight, 0) - 1) < 1e-6);
        last = at;
    }
    assert.equal(last.left, 0);
    assert.equal(last.up, 0);
});

test("in the water: at its cruise, slowing to hold its place; a rig is not needed", () => {
    const plan = liteArrival({...base, clips: null, swims: true, style: "subcarangiform", metres: 0.15})!;
    assert.equal(plan.way, "water");
    assert.ok(plan.stopAt > 1.8 && plan.stopAt < LITE_ARRIVAL_MOST + 1.1);
    assert.ok(Math.abs(plan.pose(plan.stopAt + 3).up) < 0.03);
});

test("a duck, a goose or a swan stands on the ground, never under the water it floats on", () => {
    for (const slug of ["mallard", "muscovy-duck", "greylag-goose", "mute-swan", "canada-goose", "egyptian-goose", "domestic-goose", "mandarin-duck", "eurasian-coot"]) {
        assert.equal(underWater(behaviourProfile(slug)), false, slug);
    }
    for (const slug of ["goldfish", "guppy", "green-sea-turtle", "common-octopus", "humboldt-penguin"]) assert.equal(underWater(behaviourProfile(slug)), true, slug);
});

test("a snail or a slug has no rig and needs none: already there, gliding the last stretch at its own pace, then still", () => {
    for (const slug of ["grovesnail", "giant-african-land-snail", "leopard-slug"]) {
        const {creep} = behaviourProfile(slug);
        assert.ok(creep, slug);
        const snail = {...base, clips: null, creep, metres: 0.05};
        const plan = liteArrival(snail)!;
        assert.equal(plan.way, "ground");
        assert.ok(plan.pose(0).left > 0 && plan.pose(0).left < 0.2, "in the picture from the start");
        let last = plan.pose(0);
        for (let t = step; t < plan.stopAt + 1; t += step) {
            const at = plan.pose(t);
            assert.ok(at.left <= last.left && last.left - at.left <= (creep / 0.05) * step + 1e-9 && at.up === 0 && !at.plays.length);
            last = at;
        }
        assert.equal(last.left, 0);
        assert.deepEqual(liteStanding(snail).pose(3).plays, []);
    }
    const stage = readFileSync("src/ark-scene/lite/arrival-stage.ts", "utf8");
    assert.match(stage, /let moves = water \|\| creeps;/, "no rig is waited for");
});

test("no movement of its own to show: no stage", () => {
    assert.equal(liteArrival({...base, clips: null}), null);
    assert.equal(liteArrival({...base, clips: {idle: {seconds: 2}}}), null);
    assert.equal(liteArrival({...base, clips: null, swims: true}), null);
});

test("a clip's rows: its first at the start, its closing one at the end", () => {
    assert.deepEqual(stageRows({row: 10, rows: 5}, 0), [10, 11, 0]);
    assert.deepEqual(stageRows({row: 10, rows: 5}, 1), [14, 14, 0]);
    assert.deepEqual(stageRows({row: 10, rows: 5}, 0.625), [12, 13, 0.5]);
});

test("the stage's height: never 0 in a web view whose vh is 0, clear of the app's bar and its panel", () => {
    assert.deepEqual(liteStageHeight(800, 0, 0), {top: 0, clear: 300});
    assert.deepEqual(liteStageHeight(844, 105, 473), {top: 105, clear: 266}, "an iPhone: under the bar, over the half-open panel");
    assert.ok(liteStageHeight(0, 0, 0).clear >= 150);
    assert.ok(liteStageHeight(844, 105, 800).clear >= 150, "a panel all the way up: still a stage");
    const stage = readFileSync("src/ark-scene/lite/arrival-stage.ts", "utf8");
    assert.ok(!/\d(vh|dvh|svh)\b/.test(stage), "no viewport units");
    assert.ok(stage.indexOf("height < LITE_STAGE_SEEN") > 0 && stage.indexOf("height < LITE_STAGE_SEEN") < stage.indexOf('tell("started")'), "`started` only once it is there to see");
});

test("a page loaded ahead has no safe area until it is shown: what covers the top is read anew, and the stage set out again as it opens", () => {
    const cover = readFileSync("src/ark-scene/top-cover.ts", "utf8");
    assert.ok(!/measured/.test(cover) && /return probe\.getBoundingClientRect\(\)\.height/.test(cover), "never remembered");
    const stage = readFileSync("src/ark-scene/lite/arrival-stage.ts", "utf8");
    assert.ok(/refit\(\);\s*draw\(0, 0\);\s*openStage\(\)/.test(stage));
    // (iPhone: a 59 px notch over the app's 46 px bar; its name then starts 10 px under both.)
    assert.equal(liteStageHeight(874, 105, 489).top, 105);
});

test("a slow phone: a model still coming is waited for, its place quiet meanwhile; none, or failed, is not", () => {
    assert.equal(LITE_STAGE_WAIT, 12);
    assert.ok(LITE_STAGE_CALM > 0.2 && LITE_STAGE_CALM < 1.5);
    const stage = readFileSync("src/ark-scene/lite/arrival-stage.ts", "utf8");
    // The quiet stage only for one known to have a body and a way to move, and it says nothing to the host.
    assert.match(stage, /listed && moves && performance\.now\(\) - shownAt > LITE_STAGE_CALM/);
    // Known to have none, or the list itself did not come: not waited for either way (only the first is final).
    assert.match(stage, /if \(rigs\.available\(slug\)\) moves = true;\s*(?:\/\/[^\n]*\s*)?else if \(index\) refuse\(\);\s*else end\(\);/);
    assert.match(stage, /const refuse = \(\) => \{\s*if \(!disposed\) options\.refused\?\.\(\);\s*end\(\);/);
    assert.match(stage, /throw new Error\("no model"\)/);
    assert.match(stage, /\(\) => end\(\)\s*\);/);
    const calm = stage.slice(stage.indexOf("const showCalm"), stage.indexOf("shut = () =>"));
    assert.ok(calm.length > 0 && !calm.includes("tell("));
    // Closed again, a redraw of Lite does not put it back.
    assert.match(readFileSync("src/ark-scene/lite/lite-view.ts", "utf8"), /state === "none" && ask === stageAsk\) stage = null/);
});

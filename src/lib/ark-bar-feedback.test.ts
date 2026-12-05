import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {ArkBarWatch, arkBarTagAllowed, arkBarTagDelta, arkMergeBarTags, ARK_BAR_TAG_QUIET_S} from "@/lib/ark-bar-feedback";
import type {ArkStatusBar} from "@/lib/ark-animal-status";

const bar = (value: number): ArkStatusBar => ({value, tone: "good", state: "fed"});
const bars = (fed: number | null, health: number | null = 1, energy: number | null = null) => ({fed: fed === null ? null : bar(fed), health: health === null ? null : bar(health), energy: energy === null ? null : bar(energy)});

test("a meal of many samples is one rise, told once it is over", () => {
    const watch = new ArkBarWatch();
    assert.deepEqual(watch.sample(bars(0.4), 0), []);
    let t = 0;
    for (const fed of [0.43, 0.47, 0.5, 0.55]) assert.deepEqual(watch.sample(bars(fed), ++t), [], "not while it is still eating");
    assert.deepEqual(watch.sample(bars(0.55), t + 1), [], "a second without change is not yet the end");
    assert.deepEqual(watch.sample(bars(0.55), t + ARK_BAR_TAG_QUIET_S), [{kind: "fed", delta: 15}]);
    assert.deepEqual(watch.sample(bars(0.55), t + 10), [], "told once");
});

test("a meal (the fed bar eating) and a sleep (energy asleep) are one tag each when they end, however slowly they rise", () => {
    const watch = new ArkBarWatch();
    const fed = (value: number, state: ArkStatusBar["state"]) => ({fed: {value, tone: "good" as const, state}, health: null, energy: null});
    watch.sample(fed(0.4, "low"), 0);
    let t = 0;
    // An 80 s slot's steps: long quiet stretches between small rises.
    for (const value of [0.41, 0.41, 0.42, 0.42, 0.43, 0.43, 0.45, 0.45, 0.47]) assert.deepEqual(watch.sample(fed(value, "eating"), (t += 40)), []);
    assert.deepEqual(watch.sample(fed(0.47, "fed"), (t += 40)), [{kind: "fed", delta: 7}]);
    const rest = new ArkBarWatch();
    const energy = (value: number, state: ArkStatusBar["state"]) => ({fed: null, health: null, energy: {value, tone: "good" as const, state}});
    rest.sample(energy(0.3, "awake"), 0);
    for (let i = 1; i <= 40; i++) assert.deepEqual(rest.sample(energy(0.3 + i * 0.01, "asleep"), i * 60), []);
    assert.deepEqual(rest.sample(energy(0.7, "awake"), 41 * 60), [{kind: "energy", delta: 40}]);
});

test("the day's slow drains are never told; a wound is, and healing", () => {
    const watch = new ArkBarWatch();
    watch.sample(bars(0.9, 1, 0.9), 0);
    let t = 0;
    for (let i = 1; i <= 30; i++) assert.deepEqual(watch.sample(bars(0.9 - i * 0.01, 1, 0.9 - i * 0.01), ++t), []);
    assert.deepEqual(watch.sample(bars(0.6, 1, 0.6), t + 5), []);
    t += 5;
    watch.sample(bars(0.6, 0.92, 0.6), ++t);
    assert.deepEqual(watch.sample(bars(0.6, 0.92, 0.6), t + ARK_BAR_TAG_QUIET_S), [{kind: "health", delta: -8}]);
    t += ARK_BAR_TAG_QUIET_S;
    watch.sample(bars(0.6, 1, 0.6), ++t);
    assert.deepEqual(watch.sample(bars(0.6, 1, 0.6), t + ARK_BAR_TAG_QUIET_S), [{kind: "health", delta: 8}]);
});

test("a big run is told at once; a turn tells the run before it; tiny changes never", () => {
    const watch = new ArkBarWatch();
    watch.sample(bars(0.3), 0);
    assert.deepEqual(watch.sample(bars(0.6), 1), [{kind: "fed", delta: 30}]);
    watch.sample(bars(0.62), 2);
    assert.deepEqual(watch.sample(bars(0.62), 2 + ARK_BAR_TAG_QUIET_S), [], "2 points: under the floor");
    const health = new ArkBarWatch();
    health.sample(bars(0.5, 1), 0);
    health.sample(bars(0.5, 0.8), 1);
    assert.deepEqual(health.sample(bars(0.5, 0.9), 2), [{kind: "health", delta: -20}], "the drop is told when it turns");
});

test("bars that go away start again; a rest's rise is told", () => {
    const watch = new ArkBarWatch();
    watch.sample(bars(0.5, 1, 0.4), 0);
    assert.deepEqual(watch.sample(bars(null, 1, 0.5), 1), []);
    assert.deepEqual(watch.sample(bars(0.9, 1, 0.5), 2), [], "fed came back: a new start, not a +40");
    assert.deepEqual(watch.sample(bars(0.9, 1, 0.5), 2 + ARK_BAR_TAG_QUIET_S), [{kind: "energy", delta: 10}]);
});

test("merged: one per kind, kill and mating first", () => {
    assert.deepEqual(arkMergeBarTags([{kind: "fed", delta: 12}], [{kind: "kill", delta: null}, {kind: "fed", delta: 3}]), [{kind: "kill", delta: null}, {kind: "fed", delta: 15}]);
    assert.deepEqual(arkMergeBarTags([{kind: "health", delta: 5}, {kind: "health", delta: -5}]), []);
    assert.deepEqual(arkMergeBarTags([{kind: "mate", delta: null}, {kind: "mate", delta: null}]), [{kind: "mate", delta: null}]);
});

test("the delta in the reader's numerals, a true minus", () => {
    assert.equal(arkBarTagDelta({kind: "fed", delta: 12}, "en"), "+12");
    assert.equal(arkBarTagDelta({kind: "health", delta: -8}, "en"), "−8");
    assert.equal(arkBarTagDelta({kind: "fed", delta: 12}, "ar-EG"), new Intl.NumberFormat("ar-EG", {signDisplay: "always"}).format(12));
    assert.equal(arkBarTagDelta({kind: "kill", delta: null}, "en"), "");
});

test("who may show one: the selected and the steered always; others close by, three at most", () => {
    const base = {selected: "a", steered: "b", othersShowing: 0};
    assert.ok(arkBarTagAllowed({...base, id: "a", distance: 500}));
    assert.ok(arkBarTagAllowed({...base, id: "b", distance: 500}));
    assert.ok(arkBarTagAllowed({...base, id: "c", distance: 19}));
    assert.ok(!arkBarTagAllowed({...base, id: "c", distance: 21}));
    assert.ok(!arkBarTagAllowed({...base, id: "c", distance: 5, othersShowing: 3}));
});

// The wiring (source guards): the real bars, a DOM overlay with no words, the sound for the steered one's meals and kills only.
const read = (file: string) => readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");

test("wired to the bars themselves: the selected one's status, practice's HUD, the live HUD", () => {
    const scene = read("src/ark-scene/index.ts");
    assert.match(scene, /const changes = pickWatch\.sample\(selectedStatus\.bars, now \/ 1000\);\n\s*if \(changes\.length && puppet\?\.id !== entry\.animal\.id\) tagBars\(entry\.animal\.id, changes\);/);
    assert.match(scene, /liveMeals\.feeding\(epoch\)/);
    assert.match(scene, /liveMatings\.pairs\(epoch\)/);
    assert.match(scene, /barTags: \(id: string, tags: ArkBarTag\[\]\) => tagBars\(id, tags\)/);
    assert.match(read("src/ark-practice/practice-panel.tsx"), /const changes = barWatch\.sample\(bars, now \/ 1000\);\n\s*if \(changes\.length\) handle\?\.barTags\?\.\(run\.animal\.id, changes\);/);
    assert.match(read("src/ark-scene/control/index.ts"), /this\.barWatch\.sample\(bars, now \/ 1000\)/);
    assert.match(read("src/ark-scene/control/scene-live.ts"), /onBarTags: \(tags\) => scene\.barTags\?\.\(id, tags\)/);
});

test("the tags: a DOM overlay hidden from screen readers, the bar set's icons, no emoji; the sound only for the steered one", () => {
    const tags = read("src/ark-scene/bar-tags.ts");
    assert.match(tags, /layer\.setAttribute\("aria-hidden", "true"\)/);
    assert.match(tags, /arkBarIconSvg\(bar, 13\)/);
    assert.doesNotMatch(tags, /\p{Extended_Pictographic}/u);
    assert.doesNotMatch(tags, /WebGLRenderer|new Mesh|Sprite/);
    const scene = read("src/ark-scene/index.ts");
    const tagBars = scene.slice(scene.indexOf("    const tagBars = ("), scene.indexOf("    // Decision 240") > 0 ? scene.indexOf("    };\n", scene.indexOf("    const tagBars = (")) : undefined);
    assert.match(tagBars, /if \(id === steered\) \{[\s\S]*uiSound\("success"\)/);
    assert.equal((scene.match(/uiSound\(/g) ?? []).length, 1, "no other ui sound from the tags");
});

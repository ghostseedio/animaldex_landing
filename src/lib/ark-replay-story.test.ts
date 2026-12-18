/**
 * Order replays, lane ORDER-EXPERIENCE (`src/ark-scene/replay-order/story.ts`): the host's `replay:story` (the order card's own words
 * for the beats and the key moment) read closed and bounded, mapped to play time; the captions and the slow-down read from it.
 */

import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {inStoryMoment, readReplayStory, STORY_SLOW, storyLineAt} from "@/ark-scene/replay-order/story";

const same = (f: number) => f;

test("story: lines and the moment are read, sorted, mapped to play time and clamped to the replay", () => {
    const story = readReplayStory({type: "replay:story", lines: [{t_ms: 6000, kind: "dizzy", text: "Whoa… so dizzy…"}, {t_ms: 0, kind: "spin", text: "Spinning round… 5 times!"}], moment: {t_ms: 6000, kind: "dizzy", text: "Whoa… so dizzy…"}}, same, 8000)!;
    assert.deepEqual(story.lines, [{at: 0, text: "Spinning round… 5 times!"}, {at: 6000, text: "Whoa… so dizzy…"}]);
    assert.deepEqual(story.moment, {at: 6000, text: "Whoa… so dizzy…"});
    // (A cut: the file's time maps through the host's function; past the end is the end.)
    const cut = readReplayStory({lines: [{t_ms: 50_000, text: "late"}]}, (f) => f - 30_000, 8000)!;
    assert.equal(cut.lines[0].at, 8000);
});

test("story: anything malformed is dropped; a story with nothing in it is none", () => {
    assert.equal(readReplayStory({type: "replay:story"}, same, 1000), null);
    assert.equal(readReplayStory({lines: "nope", moment: 3}, same, 1000), null);
    const s = readReplayStory({lines: [{t_ms: -1, text: "x"}, {t_ms: 10, text: ""}, {t_ms: 20, text: 7}, {t_ms: 30, text: " ok "}, null, 5], moment: {t_ms: "1", text: "x"}}, same, 1000)!;
    assert.deepEqual(s, {lines: [{at: 30, text: "ok"}], moment: null});
    const long = readReplayStory({lines: Array.from({length: 40}, (_, i) => ({t_ms: i, text: "y".repeat(500)}))}, same, 1000)!;
    assert.equal(long.lines.length, 16);
    assert.equal(long.lines[0].text.length, 200);
});

test("story: the caption is the last line begun; the slow-down window is around the moment only", () => {
    const story = readReplayStory({lines: [{t_ms: 0, text: "a"}, {t_ms: 4000, text: "b"}], moment: {t_ms: 4000, text: "b"}}, same, 9000);
    assert.equal(storyLineAt(story, 0), "a");
    assert.equal(storyLineAt(story, 3998), "a");
    assert.equal(storyLineAt(story, 4000), "b");
    assert.equal(storyLineAt(null, 10), null);
    assert.equal(inStoryMoment(story, 4000 - STORY_SLOW.lead - 1), false);
    assert.equal(inStoryMoment(story, 4000 - STORY_SLOW.lead), true);
    assert.equal(inStoryMoment(story, 4000 + STORY_SLOW.tail), true);
    assert.equal(inStoryMoment(story, 4000 + STORY_SLOW.tail + 1), false);
    assert.equal(inStoryMoment(null, 4000), false);
    assert.ok(STORY_SLOW.rate > 0.3 && STORY_SLOW.rate < 1, "a slow-down, never a stop");
});

test("story wiring: the player only changes speed or captions through the story (no story: as before), and the speed button ends a slow-down", () => {
    const entry = readFileSync(new URL("../ark-scene/replay-order/entry.ts", import.meta.url), "utf8");
    assert.match(entry, /if \(m\.type === "replay:story"\) story = readReplayStory\(m, \(f\) => playMsAt\(plan, f\), plan\.duration\);/);
    assert.match(entry, /const told = captions \? storyLineAt\(story, play\) : null;/);
    assert.match(entry, /if \(!reduced && !clock\.paused\) \{/, "calm motion never slows or zooms");
    assert.match(entry, /slowmo = false;\n            return clock\.speed;/);
});

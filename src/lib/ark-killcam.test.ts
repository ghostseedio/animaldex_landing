import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import test from "node:test";

// KILLCAM (owner-approved, coordinator 70, 2026-12-05): tapping a PAST line of the live log replays its act on this
// screen only, with the moment clips' cinematic camera, a "Replay · 12 min ago" bar (Skip, Replay again, Clip), and the
// view back on the live world where it was when it ends. The scene is WebGL (checked in a browser); these pin the wiring.

const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8");
const seen = read("src/ark-scene/seen/index.ts");
const watch = read("src/ark-scene/seen/watch.ts");
const controller = read("src/ark-scene/live/controller.ts");

test("a past line is replayed, not refused: past its watch window, or its act over", () => {
    assert.match(seen, /const replayed = since > \(WATCH_FOR\[plan\.kind\] \?\? 0\) \|\| actOver\(plan, now \/ 1000\);/);
    assert.doesNotMatch(seen, /since > \(WATCH_FOR\[plan\.kind\] \?\? 0\)\) return false/);
    // (Courtships', contests' and blood meals' rows kept for it: the live cast never acts them.)
    assert.match(seen, /planArkEventReplay\(eventId, rows\.concat\(replayRows\), read, \{now\}\)/);
    assert.match(seen, /const REPLAY_ONLY_KINDS: ReadonlySet<string> = new Set\(\["courting", "contest", "blood_meal"\]\);/);
    assert.match(controller, /say === "courting" \|\| say === "contest" \|\| say === "bloodMeal"\)\) \{/);
    assert.match(controller, /const SEEN_KINDS: ReadonlySet<string> = new Set\(\[[^\]]*"courting", "contest", "blood_meal"\]\);/);
});

test("a replay is cinematic, gives the view back, and hands the live acts back", () => {
    assert.match(watch, /\.\.\.\(replayed \? \{look: "cinematic" as const\} : \{\}\)/);
    assert.match(watch, /if \(replayed && \(why === "done" \|\| why === "skipped"\)\) \{\s*handle\.select\(null\);\s*handle\.follow\(null\);\s*handle\.setView\(from\);/);
    assert.match(controller, /if \(replayed\) \{\s*if \(why !== "replaced"\) this\.refeed\(\);\s*return;\s*\}/);
    assert.match(controller, /this\.keepRows\(body\.events \?\? \[\]\);/);
});

test("its bar: how long ago, Skip, Replay again, Clip; counted as a replay", () => {
    assert.match(seen, /words\.replayAgo\.replace\("\{ago\}", agoText\(Date\.parse\(plan\.at\), nowMs\)\)/);
    assert.match(seen, /button\(words\.skip, \(\) => stopWatch\("skipped"\)\);/);
    assert.match(seen, /button\(words\.replayAgain, /);
    assert.match(seen, /button\(words\.clip, /);
    assert.match(seen, /trackArk\("ark_replay_viewed", \{events_count: 1, skipped: why !== "done"\}\)/);
    // (The clip's recorder and the counter are loaded on use: nothing added to the page's first load.)
    assert.match(seen, /await import\("@\/ark-scene\/moment-clip"\)/);
    assert.doesNotMatch(seen, /^import .*moment-clip/m);
});

test("while a replay's bar is up, the panel's launcher is hidden (12-05 fix); the 'Try steering' chip is gone (owner, 12-05)", () => {
    assert.match(seen, /bar\.dataset\.arkReplay = "1";/);
    assert.match(seen, /html:has\(\[data-ark-replay="1"\]\) \[data-testid="ark-practice-launcher"\]\{display:none!important\}/);
    assert.match(seen, /hideSteeringDuringReplays\(\);\s*options\.host!\.appendChild\(bar\);/);
    // (GUIDE-MERGE, 12-19: no launcher at all now: the card's one "Guide {name}" is the way in.)
    assert.doesNotMatch(read("src/ark-practice/practice-panel.tsx"), /data-testid="ark-practice-launcher"/);
    // UI clean-up (the owner, 12-05): no "Try steering" anywhere: the card's "Steer" is the way in, for a newcomer too.
    for (const file of ["src/ark-practice/practice-host.tsx", "src/ark-practice/practice-panel.tsx"]) {
        const code = read(file).replace(/^\s*(\/\/|\*|\/\*\*).*$/gm, "");
        assert.doesNotMatch(code, /ark-try-steering|ark-practice-choose|"Try steering"|Choose an animal/, file);
    }
    // (GUIDE-MERGE, 12-19: no launcher chip at all: the card's one "Guide {name}" is the way in.)
    assert.doesNotMatch(read("src/ark-practice/practice-panel.tsx"), /\{trialFirst \? null : \(\s*<button type="button" className=\{chip\}/);
});

test("the bar's title is the tapped line's own sentence, its time a friendly translated one (12-05 fix)", () => {
    // (A tap passes the log's sentence, "A Common Kestrel caught a Ruddy Ground Dove", never an internal label.)
    assert.match(controller, /return this\.lineText\(line as ArkLiveLine\);[\s\S]{0,120}this\.seen\.watch\(eventId, text,/);
    assert.match(seen, /line\.textContent = text;/);
    assert.match(seen, /return words\.minutesAgo\.replace\("\{n\}", String\(minutes\)\);/);
    assert.match(seen, /return words\.hoursAgo\.replace\("\{n\}", String\(Math\.floor\(minutes \/ 60\)\)\);/);
});

test("never through walls (12-05): a replay's subject gets the town's indoor cutaway, as a steered animal does", () => {
    const shot = read("src/ark-scene/replay/shot.ts");
    const index = read("src/ark-scene/index.ts");
    assert.match(shot, /function cone\(at: ArkCameraView \| null\) \{\s*indoors\(at\);/);
    assert.match(shot, /handle\.setWatchedCut\?\.\(id\);/);
    assert.match(shot, /ended = true;\s*cutOn = null;\s*handle\.setWatchedCut\?\.\(null\);/);
    assert.match(index, /const at = entry && \(entry\.steered \|\| entry\.animal\.id === cutWatched\) \? entry\.middle : null;/);
    assert.match(index, /indoorCut\(followed\?\.steered \|\| !cutWatched \? followed : findEntry\(cutWatched\) \?\? followed\);/);
    assert.match(index, /setWatchedCut: \(id\) => \{\s*cutWatched = id;/);
});

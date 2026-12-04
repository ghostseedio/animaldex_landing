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
    // (Courtships' and contests' rows kept for it: the live cast never acts them.)
    assert.match(seen, /planArkEventReplay\(eventId, rows\.concat\(replayRows\), read, \{now\}\)/);
    assert.match(controller, /say === "courting" \|\| say === "contest"\)\) \{/);
    assert.match(controller, /const SEEN_KINDS: ReadonlySet<string> = new Set\(\[[^\]]*"courting", "contest"\]\);/);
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

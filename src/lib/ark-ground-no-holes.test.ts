import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import test from "node:test";

// LOOK (coordinator 70, 2026-12-05): the low tier's pale far shore. Under memory pressure the streamer cuts its
// distances, the island's far ground tiles went out and the sea's shallows showed through where the land is.

test("the ground's tiles past the map distance are drawn as the map, never a hole (the scenery on them stays out)", () => {
    const scene = readFileSync(path.join(process.cwd(), "src/ark-scene/index.ts"), "utf8");
    assert.match(scene, /groundStates\[k\] = states\[k\] === STATE_OUT \? STATE_MAP : states\[k\];/);
    assert.match(scene, /landscape\?\.tiles\.apply\(groundStates, performance\.now\(\) \/ 1000\);/);
    assert.doesNotMatch(scene, /landscape\?\.tiles\.apply\(states,/);
    // The rest still follows the streamer's own states.
    assert.match(scene, /applyDrawn\(all\);\n\s+\/\/ The props only in full\.\n\s+streamCull\.apply\(all \? null : atIn\);/);
});

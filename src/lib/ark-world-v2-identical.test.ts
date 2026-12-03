import "@/lib/ark-world-v2-first";
import assert from "node:assert/strict";
import test from "node:test";
import goldens from "@/lib/ark-world-v2-fingerprint.json";
import {v2Fingerprint} from "@/lib/ark-world-v2-fingerprint";
import {setArkWorld} from "@/ark-scene/world";

/**
 * WORLD-LAYOUT (docs/ark/world-layout/PLAN.md §3.6, coordinator 2026-12-01: "every stage merges behind the switch OFF,
 * with v2 byte-identical"): the v2 wild island, every source the scene, the engine's atlas and the control bake read,
 * hashed against the fingerprint recorded at 7bd25138 before the v3 work began (per platform, below); then once more after a trip to v3 and
 * back (the layout's live bindings and caches return exactly).
 */

/**
 * Per platform: Node's Math.sin, cos, exp, pow, log and atan2 differ in the last bit between darwin-arm64, linux-arm64
 * and linux-x64 (measured 2026-12-03, Node 22.13.0, ~/AnimalDex-work/ci-green/mathprobe.js), and the island's noise,
 * placements and hashes follow them. The pin was recorded on darwin-arm64 at 7bd25138; linux-x64 (GitHub CI) was
 * recorded 2026-12-03 from the same code whose darwin-arm64 print still equals that pin, so it is 7bd25138's v2 as
 * linux-x64 computes it. Another platform has no pin and the check says so (`scripts/ark-world-v2-fingerprint.mts
 * --write` records one).
 */
const PLATFORM = `${process.platform}-${process.arch}`;
const golden = (goldens as Record<string, Record<string, string>>)[PLATFORM];
const NO_PIN = golden ? false : `no v2 pin for ${PLATFORM} (pinned: ${Object.keys(goldens).join(", ")})`;

test("v2 is byte for byte what it was at 7bd25138", {skip: NO_PIN}, () => {
    assert.deepEqual(v2Fingerprint(), golden);
});

test("v2 → v3 → v2: every source returns byte for byte", () => {
    const before = v2Fingerprint();
    setArkWorld("v3");
    setArkWorld("v2");
    const after = v2Fingerprint();
    assert.deepEqual(after, before, "the trip to v3 and back changes nothing");
    if (golden) assert.deepEqual(after, golden);
});

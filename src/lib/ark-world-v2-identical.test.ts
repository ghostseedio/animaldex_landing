import "@/lib/ark-world-v2-first";
import assert from "node:assert/strict";
import test from "node:test";
import golden from "@/lib/ark-world-v2-fingerprint.json";
import {v2Fingerprint} from "@/lib/ark-world-v2-fingerprint";
import {setArkWorld} from "@/ark-scene/world";

/**
 * WORLD-LAYOUT (docs/ark/world-layout/PLAN.md §3.6, coordinator 2026-12-01: "every stage merges behind the switch OFF,
 * with v2 byte-identical"): the v2 wild island, every source the scene, the engine's atlas and the control bake read,
 * hashed against the fingerprint recorded at 7bd25138 before the v3 work began; then once more after a trip to v3 and
 * back (the layout's live bindings and caches return exactly).
 */

test("v2 is byte for byte what it was at 7bd25138", () => {
    assert.deepEqual(v2Fingerprint(), golden);
});

test("v2 → v3 → v2: every source returns byte for byte", () => {
    setArkWorld("v3");
    setArkWorld("v2");
    assert.deepEqual(v2Fingerprint(), golden);
});

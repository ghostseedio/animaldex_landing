/**
 * Scent marks are engine cues (app DECISIONS 617, supabase/functions/_shared/ark-ecology/scent-marks.ts): the engine reads
 * the marks this scene draws, on the same schedule, ported exactly. These pins are asserted in both repos (the app's
 * scent-marks.test.ts): change `bodyMoments`' mark slots, rates or hash and the engine's must change with it.
 */
import assert from "node:assert/strict";
import test from "node:test";
import {bodyMoments, markerOf} from "@/ark-scene/dung";
import {ARK_DAY_MS} from "@/lib/ark-clock";

const E = 1_796_000_000;
const DAY = ARK_DAY_MS / 1000;
const newest = (id: string, slug: string, sex: "m" | "f" | null) => {
    const marks = bodyMoments(id, slug, "meat", sex, E, DAY, DAY).filter((m) => m.kind === "mark");
    return marks.sort((a, b) => b.at - a.at)[0];
};

test("the marks the engine reads: a wolf's, a tigress's and a rhino's newest, pinned", () => {
    assert.deepEqual(newest("0000feed-0000-4000-8000-000000000007", "gray-wolf", "m"), {kind: "mark", key: "mark:0000feed-0000-4000-8000-000000000007:5419476", at: 1795999727.1299772});
    assert.deepEqual(newest("0000feed-0000-4000-8000-000000000008", "indochinese-tiger", "f"), {kind: "mark", key: "mark:0000feed-0000-4000-8000-000000000008:2167790", at: 1795999916.0396712});
    assert.deepEqual(newest("0000feed-0000-4000-8000-000000000009", "black-rhinoceros", null), {kind: "mark", key: "mark:0000feed-0000-4000-8000-000000000009:2167790", at: 1795999567.1322083});
    assert.equal(DAY, 3313.972602739726);
    assert.deepEqual(["gray-wolf", "indochinese-tiger", "common-hippopotamus", "black-rhinoceros", "red-deer"].map(markerOf), ["canid", "felid", "hippo", "rhino", null]);
});

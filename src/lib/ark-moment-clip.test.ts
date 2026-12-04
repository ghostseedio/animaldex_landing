import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {MOMENT_CLIP_SECONDS, MOMENT_CLIP_URL, momentClipMime, verticalCrop} from "@/ark-scene/moment-clip";
import {arkTrimCuts, cutsFilter, marksAfterCuts} from "@/lib/ark-clips/trim";

/** GROWTH item 3 (Share this moment, on the device) and item 1's cut to a short's length. */

test("the 9:16 frame: a wide view's middle, a tall one's middle, all of a phone's", () => {
    assert.deepEqual(verticalCrop(1920, 1080), {sx: 656, sy: 0, sw: 608, sh: 1080});
    assert.deepEqual(verticalCrop(1080, 1920), {sx: 0, sy: 0, sw: 1080, sh: 1920});
    assert.deepEqual(verticalCrop(1000, 2400), {sx: 0, sy: 311, sw: 1000, sh: 1778});
    assert.deepEqual(verticalCrop(0, 100), {sx: 0, sy: 0, sw: 0, sh: 0});
});

test("MP4 where the browser makes it, else WebM, else none", () => {
    assert.equal(momentClipMime((type) => type.startsWith("video/mp4"))?.ext, "mp4");
    assert.deepEqual(momentClipMime((type) => type === "video/webm;codecs=vp8,opus"), {mime: "video/webm;codecs=vp8,opus", ext: "webm"});
    assert.equal(momentClipMime(() => false), null);
    assert.equal(momentClipMime(null), null);
    assert.equal(momentClipMime(() => {
        throw new Error("unknown");
    }), null);
});

test("15 s, the end card's address, free: no Pro gate on the button", () => {
    assert.equal(MOMENT_CLIP_SECONDS, 15);
    assert.equal(MOMENT_CLIP_URL, "animaldex.app/ark");
    const button = readFileSync("src/app/[locale]/(composited)/ark/ark-moment-clip-button.tsx", "utf8");
    assert.ok(!/pro-gate|isArkPro|openArkProOffer/.test(button), "Share this moment is free for everyone");
    assert.match(button, /trackArk\("ark_clip_saved", \{detail: how\}\)/);
});

test("a long replay cut to 25 s: the wait first, then the chase's middle; the hook and the act's end kept", () => {
    const marks = {start: 0, act: 9, actEnd: 31, end: 33.4, total: 36};
    const cuts = arkTrimCuts(marks, 25);
    assert.deepEqual(cuts, [{from: 3.6, to: 7.6}, {from: 10.6, to: 17.6}]);
    const after = marksAfterCuts(marks, cuts);
    assert.equal(after.total, 25);
    assert.equal(after.act, 5);
    assert.equal(after.actEnd - after.act, 15, "the act's last 4.6 s and first 1.6 s are kept");
    assert.deepEqual(arkTrimCuts({start: 0, act: 6, actEnd: 18, end: 20.4, total: 23}, 25), []);
    assert.match(cutsFilter(cuts), /^select='not\(between\(t,3\.600,7\.599\)\+between\(t,10\.600,17\.599\)\)',setpts=N\/FRAME_RATE\/TB$/);
});

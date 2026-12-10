import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {MOMENT_CLIP_SECONDS, MOMENT_CLIP_URL, momentClipMime, verticalCrop} from "@/ark-scene/moment-clip";
import {ARK_COLD_OPEN, ARK_PAYOFF_OPEN, arkStillAndOpen, arkTrimCuts, cutsFilter, marksAfterColdOpen, marksAfterCuts, type ArkLook} from "@/lib/ark-clips/trim";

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
    assert.match(button, /track\("ark_clip_saved", \{detail: how\}\)/);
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

test("the still and the opening show the star (12-05): a hidden telling moment moves to where it is seen; a leafy first second gets a cold open of it", () => {
    // (The tiger: hidden in the leaves for its first seconds and at the catch, seen from 5.5 s on, as filmed after a 7.2 s cut.)
    const cuts = [{from: 0, to: 7.2}];
    const marks = {start: 0, act: 0.8, actEnd: 12.2, end: 14.6, total: 17.2};
    const looks: ArkLook[] = [];
    for (let t = 7.2; t < 24.4; t += 0.2) {
        const at = Math.round(t * 10) / 10;
        const after = at - 7.2;
        looks.push([at, after < 5.5 ? 0.12 : 0.3, after < 5.5 ? 0.8 : 0]);
    }
    const {stillAt, coldFrom} = arkStillAndOpen(looks, cuts, marks, 4.4);
    assert.ok(stillAt! >= 5.5 && stillAt! <= 14.3, `still at ${stillAt}`);
    assert.ok(Math.abs(stillAt! - 5.5) < 0.3, "the nearest seen moment to the catch");
    assert.ok(coldFrom !== null && Math.abs(coldFrom - (stillAt! - 0.3)) < 0.01, `cold open from ${coldFrom}`);
    const opened = marksAfterColdOpen(marks, ARK_COLD_OPEN);
    assert.deepEqual(opened, {start: 0, act: 2, actEnd: 13.4, end: 15.8, total: 18.4});

    // (Seen at the telling moment and from the first frame: the still there, no cold open.)
    const clear: ArkLook[] = looks.map(([at, fill]) => [at, fill, 0]);
    assert.deepEqual(arkStillAndOpen(clear, cuts, marks, 4.4), {stillAt: 4.4, coldFrom: null});
    // (No looks, an older page: the telling moment as before.)
    assert.deepEqual(arkStillAndOpen(undefined, cuts, marks, 4.4), {stillAt: 4.4, coldFrom: null});
    // (Never seen at all: no cold open; the still where it is least hidden.)
    const hidden: ArkLook[] = looks.map(([at]) => [at, 0.2, 1]);
    assert.equal(arkStillAndOpen(hidden, cuts, marks, 4.4).coldFrom, null);
    // (The recorder takes them: the still in the poster, the cold open before the clip, and the shot samples its looks.)
    const recorder = readFileSync(new URL("./ark-clips/recorder.ts", import.meta.url), "utf8");
    assert.match(recorder, /arkStillAndOpen\(replayReport\.looks/);
    // (Only for an act the scene played: a bout it never acted got a cold open of a walk.)
    assert.match(recorder, /options\.moment && replayReport\?\.acted \? arkStillAndOpen\(/);
    assert.match(recorder, /const openSeconds = options\.momentFacts\?\.payoff \? ARK_PAYOFF_OPEN : ARK_COLD_OPEN;/);
    assert.match(recorder, /marksAfterColdOpen\(marks, openSeconds\)/);
    // (Filmed with the published models, never a dev server's stale store: the scan and the recording alike.)
    assert.equal(recorder.match(/searchParams\.set\("models", ARK_RECORD_MODELS\)/g)?.length, 2);
    assert.match(recorder, /ARK_RECORD_MODELS = "live"/);
    assert.match(readFileSync(new URL("../ark-scene/replay/shot.ts", import.meta.url), "utf8"), /looks\.push\(\[/);
    // (Seen as drawn: the photo pass's kept depth, read after the director's frame, never the lines of sight, which leave a jungle's plants out.)
    assert.match(readFileSync(new URL("../ark-scene/director.ts", import.meta.url), "utf8"), /shot\?\.drawn\?\.\(\)/);
    assert.match(readFileSync(new URL("../ark-scene/photo-post.ts", import.meta.url), "utf8"), /depthsAt\(renderer: WebGLRenderer/);
});

test("batch 2's payoff open (12-06): the payoff's 2 s first, always, from half a second before it; never when it is in the first 3 s", () => {
    const cuts = [{from: 0, to: 7.2}];
    const marks = {start: 0, act: 0.8, actEnd: 12.2, end: 14.6, total: 17.2};
    const clear: ArkLook[] = [];
    for (let t = 7.2; t < 24.4; t += 0.2) clear.push([Math.round(t * 10) / 10, 0.3, 0]);
    // (Seen from the first frame: the plain cold open stays away, the payoff open does not.)
    assert.deepEqual(arkStillAndOpen(clear, cuts, marks, 4.4), {stillAt: 4.4, coldFrom: null});
    assert.deepEqual(arkStillAndOpen(clear, cuts, marks, 4.4, {payoff: true}), {stillAt: 4.4, coldFrom: 3.9});
    assert.equal(ARK_PAYOFF_OPEN, 2);
    // (No looks: the telling moment; a payoff near the end keeps its full 2 s; one already in the first 2 s, none.)
    assert.equal(arkStillAndOpen(undefined, cuts, marks, 4.4, {payoff: true}).coldFrom, 3.9);
    assert.equal(arkStillAndOpen(undefined, cuts, {...marks, end: 17.1}, 17, {payoff: true}).coldFrom, 15.2);
    assert.equal(arkStillAndOpen(undefined, cuts, marks, 2.4, {payoff: true}).coldFrom, null, "the otters' play at 2.4 s: no repeat");
    assert.equal(arkStillAndOpen(undefined, cuts, marks, 3.2, {payoff: true}).coldFrom, 2.7);
    // (Set by the moments script's --payoff, through the facts.)
    assert.match(readFileSync(new URL("../../scripts/ark-moments.mts", import.meta.url), "utf8"), /const factsOf = \(c: ArkMomentCandidate\) => \(values\.payoff \? \{\.\.\.c\.facts, payoff: true\} : c\.facts\);/);
});

test("a courtship is filmed from the female's side (12-05, the peacock's fan): what the male shows her is what is seen", () => {
    const shot = readFileSync(new URL("../ark-scene/replay/shot.ts", import.meta.url), "utf8");
    // (The court's pair is [male, female]: the female is the one shown to.)
    assert.match(shot, /const shownTo = act\?\.kind === "court" && act\.ids\.length > 1 \? act\.ids\[1\] : undefined;/);
    // (Her side whether the pair is seen from a quarter or along the line between them, never flipped back to the island's outside.)
    assert.match(shot, /\.filter\(\(q\) => toWatcher === null \|\| Math\.cos\(q - toWatcher\) > 0\)/);
    assert.match(shot, /upright \? \(toWatcher !== null && Math\.cos\(line - toWatcher\) > 0 \? line : line \+ Math\.PI\)/);
    assert.match(shot, /toWatcher !== null \? \(Math\.cos\(across - toWatcher\) >= 0 \? across : across \+ Math\.PI\)/);
});

test("a raptor's strike, cinematic (12-05): looked for low, and round the pair rather than over a trunk", () => {
    const shot = readFileSync(new URL("../ark-scene/replay/shot.ts", import.meta.url), "utf8");
    assert.match(shot, /const RAPTOR_ACTS = new Set\(\["talon", "drop", "hover", "stoop"\]\)/);
    assert.match(shot, /lowStrike \? CINE_LOW_TILTS :/);
    assert.match(shot, /if \(lowStrike\) \{\n\s+const turned = \{\.\.\.next, azimuth: next\.azimuth \+ strikeTurn\};/);
    // (Never over the top: the low tilts lift the eye at most a little.)
    const tilts = /const CINE_LOW_TILTS = \[([^\]]+)\]/.exec(shot)![1].split(",").map(Number);
    assert.ok(Math.min(...tilts) >= -0.15, String(tilts));
});

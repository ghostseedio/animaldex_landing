/**
 * Order replays, the film's own picture (`src/ark-scene/replay-order/frame.ts`; contract Talk v2.2): `replay.html?frame=1` stands
 * at the film's turning moment, tells the host one `replay:frame`, waits with no controls, and plays from the start when asked.
 * And no 5-second buttons in the player any more.
 */

import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {FRAME_SETTLE, FRAME_WAIT_MS, FRAME_WIDTH, filmFrame, frameSize, isBlank, turningMoment} from "@/ark-scene/replay-order/frame";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

/** A stand-in for the page: what happened, in order, and a scene whose models and frames the test hands out. */
function page(o: {images?: Array<string | null>; moment?: number} = {}) {
    const log: string[] = [];
    const scene = {animal: true, others: true, drawn: 100, ms: 0, controls: false, paused: true};
    const images = o.images ?? ["data:image/jpeg;base64,AA=="];
    const film = filmFrame({
        moment: () => o.moment ?? 3200,
        go: (play) => log.push(`go ${play}`),
        animal: () => scene.animal,
        others: () => scene.others,
        drawn: () => scene.drawn,
        take: () => {
            log.push("take");
            return images.length > 1 ? images.shift()! : images[0];
        },
        tell: (m) => log.push(`${m.type} ${m.ms} ${m.image}`),
        fail: () => log.push("fail"),
        rest: (resting) => log.push(resting ? "rest" : "wake"),
        play: () => {
            scene.controls = true;
            scene.paused = false;
            log.push("play");
        },
        clock: () => scene.ms
    });
    const run = (frames: number) => {
        for (let i = 0; i < frames; i++) {
            scene.drawn++;
            scene.ms += 16;
            film.step();
        }
    };
    return {film, scene, log, run};
}

test("the turning moment: the story's key moment, else the first marker, else 40% in; always inside the film", () => {
    const markers = [{kind: "warning" as const, at: 4000, source: "beat" as const}, {kind: "escape" as const, at: 9000, source: "beat" as const}];
    const story = {lines: [], moment: {at: 6100, text: "Whoa"}};
    assert.equal(turningMoment({duration: 14_000, markers}, story), 6100);
    assert.equal(turningMoment({duration: 14_000, markers}, null), 4000);
    assert.equal(turningMoment({duration: 14_000, markers: []}, {lines: [{at: 0, text: "a"}], moment: null}), 5600);
    assert.equal(turningMoment({duration: 14_000, markers: []}, null), 5600);
    assert.equal(turningMoment({duration: 5000, markers}, {lines: [], moment: {at: 9000, text: "x"}}), 5000);
});

test("the picture is at most 720 px wide, in the drawn shape, never enlarged", () => {
    assert.deepEqual(frameSize(1080, 1350), {width: FRAME_WIDTH, height: 900});
    assert.deepEqual(frameSize(360, 450), {width: 360, height: 450});
    assert.deepEqual(frameSize(720, 900), {width: 720, height: 900});
});

test("a picture of one colour is no picture", () => {
    assert.equal(isBlank([0, 0, 0, 0, 0, 0, 0, 0]), true);
    assert.equal(isBlank([14, 31, 19, 255, 15, 30, 19, 255]), true);
    assert.equal(isBlank([14, 31, 19, 255, 60, 31, 19, 255]), false);
});

test("frame: goes to the moment, one picture, then stands paused with no controls until it is asked to play from the start", () => {
    const {film, scene, log, run} = page();
    run(50);
    assert.deepEqual(log, [], "nothing before the scene's first frame");
    film.begin();
    run(FRAME_SETTLE - 1);
    assert.deepEqual(log, ["go 3200"]);
    run(1);
    assert.deepEqual(log, ["go 3200", "take", "replay:frame 3200 data:image/jpeg;base64,AA==", "rest"]);
    run(500);
    assert.equal(log.length, 4, "one picture, and it stands");
    assert.ok(film.rests() && film.holds() && scene.paused && !scene.controls);
    assert.equal(film.play(), true);
    assert.deepEqual(log.slice(4), ["wake", "go 0", "play"]);
    assert.ok(!film.holds() && !scene.paused && scene.controls);
    // (From here the player's own play and seek.)
    assert.equal(film.play(), false);
    assert.equal(film.seek(4000), false);
    run(500);
    assert.equal(log.length, 7);
});

test("frame: play or a key moment asked before the picture is made waits for it; the film starts where it was asked to", () => {
    const {film, log, run} = page();
    assert.equal(film.seek(1500), true);
    assert.equal(film.play(), true);
    film.begin();
    run(FRAME_SETTLE);
    assert.deepEqual(log, ["go 3200", "take", "replay:frame 3200 data:image/jpeg;base64,AA==", "go 1500", "play"]);
});

test("frame: the animal is waited for, the others only a moment; without it there is no picture but a failure", () => {
    const one = page();
    one.scene.animal = false;
    one.film.begin();
    one.run(200);
    assert.deepEqual(one.log, ["go 3200"]);
    one.scene.animal = true;
    one.run(FRAME_SETTLE);
    assert.equal(one.log[2].slice(0, 12), "replay:frame");
    const others = page();
    others.scene.others = false;
    others.film.begin();
    others.run(Math.ceil(FRAME_WAIT_MS.others / 16) - 1);
    assert.equal(others.log.length, 1);
    others.run(FRAME_SETTLE + 1);
    assert.equal(others.log[2].slice(0, 12), "replay:frame");
    const never = page();
    never.scene.animal = false;
    never.film.begin();
    never.run(Math.ceil(FRAME_WAIT_MS.animal / 16) + 5);
    assert.deepEqual(never.log, ["go 3200", "fail", "rest"]);
});

test("frame: an empty drawing is tried again, and in the end it is a failure, never a blank picture", () => {
    const again = page({images: [null, "data:image/jpeg;base64,BB=="]});
    again.film.begin();
    again.run(FRAME_SETTLE * 2 + 2);
    assert.deepEqual(again.log, ["go 3200", "take", "take", "replay:frame 3200 data:image/jpeg;base64,BB==", "rest"]);
    const never = page({images: [null]});
    never.film.begin();
    never.run(Math.ceil(FRAME_WAIT_MS.animal / 16) + 5);
    assert.deepEqual(never.log.slice(-2), ["fail", "rest"]);
    assert.ok(!never.log.some((line) => line.startsWith("replay:frame")));
});

test("the page: ready, then the frame; nothing plays by itself and nothing is drawn over the scene; words are a failure", () => {
    const entry = read("../ark-scene/replay-order/entry.ts");
    assert.match(entry, /const autoplay = !\(reduced \|\| framing \|\| /);
    assert.match(entry, /tell\(\{type: "replay:ready", mode: "3d"[^\n]+\n\s+frame\?\.begin\(\);/);
    assert.match(entry, /if \(framing\) return fail\("no_picture"\);/);
    assert.match(entry, /if \(framing\) return \{instead: \(\) => fail\("no_picture"\)/);
    const html = read("../../public/ark/replay.html");
    for (const part of ["#rp", "#rp-labels", "#rp-caption", "#rp-loading"]) assert.ok(html.includes(`:root[data-frame] ${part}`), part);
});

test("the player: play or pause, the line, the speed and the captions; no 5-second buttons, the arrow keys still go 5 s", () => {
    const entry = read("../ark-scene/replay-order/entry.ts");
    assert.match(entry, /row\.append\(toggle, time, speed, cc\);/);
    assert.ok(!/words\.(back5|forward5)|b back|b fwd/.test(entry));
    assert.match(entry, /on\.skip\(\(event\.key === "ArrowRight"\)[^\n]+5000 : -5000\);/);
});

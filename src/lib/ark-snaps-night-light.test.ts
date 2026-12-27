import assert from "node:assert/strict";
import {test} from "node:test";
import {HIGH_MOST, METER, meterGain, nightShare, STILL_NIGHT, stillLook, SUBJECT} from "./ark-snaps/night-light";

test("by day a still's light is the Ark's own, whatever the picture shows", () => {
    assert.deepEqual(stillLook(0), {exposure: 1, fill: 1});
    for (const reading of [{subject: 5, whole: 80, high: 20}, {subject: 240, whole: 80, high: 255}]) assert.equal(meterGain(reading, 1, 0), 1);
});

test("the night's look is a small lift of the sky, never the clips' burn", () => {
    assert.deepEqual(stillLook(1), STILL_NIGHT);
    assert.ok(STILL_NIGHT.exposure * STILL_NIGHT.fill < 2);
});

test("dusk keeps its gentle lift and is not metered; night takes over from there without a jump", () => {
    const dusk = stillLook(0.27);
    assert.ok(dusk.exposure > 1.4 && dusk.exposure < 1.9);
    assert.equal(nightShare(0.27), 0);
    assert.equal(meterGain({subject: 200, whole: 160, high: 250}, 1, 0.27), 1);
    assert.equal(nightShare(0.88), 1);
    for (let d = 0; d < 1; d += 0.01) assert.ok(Math.abs(stillLook(d + 0.01).exposure - stillLook(d).exposure) < 0.1);
});

test("a dim subject is brought up, a burned one down, one in range is left alone", () => {
    assert.ok(meterGain({subject: 20, whole: 80, high: 90}, 1, 1) > 1.5);
    assert.ok(meterGain({subject: 200, whole: 80, high: 250}, 1, 1) < 0.8);
    const mid = (SUBJECT.least + SUBJECT.most) / 2;
    assert.equal(meterGain({subject: mid, whole: 80, high: HIGH_MOST - 20}, 1.3, 1), 1.3);
});

test("bright walls hold the exposure down, but never until the subject is lost", () => {
    const free = meterGain({subject: 30, whole: 30, high: 100}, 1, 1);
    const walled = meterGain({subject: 30, whole: 80, high: 230}, 1, 1);
    assert.ok(walled < free);
    assert.ok(walled > 1, "a dark one before a bright wall is still brought up to be seen");
});

test("a pale one in a dark place is lifted with the place, inside its own range", () => {
    const alone = meterGain({subject: 100, whole: 80, high: 120}, 1, 1);
    const inTheDark = meterGain({subject: 100, whole: 25, high: 120}, 1, 1);
    assert.equal(alone, 1);
    assert.ok(inTheDark > 1.3 && inTheDark < 2);
});

test("a lit street is held to a night's brightness", () => {
    assert.ok(meterGain({subject: 90, whole: 140, high: 190}, 2, 1) < 1.2);
});

test("the meter never runs away", () => {
    assert.equal(meterGain({subject: 0, whole: 0, high: 0}, 4, 1), METER.most);
    assert.ok(meterGain({subject: 255, whole: 80, high: 255}, 0.5, 1) >= METER.least);
});

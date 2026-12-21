import assert from "node:assert/strict";
import test from "node:test";
import {
    ARK_BAR_MARGIN,
    ARK_BAR_SNAP,
    arkBarClamp,
    arkBarFits,
    arkBarFootHeight,
    arkBarIsDefault,
    arkBarLimits,
    arkBarRead,
    arkBarSnap,
    arkBarWrite
} from "@/lib/ark-talk-bar-pos";

// WEB-ARK-VOICE: the hidden chat's bar is moveable (owner 2026-12-21): kept on screen, snapped to the edges, remembered per device,
// and put back where the window no longer fits it.

const BOX = {width: 576, height: 56};
const DESKTOP = {width: 1280, height: 800};
const PHONE = {width: 390, height: 780};

test("the bar never leaves the window: dragged past an edge it stops at the margin, under the page's top controls", () => {
    const limits = arkBarLimits(BOX, DESKTOP);
    assert.equal(limits.maxDx, (1280 - 576) / 2 - ARK_BAR_MARGIN);
    assert.equal(limits.minDx, -limits.maxDx);
    assert.deepEqual(arkBarClamp({dx: 9999, dy: 9999}, BOX, DESKTOP), {dx: limits.maxDx, dy: limits.maxDy});
    assert.deepEqual(arkBarClamp({dx: -9999, dy: -9999}, BOX, DESKTOP), {dx: limits.minDx, dy: limits.minDy});
    // (Up, it stops under the top controls: never over the sound and view buttons.)
    assert.ok(DESKTOP.height + limits.minDy - BOX.height >= 60 + 0);
});

test("a bar as wide as a phone has no room to go sideways, only up and down", () => {
    const phone = {width: 390 - 20, height: 56};
    const limits = arkBarLimits(phone, PHONE);
    assert.ok(limits.maxDx <= 2, `${limits.maxDx}`);
    assert.ok(limits.minDy < -200);
});

test("letting go near the sides, the centre or the resting foot snaps there; elsewhere it stays", () => {
    const limits = arkBarLimits(BOX, DESKTOP);
    assert.deepEqual(arkBarSnap({dx: 10, dy: 5}, BOX, DESKTOP), {dx: 0, dy: 0});
    assert.equal(arkBarSnap({dx: limits.maxDx - ARK_BAR_SNAP + 2, dy: 0}, BOX, DESKTOP).dx, limits.maxDx);
    assert.equal(arkBarSnap({dx: limits.minDx + 5, dy: 0}, BOX, DESKTOP).dx, limits.minDx);
    assert.equal(arkBarSnap({dx: 0, dy: limits.minDy + 6}, BOX, DESKTOP).dy, limits.minDy);
    assert.deepEqual(arkBarSnap({dx: 200, dy: -300}, BOX, DESKTOP), {dx: 200, dy: -300});
});

test("a saved place that no longer fits the window is not used", () => {
    const saved = {dx: 300, dy: -400};
    assert.equal(arkBarFits(saved, BOX, DESKTOP), true);
    // The window shrank (a phone, a split screen): it would be off screen.
    assert.equal(arkBarFits(saved, {width: 360, height: 56}, {width: 400, height: 500}), false);
    assert.equal(arkBarFits({dx: 0, dy: 0}, BOX, DESKTOP), true);
    assert.equal(arkBarFits({dx: 0, dy: 0}, {width: 360, height: 56}, {width: 400, height: 500}), true);
});

test("what is kept on the device reads back, and anything else is the default place", () => {
    assert.deepEqual(arkBarRead(arkBarWrite({dx: -120.4, dy: -80.6})), {dx: -120, dy: -81});
    for (const bad of [null, undefined, "", "{", "[]", "null", '{"dx":"a","dy":2}', '{"dx":1}', '{"dx":null,"dy":null}']) {
        assert.deepEqual(arkBarRead(bad as string | null | undefined), {dx: 0, dy: 0}, String(bad));
    }
    assert.equal(arkBarIsDefault({dx: 0, dy: 0}), true);
    assert.equal(arkBarIsDefault({dx: 0, dy: -1}), false);
});

test("the foot the live log and the guide bar stand on: the bar's height from the window's foot, only while it is in the lower half", () => {
    assert.equal(arkBarFootHeight({top: 730, height: 56}, 800), 70);
    assert.equal(arkBarFootHeight({top: 380, height: 56}, 800), 0, "moved up the screen it leaves them be");
    assert.equal(arkBarFootHeight({top: 730, height: 0}, 800), 0);
});

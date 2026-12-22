import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import {
    ARK_GUIDE_BAR_BOTTOM,
    ARK_GUIDE_BAR_EVENT,
    ARK_GUIDE_HEIGHT_VAR,
    ARK_GUIDE_SIDE_VAR,
    arkGuideHeightOf,
    arkLogBottom
} from "@/lib/ark-guide-bar-layout";

// WEB-ARK-BAR (owner 2026-12-21: "this is blocking the logs in web ark"): the guide bar and the live log share the world's bottom
// start corner, so the log stands ON the bar. The bar publishes its height; the log's foot adds it.

const bar = readFileSync("src/components/ark/ark-guide-bar.tsx", "utf8");
const log = readFileSync("src/ark-scene/live/log-view.ts", "utf8");

test("the log's foot is the screen's clear plus the bar's published height, and above an open card too", () => {
    assert.match(arkLogBottom(false), /var\(--ark-guide-h, 0px\)/);
    assert.match(arkLogBottom(true), /var\(--ark-card-h, 0px\) \+ var\(--ark-talk-bar-h, 0px\) \+ var\(--ark-guide-h, 0px\)/);
    // Unset (no bar: the apps' embed has none), the variable adds nothing.
    assert.match(arkLogBottom(false), /^calc\(calc\(12px \+ env\(safe-area-inset-bottom, 0px\) \+ var\(--ark-inset-bottom, 0px\)\) \+ var\(--ark-talk-bar-h, 0px\) \+ var\(--ark-guide-h, 0px\)\)$/);
});

test("the bar stands on the same clear (safe area, the embed's inset, an open card) as the log, so the two meet only through the height", () => {
    assert.equal(ARK_GUIDE_BAR_BOTTOM, "calc(12px + env(safe-area-inset-bottom, 0px) + var(--ark-inset-bottom, 0px) + var(--ark-card-h, 0px) + var(--ark-talk-bar-h, 0px))");
    assert.match(bar, /style=\{\{bottom: ARK_GUIDE_BAR_BOTTOM\}\}/);
    assert.doesNotMatch(bar, /absolute bottom-3 /, "no fixed bottom-3 over the log's corner");
});

test("the bar measures itself, tells the world and the log, and takes it back when it goes", () => {
    assert.match(bar, /new ResizeObserver\(publish\)/);
    assert.match(bar, /world\.style\.setProperty\(ARK_GUIDE_HEIGHT_VAR/);
    assert.match(bar, /world\.style\.removeProperty\(ARK_GUIDE_HEIGHT_VAR\)/);
    assert.match(bar, /world\.style\.setProperty\(ARK_GUIDE_SIDE_VAR/);
    assert.match(bar, /dispatchEvent\(new Event\(ARK_GUIDE_BAR_EVENT\)\)/);
    assert.equal(ARK_GUIDE_HEIGHT_VAR, "--ark-guide-h");
    assert.equal(ARK_GUIDE_SIDE_VAR, "--ark-guide-side");
    assert.equal(ARK_GUIDE_BAR_EVENT, "ark-guide-bar-size");
});

test("the log uses it everywhere it sets its foot, keeps clear of the bar's far side, and folds into its chip when nothing fits", () => {
    assert.match(log, /bottom: arkLogBottom\(false\)/);
    assert.match(log, /this\.root\.style\.bottom = arkLogBottom\(covered\)/);
    assert.match(log, /calc\(100% - var\(\$\{ARK_GUIDE_SIDE_VAR\}, 80px\)\)/);
    assert.match(log, /addEventListener\(ARK_GUIDE_BAR_EVENT/);
    assert.match(log, /removeEventListener\(ARK_GUIDE_BAR_EVENT/);
    assert.match(log, /guided && room < ARK_GUIDE_MIN_STACK_ROOM/);
    // The foot is never set to the bare clear again (it would sit under the bar).
    assert.doesNotMatch(log, /bottom: ARK_BOTTOM_CLEAR,/);
    assert.doesNotMatch(log, /style\.bottom = covered \?/);
});

test("the bar's height as the log reads it", () => {
    assert.equal(arkGuideHeightOf("96px"), 96);
    assert.equal(arkGuideHeightOf(" 96px"), 96);
    assert.equal(arkGuideHeightOf(""), 0);
    assert.equal(arkGuideHeightOf(null), 0);
    assert.equal(arkGuideHeightOf("0px"), 0);
    assert.equal(arkGuideHeightOf("auto"), 0);
});

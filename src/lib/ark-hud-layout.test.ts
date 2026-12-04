/**
 * PC-FEEL, the owner (coordinator 70, 2026-12-04): "the Clip button is half hidden behind the steering card panel at the
 * top left, and another label is covered by it. Fix the layout so nothing overlaps." The card sits under the page's
 * left stack wherever that ends (`hud.ts` panelTop).
 */

import assert from "node:assert/strict";
import test from "node:test";
import {PANEL_GAP_PX, PANEL_TOP_PX, panelTop} from "@/ark-scene/control/hud";

test("the steering card sits under the left stack's lowest shown item, never over it", () => {
    const root = {top: 156};
    // (The owner's view: Watch at 214-250, Clip at 254-288 on the page, the HUD from 156: the card was at 112 in it, 268 on
    // the page, over the Clip button.)
    const watch = {bottom: 250, width: 88, height: 36};
    const clip = {bottom: 288, width: 74, height: 36};
    const top = panelTop(root, [watch, clip]);
    assert.equal(top, 288 - 156 + PANEL_GAP_PX);
    assert.ok(root.top + top > clip.bottom, "clear of the Clip button");
    // (A hunt's line under them: under it too.)
    assert.equal(panelTop(root, [watch, clip, {bottom: 330, width: 240, height: 36}]), 330 - 156 + PANEL_GAP_PX);
    // (Hidden items do not count; nothing shown: where it always was.)
    assert.equal(panelTop(root, [watch, {bottom: 900, width: 0, height: 0}]), Math.max(PANEL_TOP_PX, 250 - 156 + PANEL_GAP_PX));
    assert.equal(panelTop(root, []), PANEL_TOP_PX);
});

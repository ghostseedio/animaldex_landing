import test from "node:test";
import assert from "node:assert/strict";
import {closeUpFolds} from "@/ark-scene/close-scenery";
import {underStreetDeck} from "@/ark-scene/islands/town/canal-bridges";
import {canalCulverts} from "@/ark-scene/islands/town/canal-bridges";
import {TOWN_LEVEL} from "@/ark-scene/islands/town/plan";

test("a close-up folds the soft plants, never what the animal may be on", () => {
    for (const kind of ["reed", "asset-floor", "shrub", "shrub-far", "grass", "flower", "broadleaf", "leaf"]) assert.equal(closeUpFolds(kind), true, kind);
    for (const kind of ["rock", "asset-tree", "wild-rock", "lily", "log", "fish-shoal-near", "human", "canopy", ""]) assert.equal(closeUpFolds(kind), false, kind);
});

/** A Mallard asleep on the canal under a culvert street (the apps' Ark, 12-24: paving with a label on it). */
test("an animal on the water under a street's deck is under it; one on the street is not", () => {
    const c = canalCulverts()[0];
    assert.equal(underStreetDeck(c.x, c.z, 1.15), true);
    assert.equal(underStreetDeck(c.x, c.z, TOWN_LEVEL), false);
    assert.equal(underStreetDeck(c.x + 80, c.z + 80, 1.15), false);
});

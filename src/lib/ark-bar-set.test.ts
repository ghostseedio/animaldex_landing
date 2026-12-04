import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {ARK_BAR_COLOUR, ARK_BAR_MISSING, ARK_BAR_ORDER, ARK_BAR_WORDS, arkBarRows} from "@/ark-scene/bar-set";
import {arkStatusBars, ARK_CARD_ENGLISH} from "@/lib/ark-animal-status";

/**
 * PC-FEEL (owner, 2026-12-04: "an animal has 4 progress bars but when you control it, it shows 2; it's confusing, we need
 * to merge them"): ONE bar set. The animal's four (the card's names) first, then while steered its stamina and habitat;
 * the selection box, the live HUD and practice's panel all draw `arkBarRows`.
 */
const bars = arkStatusBars({condition: "well-fed", arkDay: 10, fed: null, energy: null, bornDay: 2, lifespanDays: 40, lifespanEstimate: false});

test("one bar set: the card's names, the animal's bars first, steering's two after them only while steered", () => {
    assert.deepEqual(ARK_BAR_ORDER, ["fed", "health", "energy", "age", "stamina", "habitat"]);
    assert.equal(ARK_BAR_WORDS.fed, ARK_CARD_ENGLISH.fed);
    assert.equal(ARK_BAR_WORDS.age, ARK_CARD_ENGLISH.age);
    const watched = arkBarRows(bars);
    // The card's four always, in its order: one with no data (fed and energy here: no schedule) says why, no made-up value.
    assert.deepEqual(watched.map((r) => r.key), ["fed", "health", "energy", "age"]);
    assert.deepEqual(watched.map((r) => r.value === null), [true, false, true, false]);
    assert.equal(watched[0].hint, ARK_BAR_MISSING.fed);
    const steered = arkBarRows(bars, {stamina: 0.2, habitat: 0.9});
    assert.deepEqual(steered.map((r) => r.key), ["fed", "health", "energy", "age", "stamina", "habitat"]);
    // The same rows the selection box shows, in the same order, then steering's: never a different set.
    assert.deepEqual(steered.slice(0, watched.length), watched);
    // Its colour by how full, as the animal's own bars: a spent stamina is red, a fitting place green.
    assert.equal(steered[4].tone, "bad");
    assert.equal(steered[5].tone, "good");
    assert.ok(ARK_BAR_COLOUR[steered[4].tone].startsWith("#"));
    // No status for the animal at all (a light status): its four still listed, each "not known", then steering's two.
    const none = arkBarRows(null, {stamina: 1, habitat: 1});
    assert.deepEqual(none.map((r) => r.key), ["fed", "health", "energy", "age", "stamina", "habitat"]);
    assert.ok(none.slice(0, 4).every((r) => r.value === null && r.hint.startsWith("Not known")));
});

test("one bar set: the selection box, the live HUD and practice's panel all draw it (no second set of meters)", () => {
    const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
    assert.match(read("ark-scene/selection-bars.ts"), /from "@\/ark-scene\/bar-set"/);
    const hud = read("ark-scene/control/hud.ts");
    assert.match(hud, /arkBarRows\(/);
    assert.doesNotMatch(hud, /meter\(HUD_WORDS\.stamina\)/);
    const practice = read("ark-practice/practice-panel.tsx");
    assert.match(practice, /arkBarRows\(/);
    assert.doesNotMatch(practice, /<Meter label="Stamina"/);
});

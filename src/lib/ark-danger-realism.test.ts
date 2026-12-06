import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import {abilitiesOf} from "@/ark-control/species";
import {preyReach} from "@/ark-control/hunt-reach";
import {BACKGROUND_MASS_RATIO, kindMassKg, PACK_MAX_PREY_RATIO, preyByMass} from "@/ark-scene/meals";

/**
 * Danger realism (PC-FEEL, coordinator 70 queue item 4): the danger line (`liveThreat`) names only a predator that would
 * take this animal by the engine's own predation check (ark-ecology rules.ts linkUsable: sizeOk A8 with prod's
 * launch_ecology packHuntersMammalsOnly / packHuntMaxPreyRatio 10, isBackgroundPrey with backgroundMassRatio 1000), and
 * that can reach where it is (`preyReach`, its own Hunt's rule).
 */

const kg = (slug: string) => {
    const k = kindMassKg(slug);
    assert.ok(k, `${slug} has a real mass`);
    return k.kg;
};

test("the engine's launch_ecology figures", () => {
    assert.equal(PACK_MAX_PREY_RATIO, 10);
    assert.equal(BACKGROUND_MASS_RATIO, 1000);
});

test("a 2 m caiman is no danger to a grown tiger; a saltwater crocodile is", () => {
    assert.equal(preyByMass(kg("spectacled-caiman"), kg("bengal-tiger"), false), "too big");
    assert.equal(preyByMass(kg("black-caiman"), kg("bengal-tiger"), false), "too big");
    assert.equal(preyByMass(kg("saltwater-crocodile"), kg("bengal-tiger"), false), null);
    // A newborn cub (the engine's newborn share, 0.07 of 162.6 kg = 11.4 kg, growing) at 10 kg is the caiman's prey.
    assert.equal(preyByMass(kg("spectacled-caiman"), 10, false), null);
});

test("pack-hunting mammals take prey up to ten times their weight, and no more", () => {
    assert.equal(preyByMass(kg("gray-wolf"), 300, true), null, "a wolf pack on a 300 kg elk (9.3x)");
    assert.equal(preyByMass(kg("gray-wolf"), kg("plains-zebra"), true), "too big", "400 kg is 12.4x a wolf");
    assert.equal(preyByMass(kg("gray-wolf"), 300, false), "too big", "the same elk to a lone non-pack hunter");
    assert.equal(preyByMass(kg("african-wild-dog"), 200, true), null, "wild dogs on a 200 kg kudu bull");
    assert.equal(preyByMass(kg("african-wild-dog"), kg("plains-zebra"), true), "too big", "400 kg is 18x a wild dog");
    assert.equal(preyByMass(kg("red-fox"), 10, false), "too big", "a solitary fox takes nothing heavier than itself");
});

test("background food is never hunted", () => {
    assert.equal(preyByMass(kg("bengal-tiger"), 0.1, false), "too small", "a tiger and a 100 g mouse");
    assert.equal(preyByMass(kg("red-fox"), kg("european-rabbit"), false), null);
});

test("a predator that can't reach it is no danger", () => {
    const tiger = {slug: "bengal-tiger", a: abilitiesOf("bengal-tiger"), flies: false};
    assert.equal(preyReach(tiger, {base: 0, ground: 0, water: null, aloft: true}), "aloft", "a bird in the air");
    assert.equal(preyReach(tiger, {base: 14, ground: 0, water: null, aloft: false}), "up", "a gibbon at the top of the crown");
    assert.equal(preyReach(tiger, {base: 0.5, ground: 0, water: null, aloft: false}), null, "on the ground");
});

test("liveThreat applies the engine's weight check and the reach rule", () => {
    const src = readFileSync("src/ark-scene/index.ts", "utf8");
    const at = src.indexOf("liveThreat: (id: string) =>");
    const body = src.slice(at, src.indexOf("liveCourt: (id: string) =>", at));
    assert.match(body, /preyByMass\(side\.massKg, myKg, packMammal\)/);
    assert.match(body, /preyReach\(\{slug: e\.animal\.model_slug, a: teleportAbilities\(e\.animal\.model_slug\), flies\}, where\)/);
    assert.match(body, /mealKind\(side\) === "mammal"/);
    assert.match(body, /ownMiddle\(me\)/, "the steered animal's own middle, not its stale entry");
    assert.match(body, /e\.act\?\.dead/);
});

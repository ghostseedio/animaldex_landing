import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import test from "node:test";
import {Raycaster, Vector3} from "three";
import {ArkSmallLife, biomeOf, hazeAmount, hazeFit, insectAmount, planktonFit, seasonShare, smallLifeSeason, SMALL_SIZE, speckFit} from "@/ark-scene/small-life";

// Lane LOOK for coordinator 70 (owner-approved 12-05): SMALL LIFE as scenery. Generic specks a few millimetres across,
// tied to the engine's small-life foods (`ark_food_only_rules.smallLife`) by zone and season.

const src = (f: string) => readFileSync(path.join(process.cwd(), f), "utf8");

test("the seasons are the engine's (food.ts SEASONS, by biome): insects peak mid-July in the temperate zone, plankton in the spring bloom, none in the tropics", () => {
    assert.equal(biomeOf("rainforest"), "tropical");
    assert.equal(biomeOf("desert"), "arid");
    assert.equal(biomeOf("woodland"), "temperate");
    assert.ok(Math.abs(smallLifeSeason("insects", "grassland", 196) - 1.6) < 1e-9);
    assert.ok(Math.abs(smallLifeSeason("insects", "grassland", 196 + 182.5) - 0.4) < 1e-9);
    assert.ok(Math.abs(smallLifeSeason("plankton", "river_lake", 120) - 1.5) < 1e-9);
    assert.equal(smallLifeSeason("insects", "rainforest", 17), 1);
    // (Ark days run on: the day of the year is the day modulo 365, as the engine's.)
    assert.equal(smallLifeSeason("insects", "grassland", 196 + 365 * 3), smallLifeSeason("insects", "grassland", 196));
    assert.equal(seasonShare("insects", "grassland", 196), 1);
    assert.ok(seasonShare("insects", "grassland", 15) < 0.3, "few in midwinter");
});

test("the midge haze: the twilights on a warm, still, dry evening or morning; none at noon, in wind, in rain or in the cold", () => {
    const dusk = {elevation: 2, cold: 0.25, wind: 0.08, rain: 0, insects: 1};
    assert.ok(hazeAmount(dusk, 1) > 0.9);
    assert.ok(hazeAmount({...dusk, elevation: -3}, 1) > 0.3, "just after sunset");
    assert.equal(hazeAmount({...dusk, elevation: 40}, 1), 0, "noon");
    assert.equal(hazeAmount({...dusk, wind: 0.4}, 1), 0, "a breeze");
    assert.equal(hazeAmount({...dusk, rain: 0.2}, 1), 0, "rain");
    assert.equal(hazeAmount({...dusk, cold: 0.6}, 1), 0, "cold");
    assert.ok(hazeAmount(dusk, 0.3) < hazeAmount(dusk, 1), "fewer out of season");
    assert.ok(insectAmount({elevation: 30, cold: 0.2, wind: 0.2, rain: 0, insects: 0.9}, 1) > 0.8);
    assert.ok(insectAmount({elevation: -20, cold: 0.2, wind: 0.2, rain: 0, insects: 0.9}, 1) < 0.2, "few at night");
});

test("where: haze over still fresh water, mud and damp grass (never the sea or dry sand); plankton in the shallows; specks in grass", () => {
    assert.equal(hazeFit({lakebed: 1}, 1.2, 0.5), 1);
    assert.equal(hazeFit({seabed: 1}, 1.2, 1), 0);
    assert.equal(hazeFit({sand: 1}, 0, 1), 0);
    assert.equal(hazeFit({grass: 1}, 0, 0), 0, "dry grass");
    assert.ok(hazeFit({grass: 1}, 0, 0.7) > 0.9, "damp grass");
    assert.equal(planktonFit(0), 0);
    assert.ok(planktonFit(0.5) > 0.95);
    assert.equal(planktonFit(3), 0, "not the deep middle");
    assert.ok(speckFit({grass: 1}) > 0.9 && speckFit({rock: 1}) === 0);
});

test("never over ~5 mm, never picked, the same for every viewer, cheap", () => {
    for (const [kind, size] of Object.entries(SMALL_SIZE)) assert.ok(size <= 0.005, kind);
    // (The shader's own sizes, too.)
    const sizes = Array.from(src("src/ark-scene/small-life.ts").matchAll(/size = (?:mix\()?(0\.\d+)(?:, (0\.\d+))?/g)).flatMap((m) => [m[1], m[2]].filter(Boolean).map(Number));
    assert.ok(sizes.length >= 6 && sizes.every((s) => s <= 0.005), sizes.join());
    const layer = new ArkSmallLife("high");
    const hits: unknown[] = [];
    const ray = new Raycaster(new Vector3(0, 1, -5), new Vector3(0, 0, 1));
    layer.root.raycast(ray, hits as never);
    assert.equal(hits.length, 0, "not tappable");
    // Seeded: two layers built alike hold the same specks.
    const other = new ArkSmallLife("high");
    assert.deepEqual(Array.from(layer.root.geometry.getAttribute("kindSeed").array as Float32Array), Array.from(other.root.geometry.getAttribute("kindSeed").array as Float32Array));
    assert.ok((layer.root.geometry.getAttribute("kindSeed").array as Float32Array).length <= 2000, "cheap: under 2,000 points at most");
    layer.dispose();
    other.dispose();
});

test("the scene: anchors from the drawn animals (flies on big grazers and carcasses, specks from walkers in grass, a small-life meal's specks at the mouth, no prey item); not counted as animals", () => {
    const scene = src("src/ark-scene/index.ts");
    assert.match(scene, /smallLifeAnchors\(candidates\)/);
    assert.match(scene, /diet === "grazer" \|\| diet === "browser"\) && e\.length >= 1\.3/);
    assert.match(scene, /e\.length < 0\.05 \|\| \(doing !== "forage" && doing !== "graze"\)/);
    assert.match(scene, /liveliness\.setSmallAnchors\(/);
    const live = src("src/ark-scene/liveliness-scene.ts");
    assert.match(live, /this\.smallLife\.update\(\{/);
    assert.match(live, /arkDay: this\.arkDayNow/);
    // (Nothing of the layer's is ever an animal: it is never in the scene's animals, its tap targets or its counts.)
    assert.doesNotMatch(scene, /smallLife[^\n]*(entries\.push|tapTargets|counts\.near)/);
});

// LOOK (coordinator 70, 12-05: "check and enable midges over the town ponds and canal at twilight"): the town's fresh
// water, mud and damp grass hold the haze; the harbour basin (the sea's) does not; the homes are found again once the town
// is in (it joins after the wild island's first frame).
test("the town's haze: over its fresh water, mud and damp grass, never the harbour basin; found again when the town joins", () => {
    const src = readFileSync(path.join(process.cwd(), "src/ark-scene/index.ts"), "utf8");
    assert.match(src, /const haze = surface === "water" \? \(harbour \? 0 : 1\) : kind === "mud" \? 0\.8 : kind === "grass" \|\| kind === "leaves" \? 0\.6 \* damp : 0;/);
    assert.match(src, /const b = HARBOUR_BASIN;/);
    assert.match(src, /if \(smallIsland !== island\) \{\n\s+smallIsland = island;\n\s+liveliness\.smallLife\.reset\(\);/);
});

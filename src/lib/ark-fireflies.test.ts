import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {fireflyFit, firefliesAt} from "@/ark-scene/fireflies";

const warmDusk = {elevation: -8, hours: 18.6, cold: 0.2, insects: 1, wind: 0.15, rain: 0};

test("fireflies come out at dusk on a warm, calm, dry evening, and stay on (fewer) into the night", () => {
    assert.ok(firefliesAt(warmDusk) > 0.9);
    assert.equal(firefliesAt({...warmDusk, elevation: 5, hours: 17.7}), 0, "none while the sun is up");
    assert.ok(firefliesAt({...warmDusk, elevation: -30, hours: 20}) > 0.3 && firefliesAt({...warmDusk, elevation: -30, hours: 20}) < 0.4, "a third of them into the night");
    assert.equal(firefliesAt({...warmDusk, hours: 5.4}), 0, "none at dawn");
});

test("none in winter's cold, a wind or rain; fewer as the weather's insects are", () => {
    assert.equal(firefliesAt({...warmDusk, cold: 0.6}), 0);
    assert.equal(firefliesAt({...warmDusk, wind: 0.7}), 0);
    assert.equal(firefliesAt({...warmDusk, rain: 0.4}), 0);
    assert.ok(Math.abs(firefliesAt({...warmDusk, insects: 0.5}) - firefliesAt(warmDusk) / 2) < 0.01);
});

test("they live over meadows, the woodland floor, mud and the edges of fresh water; not the sea, sand, rock or snow", () => {
    assert.equal(fireflyFit({grass: 1}, 0), 1);
    assert.ok(fireflyFit({forest_floor: 1}, 0) >= 0.8);
    assert.equal(fireflyFit({lakebed: 1}, 0.6), 1, "over a pond's shallows");
    assert.equal(fireflyFit({lakebed: 1}, 3), 0, "not over its deep middle");
    assert.equal(fireflyFit({seabed: 1}, 0.5), 0);
    assert.equal(fireflyFit({sand: 0.6, rock: 0.4}, 0), 0);
    assert.equal(fireflyFit({snow: 1}, 0), 0);
});

test("drawn on every tier, blinking yellow-green, and wired into the scene's evening", () => {
    const source = readFileSync("src/ark-scene/fireflies.ts", "utf8");
    assert.match(source, /const TIER_COUNT: Record<QualityTier, number> = \{low: 200, medium: 400, high: 600\};/);
    // A glow sprite (coordinator 70: tiny dots read as nothing): a 1-2 px core (more on a denser screen), a faint halo,
    // the sprite 7-22 px (far ones small).
    assert.match(source, /vSize = clamp\(pixelScale \* 0\.5 \/ max\(-view\.z, 0\.5\), 7\.0, 22\.0\)/);
    assert.match(source, /vec3 colour = \(vec3\(0\.82, 1\.0, 0\.35\) \* core \* 2\.2 \+ vec3\(0\.6, 1\.0, 0\.15\) \* halo\) \* vFlash;/);
    assert.match(source, /blending: AdditiveBlending/);
    const live = readFileSync("src/ark-scene/liveliness-scene.ts", "utf8");
    assert.match(live, /const fireflies = underwater \? 0 : firefliesAtHour\(\{hours, cold: this\.weather\.cold, insects: this\.weather\.insects, wind: this\.environment\.wind, rain: this\.environment\.rain\}\);/);
    assert.match(live, /this\.fireflies\.setTier\(tier, lite\);/);
});

import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import test from "node:test";
import behaviours from "@/ark-scene/behaviours.json";

// LOOK (coordinator 70, 12-05: "the earthworms surfacing after rain (REAL captured earthworms, as their own behaviour)"):
// the captured earthworms are drawn in the soil and come up when the ground is soaked (at night, or by day only in a
// soaking), each at its own wetness, then go down as it dries; drawing only, their schedules untouched.

const scene = readFileSync(path.join(process.cwd(), "src/ark-scene/index.ts"), "utf8");

test("the earthworms aboard are the ones the rule takes", () => {
    const slugs = Object.keys((behaviours as {species: Record<string, string>}).species).filter((s) => /earthworm/.test(s));
    assert.deepEqual(slugs.sort(), ["common-earthworm", "indian-earthworm"]);
    assert.match(scene, /const EARTHWORM = \/earthworm\/;/);
});

test("an earthworm comes up when the ground is soaked, at night or in a soaking by day, each at its own wetness; down as it dries", () => {
    assert.match(scene, /const wet = liveliness\.environment\.wetness;/, "the ground's wetness: it lags the rain and dries after it");
    assert.match(scene, /const night = 1 - ramp\(-6, 4, sunElevation\);/);
    assert.match(scene, /const from = 0\.38 \+ 0\.25 \* entry\.phase;/, "each worm at its own wetness");
    assert.match(scene, /const soaked = ramp\(from, from \+ 0\.12, wet\) \* Math\.max\(night, ramp\(0\.8, 0\.95, wet\)\);/);
    assert.match(scene, /const want = own \|\| soaked > 0\.5 \? 1 : 0;/, "your own or a chosen one stays up");
    assert.match(scene, /dt \/ SOIL_SECONDS/, "eased up and down, never a jump");
});

test("drawn under the soil and not drawn while down; its schedule's pose is the one it surfaces on", () => {
    // (SURFACES dcc54861b hoisted the schedule's pose into `posed` to read its depth first; the same pose surfaces.)
    assert.match(scene, /const posed = pose\(entry, model, modelHeight, now\);/);
    assert.match(scene, /const where = soilPose\(entry, guardContinuity\(entry, posed, now\), modelHeight, now\);/);
    assert.match(scene, /\(entry\.soil !== undefined && entry\.soil <= 0\.02\) \|\|/);
    assert.match(scene, /return \{\.\.\.p, base: p\.base - down \* Math\.max\(modelHeight \* 2, 0\.04\)/);
});

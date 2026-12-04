import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import test from "node:test";
import {ARK_ENV} from "@/ark-scene/glsl";
import {rainbowAt, rainbowColourAt} from "@/ark-scene/rainbow";

// Lane LOOK brief 3 item 3 (coordinator 70, 2026-12-04): the rainbow after rain, from the weather clock.

test("the bow's strength: the weather's, only with the sun low enough to throw one", () => {
    assert.equal(rainbowAt(1, 1), 0, "the sun on the horizon");
    assert.equal(rainbowAt(1, 45), 0, "the sun too high: the bow under the horizon");
    assert.equal(rainbowAt(0, 20), 0);
    assert.equal(rainbowAt(1, 20), 1);
    assert.equal(rainbowAt(0.4, 20), 0.4);
});

test("the bows: red outside the primary, the secondary's colours the other way round, Alexander's band dark", () => {
    const [outerR, , outerB] = rainbowColourAt(42.1);
    const [innerR, , innerB] = rainbowColourAt(40.7);
    assert.ok(outerR > outerB && innerB > innerR);
    const [secInnerR, , secInnerB] = rainbowColourAt(50.6);
    const [secOuterR, , secOuterB] = rainbowColourAt(53.2);
    assert.ok(secInnerR > secInnerB && secOuterB > secOuterR);
    assert.ok(Math.max(...rainbowColourAt(53.2)) < Math.max(...rainbowColourAt(40.9)), "the secondary fainter");
    assert.deepEqual(rainbowColourAt(46), [0, 0, 0]);
    assert.deepEqual(rainbowColourAt(30), [0, 0, 0]);
});

test("the weather's rainbow and puddles reach the scene, and can be pinned", () => {
    assert.equal(ARK_ENV.rainbow.value, 0);
    assert.equal(ARK_ENV.puddles.value, 0);
    const live = readFileSync(path.join(process.cwd(), "src/ark-scene/liveliness-scene.ts"), "utf8");
    assert.match(live, /rainbow: this\.weather\.rainbow,\s+puddles: this\.weather\.puddles/);
    const index = readFileSync(path.join(process.cwd(), "src/ark-scene/index.ts"), "utf8");
    assert.match(index, /ARK_ENVIRONMENT\.rainbow\.value = env\.rainbow \?\? 0;/);
    const lighting = readFileSync(path.join(process.cwd(), "src/ark-scene/lighting.ts"), "utf8");
    assert.match(lighting, /this\.rainbow\.set\(this\.underwater \? 0 : rainbowAt\(ARK_ENV\.rainbow\.value, day\.elevation\)/);
});

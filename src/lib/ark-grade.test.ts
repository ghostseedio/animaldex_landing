import assert from "node:assert/strict";
import test from "node:test";
import {UniformsUtils} from "three";
import {ARK_GRADE, DAY, gradeAt, setGrade} from "@/ark-scene/grade";
import {daylightAt} from "@/lib/ark-daylight";

// Lane LOOK item 2 (coordinator 70, 2026-12-04): the colour grade follows the hour.

const warmth = (g: {balance: [number, number, number]; high: [number, number, number]}) => g.balance[0] - g.balance[2] + g.high[0] - g.high[2];

test("the day's grade is the grade as it was: animal colours true at noon", () => {
    assert.deepEqual(gradeAt(daylightAt(12), 0.2), DAY);
    assert.deepEqual(gradeAt(daylightAt(10), 0.1), DAY);
    assert.deepEqual(DAY, {balance: [1, 1, 1], saturation: 1.1, contrast: 1.04, high: [0.028, 0.012, -0.022], low: [-0.012, 0, 0.018], lift: 0});
});

test("golden hour is warmer than the day; the dawn cooler and softer", () => {
    const golden = gradeAt(daylightAt(17.6), 0);
    const dawn = gradeAt(daylightAt(6.5), 0);
    assert.ok(warmth(golden) > warmth(DAY) + 0.05, `golden ${warmth(golden)}`);
    assert.ok(warmth(dawn) < warmth(DAY), `dawn ${warmth(dawn)}`);
    assert.ok(dawn.lift > 0 && dawn.contrast < DAY.contrast);
});

test("the blue hour and the night are blue; the night has a little less colour", () => {
    const blue = gradeAt(daylightAt(18.5), 0);
    const night = gradeAt(daylightAt(22), 0);
    assert.ok(blue.balance[2] > blue.balance[0]);
    assert.ok(night.balance[2] > night.balance[0] && night.saturation < 1);
    // Readable: the night's white balance keeps nine tenths of the light or more (the lamps keep theirs: GRADE_GLSL).
    const luma = 0.2126 * night.balance[0] + 0.7152 * night.balance[1] + 0.0722 * night.balance[2];
    assert.ok(luma > 0.9, `night balance luminance ${luma}`);
});

test("the grade moves smoothly through the evening (no step from one hour's look to the next)", () => {
    let last = gradeAt(daylightAt(15), 0);
    for (let h = 15; h <= 21; h += 1 / 60) {
        const g = gradeAt(daylightAt(h), 0);
        // (Per minute of the clock; the light is set again every 5 s, so a step on screen is a twelfth of this.)
        assert.ok(Math.abs(g.balance[2] - last.balance[2]) < 0.03 && Math.abs(g.saturation - last.saturation) < 0.03, `at ${h.toFixed(2)}`);
        last = g;
    }
});

test("cloud eases the hour's look toward a flat, slightly cool light", () => {
    const clear = gradeAt(daylightAt(17.6), 0);
    const overcast = gradeAt(daylightAt(17.6), 1);
    assert.ok(warmth(overcast) < warmth(clear));
    assert.ok(Math.abs(overcast.saturation - 1) < Math.abs(clear.saturation - 1));
});

test("the grade pass shares the uniform (ShaderPass clones its uniforms; a typed array stays shared)", () => {
    const cloned = UniformsUtils.clone({arkGrade: ARK_GRADE});
    assert.equal(cloned.arkGrade.value, ARK_GRADE.value);
    setGrade(gradeAt(daylightAt(22)));
    assert.ok(ARK_GRADE.value[2] > ARK_GRADE.value[0]);
    setGrade(DAY);
    assert.equal(ARK_GRADE.value[3], Math.fround(1.1));
});

/**
 * LOOK 5 (ARK-FOOD): the sunset and afterglow on the clouds (`cloud-glow.ts`): none by day or by night, strongest with
 * the sun at the horizon, orange above it, pink under it, gone once the Earth's shadow passes the clouds (about -7°).
 */
import assert from "node:assert/strict";
import test from "node:test";
import {cloudGlowAt} from "@/ark-scene/cloud-glow";

test("cloud glow: none by day or by night; strongest about the horizon; orange above, pinker under", () => {
    for (const e of [12, 30, 60, -7, -14, -40]) assert.equal(cloudGlowAt(e).strength, 0, String(e));
    const at = (e: number) => cloudGlowAt(e).strength;
    assert.ok(at(0) > 0.8 && at(-1) > 0.8, `${at(0)} ${at(-1)}`);
    assert.ok(at(6) > 0.2 && at(6) < at(1), "a golden-hour underside, less than at sunset");
    assert.ok(at(-5) > 0 && at(-5) < at(-2), "the afterglow fades");
    const [r0, g0, b0] = cloudGlowAt(4).rgb;
    const [r1, g1, b1] = cloudGlowAt(-4).rgb;
    assert.ok(r0 > g0 && g0 > b0, "orange over the horizon");
    assert.ok(b1 > g1 && b1 - g1 > b0 - g0, "pinker under it");
    for (const v of [...cloudGlowAt(-20).rgb, ...cloudGlowAt(40).rgb]) assert.ok(v >= 0 && v <= 1);
    assert.deepEqual(cloudGlowAt(3), cloudGlowAt(3), "the same at dawn as at dusk: a function of the elevation only");
});

/**
 * SHADOWS lane (2026-12-01): the sun's shadow box is aimed where the camera looks. 102e2fb6 dropped the line that moves
 * the sun's target with the box, and the shadow camera looked at the world's origin: no animal, tree or house cast a
 * shadow on what the view shows anywhere else on the island.
 */
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";

const lighting = readFileSync(path.join(process.cwd(), "src/ark-scene/lighting.ts"), "utf8");

test("fitShadow moves the sun's target with the shadow box", () => {
    const from = lighting.indexOf("    fitShadow(");
    const body = lighting.slice(from, lighting.indexOf("\n    }\n", from));
    assert.ok(from > 0 && body.length > 100);
    assert.match(body, /this\.sun\.target\.position\.set\(cx, 0, cz\)/);
    assert.match(body, /this\.sun\.position\.set\(cx, 0, cz\)\.addScaledVector\(this\.direction/);
});

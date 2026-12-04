import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import test from "node:test";

// Lane LOOK (coordinator 70 for the owner, 2026-12-04): rivers and ponds as clear water is seen, by Fresnel.

const terrain = readFileSync(path.join(process.cwd(), "src/ark-scene/terrain.ts"), "utf8");

/** The share of the water's own colour over the bed, as the shader works it out (depth m, facing = cos of the view's angle to the surface normal). */
const murk = (depth: number, facing: number) => 1 - Math.exp((-0.42 * depth) / Math.max(facing, 0.22));

test("the water's share grows with the light's path in it: clear in the shallows and looked into from above, deeper at a glance", () => {
    assert.match(terrain, /float murk = 1\.0 - exp\(-0\.42 \* depth \/ max\(facing, 0\.22\)\);/);
    assert.ok(murk(0.2, 0.7) < 0.15, "a shallow edge shows its bed");
    assert.ok(murk(1, 1) < 0.4, "a metre deep from straight above: mostly the bed");
    assert.ok(murk(1, 0.3) > murk(1, 1) + 0.3, "the same metre at a glance: mostly the water");
    assert.ok(murk(5, 0.7) > 0.9);
});

test("over it the sky mirrored by Fresnel, the far bank where the reflected ray meets it; the deep colour never black; the glint and foam on top", () => {
    assert.match(terrain, /vec3 mirrored = mix\(banks, skyColour, 1\.0 - bank\);/);
    // The far bank mirrored (coordinator 70, 12-04: golden hour from low read as beige mud): the shore found along the
    // reflected ray in the depth map (2-64 m), its crown line's angle; past 64 m of open water the sky as before.
    assert.match(terrain, /for \(int k = 0; k < 6; k\+\+\) \{\n\s+float s = 2\.0 \* pow\(2\.0, float\(k\)\);/);
    assert.match(terrain, /if \(shoreAt == 0\.0 && \(ahead\.b < 0\.5 \|\| ahead\.r < 0\.004\)\) shoreAt = s;/);
    assert.match(terrain, /float bank = shoreAt > 0\.0 \? 1\.0 - smoothstep\(bankAngle \* 0\.85, bankAngle \* 1\.05, rise\) : 1\.0 - smoothstep\(0\.0, 0\.2, r\.y\);/);
    assert.match(terrain, /bank \*= 1\.0 - smoothstep\(0\.25, 0\.5, rise\);/);
    assert.match(terrain, /freshAlpha = mirror \+ \(1\.0 - mirror\) \* murk;/);
    assert.match(terrain, /mix\(lake \* 0\.62, vec3\(0\.03, 0\.095, 0\.09\), smoothstep\(1\.5, 6\.0, depth\)\)/);
    assert.match(terrain, /alpha = mix\(alpha, max\(freshAlpha, max\(foam, clamp\(sunOnWater \* sunLit \* 0\.6, 0\.0, 1\.0\)\)\), fresh\);/);
    // The bed it shows: olive-brown silt, fresh water's own milder absorption.
    assert.match(terrain, /vec3 silt = \$\{linearVec3\("#6b5b42"\)\}/);
    assert.match(terrain, /mix\(vec3\(0\.45, 0\.15, 0\.1\), vec3\(0\.24, 0\.1, 0\.17\), freshBedHere\)/);
});

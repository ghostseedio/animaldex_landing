import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import test from "node:test";
import {ARK_GUST_GLSL} from "@/ark-scene/glsl";
import {arkGustShare} from "@/ark-scene/gust";

// Lane LOOK brief 3 item 4 (coordinator 70, 2026-12-04): gusts in the grass, the plants and the trees.

test("the gust field: bands that travel downwind, whole cycles in the shared clock, barely there in a light air", () => {
    const wind = {x: 1.6, y: 0};
    // The bands move downwind: a second later the field best matches itself shifted about 8 m downwind (7.85 m/s, a
    // slow bend of the bands over the ground aside).
    let best = {shift: 0, error: Infinity};
    for (let shift = -20; shift <= 20; shift++) {
        let error = 0;
        for (let x = 0; x < 300; x += 2) error += Math.abs(arkGustShare(x, 5, wind.x, wind.y, 3) - arkGustShare(x + shift, 5, wind.x, wind.y, 4));
        if (error < best.error) best = {shift, error};
    }
    assert.ok(best.shift >= 6 && best.shift <= 10, `shift ${best.shift}`);
    // The 600 s window: the same field at t and t + 600.
    assert.ok(Math.abs(arkGustShare(17, -9, 1, 0.5, 12) - arkGustShare(17, -9, 1, 0.5, 612)) < 1e-6);
    // 0 … 1 in a gale, 0 … 0.1 in a light air.
    let galeMax = 0, calmMax = 0;
    for (let x = 0; x < 200; x += 3) {
        galeMax = Math.max(galeMax, arkGustShare(x, 0, 1.7, 0, 0));
        calmMax = Math.max(calmMax, arkGustShare(x, 0, 0.43, 0, 0));
    }
    assert.ok(galeMax > 0.9 && calmMax <= 0.1 + 1e-9);
    // The CPU twin's numbers are the shader's.
    for (const bit of ["along * 0.08 - time * 0.62832 + 1.7 * sin(across * 0.031) + 0.9 * sin(along * 0.023 + across * 0.017)", "return g * g * g;", "0.1 + 0.9 * smoothstep(0.5, 1.6, length(wind))"]) assert.ok(ARK_GUST_GLSL.includes(bit), bit);
});

test("the grass and plants lean and sway harder in a gust; a meadow's blades catch the light; the trees lean too", () => {
    const vegetation = readFileSync(path.join(process.cwd(), "src/ark-scene/vegetation.ts"), "utf8");
    assert.match(vegetation, /transformed\.xz \+= arkWind \* bend \* \(sway \* \(1\.0 \+ 0\.6 \* arkGust \* arkGusty\) \+ \(0\.25 \+ 1\.1 \* arkGust\) \* arkGusty \* 0\.6\);/);
    const terrain = readFileSync(path.join(process.cwd(), "src/ark-scene/terrain.ts"), "utf8");
    assert.match(terrain, /if \(meadow > 0\.01\) ground \*= 1\.0 \+ 0\.16 \* arkGustAt\(p, arkWind, arkTime\) \* arkGustiness\(arkWind\) \* meadow;/);
    const trees = readFileSync(path.join(process.cwd(), "src/ark-scene/asset-trees.ts"), "utf8");
    assert.match(trees, /float treeGust = arkGustAt\(root\.xz, arkWind, arkTime\) \* arkGustiness\(arkWind\);/);
});

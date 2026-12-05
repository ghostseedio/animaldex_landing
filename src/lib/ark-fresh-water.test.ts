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

test("the town's canal and ponds: the same fresh water (coordinator 70, 12-05: the owner's town pond was a flat dull grey beside a light-blue canal)", () => {
    const water = readFileSync(path.join(process.cwd(), "src/ark-scene/islands/town/render/water.ts"), "utf8");
    const scenery = readFileSync(path.join(process.cwd(), "src/ark-scene/islands/town/render/scenery.ts"), "utf8");
    // The wild's model: murk by the light's path, the sky mirrored by Fresnel, the lake's colour deepening.
    assert.match(water, /float murk = 1\.0 - exp\(-0\.42 \* freshDepth \/ max\(facing, 0\.22\)\);/);
    assert.match(water, /vec3 lakeBody = mix\(vec3\(0\.16, 0\.42, 0\.36\) \* 0\.36, vec3\(0\.03, 0\.095, 0\.09\), smoothstep\(0\.6, 3\.5, freshDepth\)\)/);
    // A crisp waterline and the surface's sheen from it on (coordinator 70: the waterholes read as a mud smudge).
    assert.match(water, /float bedCover = 0\.94 \* smoothstep\(0\.0, 0\.12, freshDepth\);/);
    assert.match(water, /float mirror = clamp\(fresnel \+ 0\.045 \* smoothstep\(0\.0, 0\.12, freshDepth\) \* \(0\.55 \+ 0\.9 \* vnoise\(vWorld\.xz \* 1\.3 \+ arkTime \* 0\.25\)\), 0\.0, 0\.8\);/);
    // The silt bed the water lays over the town's pale bank paint, absorbed with depth as the wild's.
    assert.match(water, /vec3 silt = vec3\(0\.147, 0\.105, 0\.054\)/);
    assert.match(water, /exp\(-freshDepth \* vec3\(0\.55, 0\.3, 0\.36\)\) \* mix\(0\.05, 0\.75, daylight\)/);
    // The depth in the vertex colour's green: the canal's 1.5 m, a pond's from its bed (its middle at least 2 m), in a
    // module of its own so the town's worker takes no three with it.
    assert.match(scenery, /import \{FRESH_DEPTH_SCALE\} from "@\/ark-scene\/islands\/town\/fresh-depth";/);
    assert.match(scenery, /out\.fresh\.ribbon\(water, CANAL_WIDTH \+ 0\.2, \(\) => CANAL_LEVEL, 0, \[0, 1\.5 \/ FRESH_DEPTH_SCALE, 0\], 2\)/);
    // (The millpond, where the canal joins it: a ring 2.5 m in at the canal's 1.5 m and its middle as deep, one water with
    // the canal; lane SURFACES 65f6cc237.)
    assert.match(scenery, /fan\(out\.fresh, w\.poly, centre, level, \(x, z\) => level - H\(x, z\), w\.kind === "millpond" \? \{inset: 2\.5, depth: 1\.5\} : undefined\);/);
    assert.match(scenery, /Math\.max\(g\(centre\.x, centre\.z\), \(ring \? ring\.depth : 2\) \/ FRESH_DEPTH_SCALE\)/);
});

test("the safari's waterholes and the dome's lagoon: a sheet in rings, each corner its depth, so the water clears over the shallows (the owner's stair-stepped pool, 12-05)", async () => {
    const {freshSheet, freshDepthColour, FRESH_SHEET_RINGS} = await import("@/ark-scene/islands/town/render/fresh-sheet");
    const tris: number[][] = [];
    const col: number[] = [];
    const geo = {col, tri: (_a: unknown, _b: unknown, _c: unknown, colour: number[]) => { tris.push(colour); col.push(...colour, ...colour, ...colour); }};
    // A bowl 1 m deep at its middle, its bank through the level at 0.9 of its radius.
    const e = {x: 0, z: 0, rx: 10, rz: 5, rot: 0.3};
    const ground = (x: number, z: number) => -1 + Math.hypot(x / 10, z / 5) ** 2 / 0.81;
    freshSheet(geo as never, e, 0, ground, 16);
    assert.equal(tris.length, 16 * (1 + 2 * (FRESH_SHEET_RINGS.length - 2)));
    // The middle drawn at least 1.5 m, the rim's past the edge clear (its least), green only.
    assert.equal(col[1], 1.5 / 4);
    assert.ok(Math.min(...col.filter((_, i) => i % 3 === 1)) <= 0.05 / 4 + 1e-9);
    assert.ok(col.every((v, i) => i % 3 === 1 || v === 0));
    assert.deepEqual(freshDepthColour(9), [0, 1, 0]);
    // A placement-only replay's stand-in (no colours) is left alone.
    const stub = new Proxy<object>({}, {get: (_t, k) => (k === "col" ? undefined : () => undefined)}) as never;
    assert.doesNotThrow(() => freshSheet(stub, e, 0, ground, 8));
    const read = (f: string) => readFileSync(path.join(process.cwd(), f), "utf8");
    assert.match(read("src/ark-scene/islands/town/render/safari.ts"), /freshSheet\(fresh, w, safariWaterLevel\(w\), townHeight, 32\);/);
    assert.match(read("src/ark-scene/islands/town/render/dome.ts"), /freshSheet\(fresh, DOME_LAGOON, safariWaterLevel\(DOME_LAGOON\), H, 36\);/);
});

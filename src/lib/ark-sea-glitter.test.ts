import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import test from "node:test";
import {UniformsUtils} from "three";
import {Sky} from "three/examples/jsm/objects/Sky.js";
import {ARK_AIR} from "@/ark-scene/air";
import {hazeTheHorizon} from "@/ark-scene/lighting";

// Lane LOOK (coordinator 70, 2026-12-04): a low sun's glitter path on the sea, and the horizon softened into the haze.

test("the sea's glitter path: only with the light low, widened by the wind, sparkling near by", () => {
    const terrain = readFileSync(path.join(process.cwd(), "src/ark-scene/terrain.ts"), "utf8");
    assert.match(terrain, /float lowLight = smoothstep\(-0\.01, 0\.04, sunDirection\.y\) \* \(1\.0 - smoothstep\(0\.22, 0\.55, sunDirection\.y\)\);/);
    assert.match(terrain, /exp\(-tilt2 \/ \(0\.02 \+ 0\.03 \* windStrength\)\)/);
    // After the glint, before the foam (the foam over it), on every tier (the one sea material).
    assert.ok(terrain.indexOf("colour += sunColor * sunOnWater") < terrain.indexOf("float lowLight") && terrain.indexOf("float lowLight") < terrain.indexOf("// Foam: lines"));
});

test("the visible sky's horizon fades into the air's haze, the sun's disc and its side kept; the uniform shared", () => {
    const sky = new Sky();
    hazeTheHorizon(sky.material);
    const shader = sky.material.fragmentShader;
    assert.ok(shader.startsWith("uniform vec4 arkAir[ 6 ];"));
    assert.ok(shader.indexOf("arkHorizonBand") < shader.indexOf("gl_FragColor = vec4( retColor, 1.0 );"));
    assert.match(shader, /smoothstep\( -0\.004, 0\.035, direction\.y \)/);
    assert.match(shader, /sunAngularDiameterCos - 0\.00004/);
    for (const line of shader.split("\n")) assert.ok(!/\S\s*#(if|endif|else|include)/.test(line), `a directive mid-line: ${line}`);
    assert.equal(sky.material.uniforms.arkAir.value, ARK_AIR.value);
    assert.equal(UniformsUtils.clone(sky.material.uniforms).arkAir.value, ARK_AIR.value);
    // Patched once.
    hazeTheHorizon(sky.material);
    assert.equal(sky.material.fragmentShader, shader);
});

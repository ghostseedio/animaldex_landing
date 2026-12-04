import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import test from "node:test";

// Lane LOOK brief 3 item 3 (coordinator 70, 2026-12-04): the weather's puddles on the wild ground.

test("puddles: only with the weather's puddles, on level ground above the water, mirror-smooth and level", () => {
    const terrain = readFileSync(path.join(process.cwd(), "src/ark-scene/terrain.ts"), "utf8");
    assert.match(terrain, /envPuddles: ARK_ENV\.puddles,/);
    assert.match(terrain, /if \(envPuddles > 0\.001\) \{/);
    assert.match(terrain, /smoothstep\(0\.93, 0\.985, normalize\(vArkNormal\)\.y\)/);
    assert.match(terrain, /\(1\.0 - sandW\) \* \(1\.0 - snowW\)/);
    assert.match(terrain, /roughnessFactor = mix\(roughnessFactor, 0\.04, arkPuddle\);/);
    assert.match(terrain, /if \(arkPuddle > 0\.0\) normal = normalize\(mix\(normal, \(viewMatrix \* vec4\(0\.0, 1\.0, 0\.0, 0\.0\)\)\.xyz, arkPuddle\)\);/);
    // After the rain's darkening, before the ground's colour is set.
    assert.ok(terrain.indexOf("arkWet = max(arkWet, envWetness * 0.75") < terrain.indexOf("if (envPuddles > 0.001)") && terrain.indexOf("if (envPuddles > 0.001)") < terrain.indexOf("diffuseColor.rgb = ground * arkCloudShade(world);"));
});

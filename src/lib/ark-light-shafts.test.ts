/**
 * Lane LOOK item 6 (coordinator 70, 2026-12-04): light shafts from a low sun, the high tier only, off while the sun is
 * high, set, or not in the picture.
 */
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import test from "node:test";
import {PerspectiveCamera, Vector3} from "three";
import {SHAFT_SUN, shaftsFor, sunLow} from "@/ark-scene/light-shafts";

const rad = (deg: number) => (deg * Math.PI) / 180;

test("only a low sun throws rays: from just risen to about 30° up", () => {
    assert.equal(sunLow(rad(60)), 0);
    assert.equal(sunLow(rad(32)), 0);
    assert.equal(sunLow(rad(-3)), 0);
    assert.ok(sunLow(rad(8)) > 0.95 && sunLow(rad(15)) > 0.95);
    assert.ok(sunLow(rad(0)) > 0 && sunLow(rad(0)) < sunLow(rad(3)));
    assert.ok(sunLow(rad(25)) < sunLow(rad(15)));
});

test("on the screen where the sun is, strongest facing it, none behind the camera or once the sun has set", () => {
    const camera = new PerspectiveCamera(50, 1.6, 0.1, 2000);
    const sun = new Vector3(-0.8, Math.sin(rad(6)), -0.6).normalize();
    camera.position.set(0, 2, 0);
    camera.lookAt(sun.x * 10, 2 + sun.y * 10, sun.z * 10);
    camera.updateMatrixWorld();
    SHAFT_SUN.elevation = 6;
    const facing = shaftsFor(camera, sun, 1.6);
    assert.ok(facing.strength > 0.9, `facing: ${facing.strength}`);
    assert.ok(Math.abs(facing.x - 0.5) < 0.01 && Math.abs(facing.y - 0.5) < 0.01);
    // (Turned 40° away: weaker, the sun off to the side of the picture.)
    camera.lookAt(sun.x * 10 * Math.cos(0.7) - sun.z * 10 * Math.sin(0.7), 2, sun.x * 10 * Math.sin(0.7) + sun.z * 10 * Math.cos(0.7));
    camera.updateMatrixWorld();
    const aside = shaftsFor(camera, sun, 1.6);
    assert.ok(aside.strength < facing.strength && Math.abs(aside.x - 0.5) > 0.2);
    // (Behind it: nothing.)
    camera.lookAt(-sun.x * 10, 2, -sun.z * 10);
    camera.updateMatrixWorld();
    assert.equal(shaftsFor(camera, sun, 1.6).strength, 0);
    // (The moon is the light up once the sun is under: no rays from it.)
    camera.lookAt(sun.x * 10, 2 + sun.y * 10, sun.z * 10);
    camera.updateMatrixWorld();
    SHAFT_SUN.elevation = -6;
    assert.equal(shaftsFor(camera, sun, 1.6).strength, 0);
    SHAFT_SUN.elevation = 90;
});

test("the pass is the high tier's only, after the grade and before SMAA; lighting sets the sun's own height", () => {
    const post = readFileSync(path.join(process.cwd(), "src/ark-scene/post.ts"), "utf8");
    assert.match(post, /if \(this\.tier === "high"\) \{\s+\/\/ Lane LOOK item 6[^\n]*\n\s+this\.shafts = new ShaderPass\(LightShaftShader\);\s+this\.shafts\.enabled = false;\s+composer\.addPass\(this\.shafts\);(\s+if \(this\.photo\) composer\.addPass\(new ShaderPass\(PhotoShader\)\);)?\s+composer\.addPass\(new SMAAPass/);
    // (Lane LOOK photo mode: its filter pass, only while a photo is framed, after the shafts so a B&W photo stays B&W.)
    assert.ok(post.indexOf("new ShaderPass(GradeShader)") < post.indexOf("new ShaderPass(LightShaftShader)"));
    assert.match(readFileSync(path.join(process.cwd(), "src/ark-scene/lighting.ts"), "utf8"), /SHAFT_SUN\.elevation = day\.elevation;/);
});

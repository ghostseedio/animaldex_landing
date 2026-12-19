/**
 * CLIP-MACRO (2026-12-19): tiny animals (ants, spiders, beetles, flies, small frogs) are photographed and filmed at their
 * own scale, a macro view, instead of from 6-12 cm, where they were a speck and fell back to "Where I am".
 */
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import {test} from "node:test";
import {fileURLToPath} from "node:url";
import {PHOTO_FOCUS_NEAREST, blurAt} from "@/ark-scene/photo-post";
import {arkBodiesFill, arkFillScale} from "@/ark-scene/replay/fill";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (file: string) => readFileSync(path.join(root, file), "utf8");

test("a tiny one's size in the picture is measured a centimetre or two from the lens", () => {
    // A 5 mm ant on the ground, the camera 1.6 cm off, low, from its side (vertical field of view 45, an upright 4:5).
    const ant = {x: 0, y: 0.0015, z: 0, length: 0.005, height: 0.003, yaw: 0};
    const view = (distance: number) => ({target: {x: 0, y: 0.0015, z: 0}, distance, polar: 1.36, azimuth: Math.PI / 2});
    const fill = arkBodiesFill(view(0.016), [ant], 0.8, 45);
    assert.ok(Number.isFinite(fill) && fill > 0.2 && fill < 0.6, `fill ${fill}`);
    // From further back the scale brings it in, and the result is still a measured fill, not "behind the lens".
    const scale = arkFillScale(view(0.06), ant, [ant], 0.8, 45, {least: 0.34, most: 0.46});
    assert.ok(scale < 1);
    const near = arkBodiesFill(view(0.06 * scale), [ant], 0.8, 45);
    assert.ok(Number.isFinite(near) && near > 0.25, `near fill ${near}`);
    // A body corner really behind the lens is still not measured.
    assert.equal(arkBodiesFill(view(0.001), [ant], 0.8, 45), Infinity);
});

test("a macro photo focuses as near as the animal: sharp on it, the land behind blurred", () => {
    assert.ok(PHOTO_FOCUS_NEAREST <= 0.005);
    const focus = {distance: 0.016, aperture: 0.35};
    assert.equal(blurAt(0.016, focus), 0);
    assert.ok(blurAt(0.5, focus) > 0.3, "the grass behind is the lens's blur");
});

test("the shooter's macro path: species size, the scene's close-up held to it, then the same checks", () => {
    const entry = read("scripts/ark-moment-clips/clip-entry.ts");
    assert.match(entry, /export const MACRO_BELOW = 0\.1;/);
    assert.match(entry, /arkBody\(animal\)\.metres/, "by its real body size from the species data");
    assert.match(entry, /handle\.setNearCut\?\.\(null, metres === null \? null : /, "the scene's close-up (floor and near plane) held to it");
    assert.match(entry, /why\.push\("not on anything drawn"\)/, "the float check stays");
    assert.match(entry, /why\.push\(`flat shapes/, "the lens check stays");
    const scene = read("src/ark-scene/index.ts");
    assert.match(scene, /if \(shotClosest !== null\) \{\s*\/\/ CLIP-MACRO[^]*?fitCloseUp\(\);/, "the photo mode keeps the close-up's floor and near plane");
    assert.match(scene, /castTiny \?\? \(macro && macro\.trueLength < MACRO_BELOW/, "a followed tiny one gets the close-up's near plane, short of the animal");
});

/**
 * PERF 12-05 (mid phone: 9.4-11 s of shader compiles on entering photo mode): on the low tier the live view is drawn
 * straight to the canvas, so photo mode's chain draws the scene into buffers three treats as the canvas
 * (`isXRRenderTarget`, their texture in the output colour space: the same tone mapping and encoding in each program's key)
 * and has no OutputPass after it. A plain target recompiled every material of the world (88 of them) in one frame.
 */
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";

test("photo mode on the low tier draws the scene with the canvas's programs", () => {
    const post = readFileSync(path.join(process.cwd(), "src/ark-scene/post.ts"), "utf8");
    const low = post.slice(post.indexOf("private buildLowPhoto()"), post.indexOf("setPhoto(photo:"));
    assert.ok(low.length > 200, "the low tier's photo chain");
    // (Both of the composer's buffers: the scene is drawn into its read buffer, the clone of the target it is given.)
    assert.match(low, /for \(const buffer of \[composer\.renderTarget1, composer\.renderTarget2\]\)/);
    assert.match(low, /buffer\.texture\.colorSpace = this\.renderer\.outputColorSpace/);
    assert.match(low, /isXRRenderTarget = true/);
    assert.match(low, /HalfFloatType/, "no sRGB storage to encode the picture twice");
    assert.doesNotMatch(low, /new OutputPass\(\)/, "the scene's own shaders tone map and encode it");
    assert.match(low, /new RenderPass\(this\.scene, this\.camera\)[\s\S]*new ShaderPass\(PhotoShader\)[\s\S]*FXAAShader/);
});

test("three still keys a program's tone mapping and output colour space on isXRRenderTarget (r170)", () => {
    const three = readFileSync(path.join(process.cwd(), "node_modules/three/build/three.module.js"), "utf8");
    assert.match(three, /currentRenderTarget === null \|\| currentRenderTarget\.isXRRenderTarget === true/);
    assert.match(three, /currentRenderTarget\.isXRRenderTarget === true \? currentRenderTarget\.texture\.colorSpace : LinearSRGBColorSpace/);
});

#!/usr/bin/env node
// Image self-test (CI runs it on the built image; the GPU test runs it on the L4): Chromium starts, WebGL2 gives a
// context, which renderer draws (SwiftShader = CPU, "NVIDIA" / "ANGLE (NVIDIA...)" = the GPU), and ffmpeg encodes H.264.
import {spawnSync} from "node:child_process";
import {createRequire} from "node:module";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {arkChromiumFlags, arkGl, launchArkBrowser} from "../scripts/ark-render/browser.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const {chromium} = createRequire(path.join(root, "node_modules", "x.js"))("playwright-core");
const t0 = Date.now();
const browser = await launchArkBrowser(chromium);
const page = await browser.newPage({viewport: {width: 1080, height: 1920}});
const info = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 1080; canvas.height = 1920;
    const gl = canvas.getContext("webgl2", {antialias: true, preserveDrawingBuffer: true});
    if (!gl) return {webgl2: false};
    const dbg = gl.getExtension("WEBGL_debug_renderer_info");
    // Draw something heavy enough to time: 400 full-screen blended quads.
    const vs = gl.createShader(gl.VERTEX_SHADER); gl.shaderSource(vs, "attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}"); gl.compileShader(vs);
    const fs = gl.createShader(gl.FRAGMENT_SHADER); gl.shaderSource(fs, "precision highp float;void main(){vec2 c=gl_FragCoord.xy*.01;float v=0.;for(int i=0;i<24;i++){v+=sin(c.x*float(i)+c.y)*cos(c.y*float(i)-c.x);}gl_FragColor=vec4(vec3(v*.02+.5),.05);}"); gl.compileShader(fs);
    const prog = gl.createProgram(); gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog); gl.useProgram(prog);
    const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, "p"); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    const s = performance.now();
    for (let i = 0; i < 40; i++) gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    const px = new Uint8Array(4); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const compressed = (gl.getSupportedExtensions() || []).filter((e) => /compressed|compression/i.test(e));
    return {webgl2: true, compressed, vendor: dbg ? gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) : null, renderer: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : null, drawMs: Math.round(performance.now() - s), maxTexture: gl.getParameter(gl.MAX_TEXTURE_SIZE)};
});
await browser.close();
const ff = spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc=size=1080x1920:rate=30", "-t", "1", "-c:v", "libx264", "-preset", "slow", "-pix_fmt", "yuv420p", "-f", "null", "-"]);
const out = {ok: Boolean(info.webgl2) && ff.status === 0, gl: arkGl(), flags: arkChromiumFlags().filter((f) => /angle|gl=|vulkan|gpu/.test(f)), ...info, ffmpeg: ff.status === 0, ms: Date.now() - t0, sha: process.env.GIT_SHA ?? null, arkVersion: (await import("node:fs")).readFileSync(path.join(root, "public/ark/ark-version.txt"), "utf8").trim()};
console.log(JSON.stringify(out));
process.exit(out.ok ? 0 : 1);

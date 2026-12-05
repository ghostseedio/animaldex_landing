#!/usr/bin/env node
/**
 * WEBGPU parity (2026-12-05, the lanes' parity test): the visual check's shots (tests/ark-visual/config.json: the
 * golden page on the v2 fixture, its places at day, dusk and night, the clock frozen per shot) drawn twice on this
 * machine's GPU, by the WebGL build and by the WebGPU build (`?gpu=webgpu`'s: three's node renderer, the lanes' ports),
 * and every WebGPU picture compared with its WebGL one: changed pixels, mean difference, worst tile, and a diff picture
 * (changed pixels magenta).
 *
 *   node scripts/ark-webgpu-parity.mjs [--only desktop-home-day,...] [--devices desktop] [--out <dir>] [--webgl-from <dir>] [--webgl2]
 *
 * Writes <out>/webgl (the WebGL run, its pictures the baselines), <out>/webgpu (report.md, report.json, actual/, diff/).
 * `--webgl2`: also the node renderer's WebGL2 backend (<out>/webgl2), where browsers without WebGPU draw.
 * `--webgl-from <dir>`: reuse an earlier run's WebGL pictures (its `baselines` folder) instead of drawing them again.
 * Never the real snapshot: the fixture only. Development only; needs Chromium with WebGPU (Playwright's cached one).
 */
import {spawnSync} from "node:child_process";
import {mkdirSync} from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const argv = process.argv.slice(2);
const arg = (name, fallback) => {
    const at = argv.indexOf(`--${name}`);
    return at >= 0 && argv[at + 1] && !argv[at + 1].startsWith("--") ? argv[at + 1] : fallback;
};
const out = path.resolve(arg("out", path.join(root, ".ark-golden", "webgpu-parity")));
const passOn = [];
for (const name of ["only", "devices", "wait-before-freeze"]) if (arg(name, "")) passOn.push(`--${name}`, arg(name, ""));
const webglFrom = arg("webgl-from", "");
const baselines = webglFrom ? path.resolve(webglFrom) : path.join(out, "webgl", "baselines");
mkdirSync(baselines, {recursive: true});

const visual = (extra) => {
    const result = spawnSync("npx", ["tsx", "scripts/ark-visual.mts", "--gpu", "metal", "--baselines", baselines, ...passOn, ...extra], {cwd: root, stdio: "inherit"});
    return result.status ?? 1;
};
if (!webglFrom && visual(["--update", "--out", path.join(out, "webgl")]) !== 0) {
    console.error("the WebGL run failed");
    process.exit(1);
}
let status = visual(["--webgpu", "--out", path.join(out, "webgpu")]);
console.log(`WebGPU parity: ${path.join(out, "webgpu", "report.md")} (diff pictures in ${path.join(out, "webgpu", "diff")})`);
if (argv.includes("--webgl2")) {
    status = Math.max(status, visual(["--webgl2", "--out", path.join(out, "webgl2")]));
    console.log(`WebGL2-backend parity: ${path.join(out, "webgl2", "report.md")}`);
}
process.exit(status);

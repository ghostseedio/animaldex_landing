/**
 * CLIP-VOICES (owner 2026-12-20, "ensure no shaking in videos"): the moment clips' camera no longer pumps its zoom. The
 * fill pulled it in at 8% a frame and the margin pushed it out by a fixed 1.25, in turn: in, in, out every three frames.
 */
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import {test} from "node:test";
import {fileURLToPath} from "node:url";
import {steadyDistance, steadyScale} from "@/ark-scene/replay/steady-zoom";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

/** A subject the fill wants bigger than the margins allow: its span is 0.9 at 4 m, and shrinks with the distance. */
function run(step: (distance: number) => number, frames = 240): number[] {
    const out: number[] = [];
    let distance = 4;
    for (let i = 0; i < frames; i++) {
        distance = step(distance);
        out.push(distance);
    }
    return out;
}
const spanAt = (d: number): [number, number, number, number] => [-0.3 * (4 / d), 0.9 * (4 / d), -0.4 * (4 / d), 0.4 * (4 / d)];
const jerks = (series: number[]) => {
    let n = 0;
    for (let i = 2; i < series.length; i++) if (Math.abs(series[i] - 2 * series[i - 1] + series[i - 2]) / series[i - 1] > 0.012) n += 1;
    return n / (series.length - 2);
};

test("the old fit pumped: in at 8% of the fill's wish, out by a fixed 1.25 at the margin", () => {
    const old = run((d) => {
        let scale = 0.7;
        const span = spanAt(d);
        if (span[1] > 0.8) scale = Math.max(scale, 1.25);
        return d + (d * scale - d) * 0.08;
    });
    assert.ok(jerks(old) > 0.3, `old jerk share ${jerks(old)}`);
});

test("the steady fit glides to the margin and holds it", () => {
    const series = run((d) => steadyDistance(d, steadyScale(0.7, spanAt(d), {x: 0.8, y: 0.75})));
    assert.equal(jerks(series), 0);
    const last = series[series.length - 1];
    // held a little inside the dead band of the margin (span 0.9·4/d against 0.8)
    assert.ok(last > 4.2 && last < 4.8, `settled at ${last}`);
    for (let i = series.length - 30; i < series.length; i++) assert.ok(Math.abs(series[i] - last) < 1e-6);
});

test("small changes of the outline (a gait) do not move the camera; a step is capped", () => {
    assert.equal(steadyDistance(5, 1.03), 5);
    assert.equal(steadyDistance(5, 0.97), 5);
    assert.ok(steadyDistance(5, 3) / 5 <= Math.exp(0.005) + 1e-9);
    assert.ok(steadyDistance(5, 0.2) / 5 >= Math.exp(-0.005) - 1e-9);
    assert.equal(steadyDistance(5, Number.NaN), 5);
});

test("nobody projected: a gentle step back, never a jump", () => {
    assert.equal(steadyScale(0.8, null, {x: 0.8, y: 0.75}), 1.1);
    assert.equal(steadyScale(1.4, null, {x: 0.8, y: 0.75}), 1.4);
});

test("the clip camera uses the steady fit, with no fixed 1.25 left", () => {
    const entry = readFileSync(path.join(root, "scripts/ark-moment-clips/clip-entry.ts"), "utf8");
    assert.ok(!/scale = Math\.max\(scale, 1\.25\)/.test(entry));
    assert.ok((entry.match(/steadyScale\(/g) ?? []).length >= 3);
});

test("LONGFORM-1's camera check: a smooth orbit passes, a pumping distance fails, a cut is not a jerk", async () => {
    const {cameraShake} = await import("../../scripts/ark-moment-clips/camera-shake.mjs");
    const cam = (t: number, d: number) => {
        const az = 0.4 + 0.0015 * t;
        const eye = [Math.sin(az) * d, 1.2, Math.cos(az) * d];
        const len = Math.hypot(...eye);
        return [...eye, -eye[0] / len, -eye[1] / len, -eye[2] / len, d];
    };
    const smooth = Array.from({length: 240}, (_, t) => cam(t, 4 * (1 - 0.05 * (t / 240))));
    assert.equal(cameraShake(smooth)!.shaky, false);
    const pump = Array.from({length: 240}, (_, t) => cam(t, 4 * [1, 1.01, 1.02][t % 3]));
    assert.equal(cameraShake(pump)!.shaky, true);
    const cut = [...Array.from({length: 120}, (_, t) => cam(t, 4)), ...Array.from({length: 120}, (_, t) => cam(t + 900, 7))];
    assert.ok(cameraShake(cut)!.jerks > 0, "an unmarked cut jerks");
    assert.equal(cameraShake(cut, [120])!.jerks, 0);
});

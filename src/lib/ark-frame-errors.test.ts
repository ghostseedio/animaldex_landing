/**
 * Lane perf-ark-frame (2026-12-18): the frame loop's error alarm. Live /ark drew 9 frames a second for 13 days while the
 * display ticked 59 (a TDZ error thrown inside `updateInstances` in most frames, the render never reached), and nothing
 * saw it: the ?perf overlay timed frames from their start and nothing was reported. Now each section of the frame and
 * each animal's update catch what they throw (counted, the frame drawn on), the overlay shows drawn against ticked frames
 * and the errors a second, and the session's end reports the count (`ark_session_seconds` events_count).
 */
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import test from "node:test";
import {ArkFrameErrors, arkFrameErrorCount} from "@/ark-scene/runtime/frame-errors";
import {ArkPerf} from "@/ark-scene/runtime/perf";

const root = path.resolve(__dirname, "../..");
const scene = readFileSync(path.join(root, "src/ark-scene/index.ts"), "utf8");

test("errors: counted by section and by frame; the first of each kind logged once, the rest only counted", () => {
    const logged: string[] = [];
    const errors = new ArkFrameErrors((section, error) => logged.push(`${section} ${(error as Error).message}`));
    const before = arkFrameErrorCount();
    for (let frame = 0; frame < 50; frame++) {
        errors.begin();
        errors.note("animal:instances", new ReferenceError("Cannot access 'moving' before initialization"));
        if (frame % 10 === 0) errors.note("render", new Error("lost context"));
        assert.equal(errors.end(), frame % 10 === 0 ? 2 : 1);
    }
    errors.begin();
    assert.equal(errors.end(), 0, "a clean frame");
    const summary = errors.summary();
    assert.equal(summary.total, 55);
    assert.equal(summary.frames, 50);
    assert.deepEqual(summary.sections, {"animal:instances": 50, render: 5});
    assert.equal(summary.first, "animal:instances: ReferenceError: Cannot access 'moving' before initialization");
    assert.deepEqual(logged, ["animal:instances Cannot access 'moving' before initialization", "render lost context"]);
    assert.equal(arkFrameErrorCount() - before, 55, "the page's count, for the session's report");
    assert.equal((globalThis as {__arkFrameErrors?: number}).__arkFrameErrors, arkFrameErrorCount(), "and where the page's measure reads it");
});

test("errors: a logger that throws never escapes into the frame", () => {
    const errors = new ArkFrameErrors(() => {
        throw new Error("console gone");
    });
    errors.begin();
    assert.doesNotThrow(() => errors.note("world", "a string thrown"));
    assert.equal(errors.end(), 1);
    assert.equal(errors.summary().first, "world: a string thrown");
});

test("errors: at most a dozen kinds are logged with their stack, however many there are", () => {
    let logged = 0;
    const errors = new ArkFrameErrors(() => logged++);
    for (let i = 0; i < 40; i++) errors.note("animal:schedule", new Error(`kind ${i}`));
    assert.equal(logged, 12);
    assert.equal(errors.summary().total, 40);
});

test("overlay: drawn frames against the display's ticks, and the errors a second", () => {
    let now = 1000;
    const clock = performance as {now: () => number};
    clock.now = () => now;
    try {
        const perf = new ArkPerf(true);
        // 3 s of a 60 Hz display where one frame in six reaches the end of its render and the others throw (as live did).
        for (let k = 0; k < 180; k++) {
            perf.tick(now);
            perf.begin(now);
            const drawn = k % 6 === 0;
            if (drawn) perf.drawn();
            else perf.errors(1);
            perf.end(1);
            now += 1000 / 60;
        }
        const report = perf.report();
        assert.ok(Math.abs(report.rafFps - 60) < 1.5, `ticks ${report.rafFps}`);
        assert.ok(Math.abs(report.drawnFps - 10) < 1.5, `drawn ${report.drawnFps}`);
        assert.ok(Math.abs(report.errors.perSecond - 50) < 2, `errors ${report.errors.perSecond}`);
        assert.ok(report.fps > 55, "the old fps (frames begun) said nothing was wrong");
        // Off: every call returns at once and nothing is counted.
        const off = new ArkPerf(false);
        off.tick(now);
        off.drawn();
        off.errors(3);
        assert.equal(off.report().rafFps, 0);
        assert.equal(off.report().errors.perSecond, 0);
    } finally {
        delete (clock as {now?: () => number}).now;
    }
});

/** The body of `const name = (...) => {` in the scene, to its closing line at the same indentation. */
function bodyOf(source: string, head: string): string {
    const start = source.indexOf(head);
    assert.ok(start >= 0, `${head} found`);
    const indent = head.match(/^\s*/)![0];
    const end = source.indexOf(`\n${indent}};\n`, start);
    return source.slice(start, end);
}

test("the frame loop: every profiler section is guarded, the render has its own guard, the loop always asks for its next frame", () => {
    const frame = bodyOf(scene, "    const frame = (stamp?: number) => {");
    const laps = frame.match(/\n {8}perf\.lap\("[a-z]+"\);/g) ?? [];
    assert.ok(laps.length >= 15, `the frame's sections (${laps.length})`);
    for (const lap of laps) {
        const at = frame.indexOf(lap);
        const before = frame.slice(Math.max(0, at - 200), at);
        assert.match(before, /\} catch \(error\) \{\n {12}frameErrors\.note\("[a-z]+", error\);\n {8}\}$/, `the section before ${lap.trim()} is guarded`);
    }
    assert.match(frame, /\n {8}try \{\n {12}post\.render\(\);\n {12}perf\.drawn\(\);\n {8}\} catch \(error\) \{\n {12}frameErrors\.note\("render", error\);/, "the render alone in its guard, at the frame's level");
    assert.match(frame, /try \{\n {16}updateInstances\(elapsed\);\n {12}\} catch/, "the animals' update in its own guard");
    assert.match(frame, /step = runtime\.frame\(performance\.now\(\), stamp\);\n {8}\} catch/, "the runtime's step guarded (a throw there stopped the loop for good)");
    assert.ok(frame.indexOf("raf = requestAnimationFrame(frame);") < frame.indexOf("perf.begin(startedAt);"), "the next frame asked for before any of the frame's work");
    assert.match(frame, /perf\.errors\(frameErrors\.end\(\)\);\n {8}perf\.end\(spent\);$/, "the frame's errors to the overlay at its end");
});

test("the animals: each per-animal loop of updateInstances catches one animal's throw and goes on to the next", () => {
    const update = bodyOf(scene, "    const updateInstances = (now: number) => {");
    for (const name of ["animal:schedule", "animal:models", "animal:instances"]) {
        const note = update.indexOf(`frameErrors.note("${name}", error);`);
        assert.ok(note > 0, `${name} guarded`);
        const loop = update.lastIndexOf("\n        for (", note);
        assert.match(update.slice(loop, loop + 120), /^\n {8}for \(const (entry|candidate) of [^\n]+\) \{\n {12}try \{/, `${name}: the try is the loop's whole body`);
    }
});

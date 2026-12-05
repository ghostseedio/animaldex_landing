import assert from "node:assert/strict";
import {readdirSync, readFileSync, statSync} from "node:fs";
import {join} from "node:path";
import test from "node:test";

/**
 * The owner's UI clean-up, brief item 10 (12-05): no dev text in production. The Ark's client code (the scene, steering,
 * practice, the /ark page's components) logs to the console only in development: every console.log / info / debug
 * there sits behind `process.env.NODE_ENV !== "production"` on its own line. Warnings on a real failure stay. Not
 * scanned: the development harnesses (`*-entry.ts`, `harness`), fixtures, tests, and the server page (its logs are the
 * server's).
 */
const root = new URL("../../", import.meta.url).pathname;
const DIRS = ["src/ark-scene", "src/ark-control", "src/ark-practice", "src/app/[locale]/(composited)/ark"];
const SKIP = /(\.test\.|-entry\.ts$|harness|\/fixtures\/|\/page\.tsx$)/;

function files(dir: string): string[] {
    const out: string[] = [];
    for (const name of readdirSync(dir)) {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) out.push(...files(path));
        else if (/\.(ts|tsx)$/.test(name) && !SKIP.test(path)) out.push(path);
    }
    return out;
}

test("the Ark's client code logs to the console in development only", () => {
    const loud: string[] = [];
    for (const dir of DIRS)
        for (const file of files(join(root, dir))) {
            readFileSync(file, "utf8")
                .split("\n")
                .forEach((line, i) => {
                    if (/console\.(log|info|debug)\(/.test(line) && !/NODE_ENV/.test(line) && !/^\s*(\*|\/\/)/.test(line)) loud.push(`${file.slice(root.length)}:${i + 1}`);
                });
        }
    assert.deepEqual(loud, []);
});

test("the frame profiler: ?perf=1 for that page only (never remembered, a key left from before cleared), and no five-tap corner (coordinator 70, 12-05)", () => {
    const perf = readFileSync(join(root, "src/ark-scene/runtime/perf.ts"), "utf8");
    assert.match(perf, /window\.localStorage\.removeItem\(STORAGE_KEY\)/);
    assert.doesNotMatch(perf, /localStorage\.(setItem|getItem)/);
    assert.match(perf, /\.get\("perf"\) === "1"/);
    assert.doesNotMatch(perf, /addEventListener\("pointerdown"|TAPS_WITHIN_MS|CORNER_PX/);
});

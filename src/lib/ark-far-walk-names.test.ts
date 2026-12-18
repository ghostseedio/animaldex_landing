import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import test from "node:test";

/**
 * PERF panning (2026-12-18): Next's production minifier inlines `seedRig` (`far-walk.ts`) into the scene's `rigFor`
 * (`index.ts`), taking far-walk's module-private helpers with it by name. While the helper was called `moving`, the
 * `const moving` that `rigFor` declares further down shadowed it: "Cannot access 'moving' before initialization" was
 * thrown inside `updateInstances` in most frames once far walkers were about, and each such frame was never drawn (the
 * panning lag on /ark). The names far-walk keeps to itself must never be declared in the scene's module.
 */
const root = path.resolve(__dirname, "../..");
const read = (file: string) => readFileSync(path.join(root, file), "utf8");

function privateTopLevelNames(source: string): string[] {
    const names: string[] = [];
    const pattern = /^(?:const|let|var|function|class)\s+([A-Za-z_$][\w$]*)/gm;
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(source))) names.push(match[1]);
    return names;
}

test("far-walk's module-private names are not declared anywhere in the scene module", () => {
    const farWalk = read("src/ark-scene/far-walk.ts");
    const scene = read("src/ark-scene/index.ts");
    const names = privateTopLevelNames(farWalk);
    assert.ok(names.includes("walkClipMoves"), "the helper is found by the scan");
    for (const name of names) {
        const declared = new RegExp(`\\b(?:const|let|var|function)\\s+${name.replace(/\$/g, "\\$")}\\b|[(,]\\s*${name}\\s*[:,)=]`).test(scene);
        assert.equal(declared, false, `far-walk.ts's private \`${name}\` is also declared in index.ts: the minifier's inlined copy can be shadowed`);
    }
});

test("the old colliding name is gone from far-walk", () => {
    assert.equal(/^const moving\b/m.test(read("src/ark-scene/far-walk.ts")), false);
});

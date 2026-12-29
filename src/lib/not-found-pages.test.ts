import assert from "node:assert/strict";
import {existsSync, readdirSync} from "node:fs";
import {join} from "node:path";
import test from "node:test";

/** Every folder under `folder` that holds an error screen. */
function withErrorScreen(folder: string): string[] {
    const entries = readdirSync(folder, {withFileTypes: true});
    const here = entries.some((entry) => entry.name === "error.tsx") ? [folder] : [];
    return [...here, ...entries.filter((entry) => entry.isDirectory()).flatMap((entry) => withErrorScreen(join(folder, entry.name)))];
}

test("a folder with an error screen has a not-found page beside it, or a missing page there would say that something went wrong", () => {
    const folders = withErrorScreen("src/app");

    assert.ok(folders.length > 0);
    assert.deepEqual(folders.filter((folder) => !existsSync(join(folder, "not-found.tsx"))), []);
});

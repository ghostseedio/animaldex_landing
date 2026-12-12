import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import test from "node:test";
import {HOOK_PRINCIPLES} from "@/lib/hooks/principles";

// One text, two languages: the Python flows read scripts/hooks/PRINCIPLES.md, the TS engine imports
// HOOK_PRINCIPLES. They must never drift (owner 12-12: principles to the models, never paraphrased).

test("HOOK_PRINCIPLES is scripts/hooks/PRINCIPLES.md byte for byte", () => {
    const md = readFileSync(path.join(process.cwd(), "scripts", "hooks", "PRINCIPLES.md"));
    assert.equal(Buffer.compare(Buffer.from(HOOK_PRINCIPLES, "utf8"), md), 0, "src/lib/hooks/principles.ts differs from scripts/hooks/PRINCIPLES.md: paste the .md verbatim");
});

test("the principles keep their ten numbered points and the surface rule", () => {
    for (let point = 1; point <= 10; point += 1) assert.match(HOOK_PRINCIPLES, new RegExp(`^${point}\\. \\*\\*`, "m"));
    assert.match(HOOK_PRINCIPLES, /Social: real kills and blood are allowed at nature-documentary level/);
});

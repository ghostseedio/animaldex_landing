import {test} from "node:test";
import assert from "node:assert/strict";
import {practiceAllowed, readPracticeAllowed, PRACTICE_ALLOW_KEY, type PracticeConfigReader} from "@/lib/ark-practice-gate";

// Fake ids only (the BRIEF: the real list never appears in code, tests or docs).
const ME = "00000000-0000-4000-8000-0000000000a1";
const OTHER = "00000000-0000-4000-8000-0000000000b2";

test("practice gate: matches M1: an array of strings only, an entry matching lower(trim()) of the user id", () => {
    assert.equal(practiceAllowed([ME], ME), true);
    assert.equal(practiceAllowed([OTHER, ME.toUpperCase()], ME), true, "case does not matter");
    assert.equal(practiceAllowed([`  ${ME} `], ME), true, "an entry is trimmed");
    assert.equal(practiceAllowed([ME], ` ${ME.toUpperCase()}\n`), true, "so is the user id");
    assert.equal(practiceAllowed([OTHER], ME), false);
    assert.equal(practiceAllowed([], ME), false);
    // Anything but an array of strings lists nobody: a JSON string of the list, any non-string entry.
    assert.equal(practiceAllowed(JSON.stringify([ME]), ME), false);
    assert.equal(practiceAllowed([ME, 42], ME), false, "one non-string entry: nobody");
    assert.equal(practiceAllowed([ME, null], ME), false);
    for (const value of [null, undefined, true, ME, {users: [ME]}]) assert.equal(practiceAllowed(value, ME), false, JSON.stringify(value));
    for (const user of [null, undefined, "", "   "]) assert.equal(practiceAllowed([ME, ""], user), false, String(user));
});

function fake(answer: {data: {value: unknown} | null; error: unknown} | "throw", seen: string[] = []): PracticeConfigReader {
    return {
        from: (table) => ({
            select: (columns) => ({
                eq: (column, value) => {
                    seen.push(`${table}.${columns} where ${column}=${value}`);
                    return {
                        maybeSingle: async () => {
                            if (answer === "throw") throw new Error("network");
                            return answer;
                        }
                    };
                }
            })
        })
    };
}

test("practice gate: the service read asks for the one key, and any error or missing row is a no", async () => {
    const seen: string[] = [];
    assert.equal(await readPracticeAllowed(fake({data: {value: [ME]}, error: null}, seen), ME), true);
    assert.deepEqual(seen, [`voyage_config.value where key=${PRACTICE_ALLOW_KEY}`]);
    assert.equal(await readPracticeAllowed(fake({data: {value: [ME]}, error: null}), OTHER), false);
    assert.equal(await readPracticeAllowed(fake({data: null, error: null}), ME), false);
    assert.equal(await readPracticeAllowed(fake({data: {value: [ME]}, error: {message: "denied"}}), ME), false);
    assert.equal(await readPracticeAllowed(fake("throw"), ME), false);
});

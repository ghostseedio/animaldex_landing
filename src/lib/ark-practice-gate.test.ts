import {test} from "node:test";
import assert from "node:assert/strict";
import {practiceAllowed, readPracticeAllowed, PRACTICE_ALLOW_KEY, type PracticeConfigReader} from "@/lib/ark-practice-gate";

// Fake ids only (the BRIEF: the real list never appears in code, tests or docs).
const ME = "00000000-0000-4000-8000-0000000000a1";
const OTHER = "00000000-0000-4000-8000-0000000000b2";

test("practice gate: only a user id on the allow-list passes; anything malformed is a no", () => {
    assert.equal(practiceAllowed([ME], ME), true);
    assert.equal(practiceAllowed([OTHER, ME.toUpperCase()], ME), true, "case does not matter");
    assert.equal(practiceAllowed(JSON.stringify([ME]), ME), true, "a JSON string of the list reads the same");
    assert.equal(practiceAllowed([OTHER], ME), false);
    assert.equal(practiceAllowed([], ME), false);
    for (const value of [null, undefined, true, ME, {users: [ME]}, "not json", [42, null], [`${ME} `]]) assert.equal(practiceAllowed(value, ME), false, JSON.stringify(value));
    for (const user of [null, undefined, "", "not-a-uuid"]) assert.equal(practiceAllowed([ME], user), false, String(user));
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

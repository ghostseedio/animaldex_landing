import {test} from "node:test";
import assert from "node:assert/strict";
import {forgetPracticeTrial, practiceAllowed, readPracticeAllowed, readPracticeTrial, PRACTICE_ALLOW_KEY, PRACTICE_TRIAL_KEY, PRACTICE_TRIAL_TTL_MS, type PracticeConfigReader} from "@/lib/ark-practice-gate";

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

test("SURFACES resume15: the public Try-steering switch is exactly true in voyage_config (absent, false, errors: off), kept a minute", async () => {
    const env = {};
    const seen: string[] = [];
    forgetPracticeTrial();
    assert.equal(await readPracticeTrial(fake({data: {value: true}, error: null}, seen), 1000, env), true);
    assert.deepEqual(seen, [`voyage_config.value where key=${PRACTICE_TRIAL_KEY}`]);
    // Kept for its minute: no second read, the switch's answer stands.
    assert.equal(await readPracticeTrial(fake({data: {value: false}, error: null}, seen), 1000 + PRACTICE_TRIAL_TTL_MS - 1, env), true);
    assert.equal(seen.length, 1);
    assert.equal(await readPracticeTrial(fake({data: {value: false}, error: null}), 1000 + PRACTICE_TRIAL_TTL_MS, env), false);
    for (const answer of [{data: null, error: null}, {data: {value: "true"}, error: null}, {data: {value: 1}, error: null}, {data: {value: true}, error: {message: "denied"}}, "throw"] as const) {
        forgetPracticeTrial();
        assert.equal(await readPracticeTrial(fake(answer as Parameters<typeof fake>[0]), 5000, env), false, JSON.stringify(answer));
    }
    forgetPracticeTrial();
    assert.equal(await readPracticeTrial(null, 5000, env), false, "no service client: off");
    forgetPracticeTrial();
    assert.equal(await readPracticeTrial(null, 5000, {ARK_PRACTICE_TRIAL: "1"}), true, "the dev switch");
    forgetPracticeTrial();
});

test("PC-FEEL: practice Hunt comes from what it eats (a toad, a gecko, a wren), the server's list unchanged; a filter feeder gets none", async () => {
    const {withPracticeHunt} = await import("@/ark-practice/room");
    const {buttonsOf, huntsOf} = await import("@/ark-control/behaviours");
    const {huntStyleOf} = await import("@/ark-practice/hunt");
    const {intelProfile} = await import("@/ark-scene/intelligence-profile");
    for (const slug of ["cane-toad", "tokay-gecko", "house-wren"]) {
        assert.equal(huntsOf(slug), false, `${slug}: the server's huntsOf stays as it is till live hunting stage 2`);
        const b = withPracticeHunt(slug, buttonsOf(slug));
        assert.ok(b.some((x) => x.kind === "hunt"), `${slug}: Hunt in practice`);
        assert.ok(b.length <= 6);
    }
    assert.equal(withPracticeHunt("blue-whale", buttonsOf("blue-whale")).some((x) => x.kind === "hunt"), false);
    assert.equal(huntStyleOf(intelProfile("cane-toad").hunt, {length: 0.15, canFly: false, plan: "frog"}), "ambush");
    assert.equal(huntStyleOf([], {length: 0.12, canFly: false, plan: "lizard"}), "ambush", "no hunt data, small: creeps up and strikes");
});

import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {wildProfileTroubleCode, wildProfileTroubleLine} from "@/lib/wild-profile-interview-errors";

const labels = {unavailable: "Not now.", stillRevealing: "Still working.", summaryLight: "A few more answers."};

test("a step of the interview that fails is told in words, never in a code", () => {
    // The edge functions' own sentence is in the reader's language already.
    assert.equal(wildProfileTroubleLine({code: "not_enough_personal_signal", message: " Ceritakan sedikit lagi. ", status: 400}, labels), "Ceritakan sedikit lagi.");
    assert.equal(wildProfileTroubleLine({code: "not_enough_answers", status: 400}, labels), labels.summaryLight);
    assert.equal(wildProfileTroubleLine({code: "generation_timeout", status: 504}, labels), labels.stillRevealing);
    for (const code of ["session_not_active", "missing_openai_key", "invalid_model_output", "Supabase is not configured.", undefined, null]) {
        assert.equal(wildProfileTroubleLine({code, status: 500}, labels), labels.unavailable, String(code));
    }
});

test("only a short code leaves the server; what the database said stays in its log", () => {
    assert.equal(wildProfileTroubleCode("session_not_active"), "session_not_active");
    assert.equal(wildProfileTroubleCode('new row violates row-level security policy for table "answers"'), "wild_profile_unavailable");
    assert.equal(wildProfileTroubleCode(null), "wild_profile_unavailable");
});

test("the interview shows nothing but those lines", () => {
    const screen = readFileSync("src/app/[locale]/(authenticated)/app/train/wild-profile/interview/wild-profile-interview.tsx", "utf8");
    assert.doesNotMatch(screen, /setErrorMessage\((?:latest\.generation_error(?: \?\?|\))|String\(|error\.message)/);
    assert.equal(screen.match(/error instanceof InterviewTrouble \? error\.message : troubleWords\.unavailable/g)?.length, 3);
    const route = readFileSync("src/app/api/app/wild-profile/route.ts", "utf8");
    assert.match(route, /error: wildProfileTroubleCode\(known\?\.message\), message: known\?\.said \?\? null/);
});

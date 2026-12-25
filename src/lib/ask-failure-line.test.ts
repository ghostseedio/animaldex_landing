import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {join} from "node:path";
import test from "node:test";
import {askFailureLine} from "@/lib/ask-animaldex/failure-line";

const withStatus = (status: number | undefined, message: string) => Object.assign(new Error(message), {status});

test("ask failures: the status and our own word, nothing the other side wrote", () => {
    const secret = "my dog Rex is ill, write to someone@example.com, key abc123";
    const cases: Array<[unknown, string]> = [
        [withStatus(529, `529 {"error":{"message":"${secret}"}}`), "529 busy"],
        [withStatus(429, secret), "429 busy"],
        [withStatus(401, secret), "401 not_allowed"],
        [withStatus(400, secret), "400 bad_request"],
        [withStatus(500, secret), "500 server_error"],
        [withStatus(504, secret), "504 timeout"],
        [new Error(`gemini_503: ${secret}`), "503 busy"],
        [new Error(`openai_400: ${secret}`), "400 bad_request"],
        [new Error("openai_200: empty_body"), "200 empty"],
        [new Error("claude_refusal:some_category"), "- refused"],
        [new Error("claude_truncated"), "- too_long"],
        [new Error("claude_empty:end_turn"), "- empty"],
        [withStatus(undefined, `{"type":"overloaded_error","message":"${secret}"}`), "- busy"],
        [withStatus(undefined, "Request timed out."), "- timeout"],
        [withStatus(undefined, "Request was aborted."), "- stopped"],
        [new TypeError("fetch failed"), "- no_connection"],
        [new Error(secret), "- unknown"],
        [new Error(""), "- unknown"],
        [{status: 404}, "404 bad_request"],
        [secret, "- unknown"],
        [null, "- unknown"]
    ];
    for (const [error, line] of cases) {
        assert.equal(askFailureLine(error), line);
        assert.match(askFailureLine(error), /^(\d{3}|-) [a-z_]+$/);
    }
});

test("ask failures: the chat's route writes and sends no error text", () => {
    const route = readFileSync(join(process.cwd(), "src/app/api/ask/stream/route.ts"), "utf8");
    assert.doesNotMatch(route, /error\.message|String\(error\)/);
    assert.match(route, /failures\.push\(askFailureLine\(error\)\)/);
    const logs = route.split("\n").filter((line) => /console\.(error|warn)\(/.test(line));
    assert.equal(logs.length, 5);
    for (const line of logs) assert.match(line, /^\s*(?:if \([^)]*\) )?console\.(?:error|warn)\("[^"]+"(?:, (?:askFailureLine\((?:error|\{status: graded\.status\})\)|failures\.join\(" \| "\)))?\);$/);
});

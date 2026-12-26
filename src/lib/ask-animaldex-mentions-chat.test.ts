import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {decodeMentionTargets, loadMentionTargets, mentionPromptLines, mentionsFromRequest, tokenInText} from "@/lib/ask-animaldex/ark-mentions-chat";

// @mention orders, the web chat's half: what the server reads from `mentions`, and what the animal is told.

const A = "0b6c3f1e-2d4a-4e7b-9a1c-5d6e7f8a9b0c";
const B = "11111111-1111-4111-8111-111111111111";

test("the server reads a token that is in the message and a card id, and nothing else the client says", () => {
    const read = mentionsFromRequest([
        {token: "@Duck", capture_id: A.toUpperCase(), ark_animal_id: "ignored", owner: "own"},
        {token: "@Ducky", capture_id: B},
        {token: "@Duck", capture_id: B},
        {token: "not a token", capture_id: B},
        {token: "@Fox", capture_id: "nope"}
    ], "make friends with @duck!");
    assert.deepEqual(read, [{token: "@Duck", captureId: A}]);
    assert.deepEqual(mentionsFromRequest(undefined, "x @Duck"), []);
    assert.equal(tokenInText("@Duck", "@Ducky"), false);
    assert.equal(mentionsFromRequest(Array.from({length: 9}, (_, index) => ({token: `@Animal${index}`, capture_id: `00000000-0000-4000-8000-00000000000${index}`})), Array.from({length: 9}, (_, index) => `@Animal${index}`).join(" ")).length, 3, "three at most");
});

test("the animal is told who each tag is and whether it can be reached; no ids, no usernames", () => {
    const inputs = [{token: "@Duck", captureId: A}, {token: "@KingTheLion", captureId: B}];
    const targets = decodeMentionTargets({ok: true, targets: [
        {capture_id: A, state: "here", own: false, name: "Mallard Duck", kind_name: "Mallard Duck", animal_id: "secret"},
        {capture_id: B, state: "other_island", own: true, name: "King", kind_name: "Lion"}
    ]}, inputs);
    assert.ok(targets);
    const lines = mentionPromptLines(targets).join("\n");
    assert.match(lines, /@Duck: Mallard Duck\. it is on the Ark, on your island/);
    assert.match(lines, /@KingTheLion: King, a Lion\. it lives on the other island/);
    assert.doesNotMatch(lines, /secret|animal_id|capture_id/);
    assert.deepEqual(mentionPromptLines([]), []);
    assert.equal(decodeMentionTargets({ok: false, reason: "off"}, inputs), null, "off: nothing");
});

test("an unreadable or missing read is nothing, never an error", async () => {
    const inputs = [{token: "@Duck", captureId: A}];
    assert.equal(await loadMentionTargets({rpc: async () => ({data: null, error: {message: "could not find the function"}})}, {userId: B, actorCaptureId: B, mentions: inputs}), null);
    assert.equal(await loadMentionTargets({rpc: async () => { throw new Error("down"); }}, {userId: B, actorCaptureId: B, mentions: inputs}), null);
    assert.equal(await loadMentionTargets({rpc: async () => ({data: {ok: true, targets: []}, error: null})}, {userId: B, actorCaptureId: B, mentions: []}), null);
});

test("the stream route reads mentions only where Orders are, and adds only guide lines", () => {
    const route = readFileSync("src/app/api/ask/stream/route.ts", "utf8");
    assert.match(route, /const mentionInputs = ordersGate && question \? mentionsFromRequest\(body\.mentions, question\) : \[\];/);
    assert.match(route, /\.\.\.showcaseLines, \.\.\.chartLines, \.\.\.aroundLines, \.\.\.mentionLines, \.\.\.\(help\.advice \? helpAdviceLines\(.+\) : \[\]\), \.\.\.arkOnlyGuide, \.\.\.safetyLines\]/);
});

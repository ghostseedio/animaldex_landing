import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {arkGatheringRequestBody} from "@/lib/ask-animaldex/ark-gathering-proxy";
import {arkTalkRequestBody} from "@/lib/ask-animaldex/ark-talk-proxy";
import {chatsClosed, CLOSED_FIELDS, closedReply, withoutClosedTurns} from "@/lib/ask-animaldex/closed-chats";

type Answer = {data: unknown; error: {message?: string; code?: string} | null};
const READER = "a0000000-0000-4000-8000-000000000001";

test("asks the database for this reader, with the page's clock and country", async () => {
    const asked: Record<string, unknown>[] = [];
    const client = (answer: Answer) => ({rpc: (fn: string, args: Record<string, unknown>) => (asked.push({fn, ...args}), Promise.resolve(answer))});
    const where = {clock: 120, country: "de"};
    assert.equal(await chatsClosed(client({data: true, error: null}), READER, where), true);
    for (const data of [false, null, undefined, "true", {}, []]) assert.equal(await chatsClosed(client({data, error: null}), READER, where), false);
    const warn = console.warn;
    const warned: unknown[] = [];
    console.warn = (...words: unknown[]) => warned.push(words);
    try {
        for (const code of ["PGRST202", "42883"]) assert.equal(await chatsClosed(client({data: true, error: {code}}), READER, where), false);
        assert.equal(warned.length, 0);
        assert.equal(await chatsClosed(client({data: true, error: {code: "57014"}}), READER, where), false);
        assert.equal(await chatsClosed({rpc: () => Promise.reject(new Error("gone"))}, READER, where), false);
        assert.equal(warned.length, 2);
    } finally {
        console.warn = warn;
    }
    asked.length = 0;
    await chatsClosed(client({data: false, error: null}), null, {clock: null, country: "XX"});
    await chatsClosed(client({data: false, error: null}), READER, where);
    assert.deepEqual(asked, [
        {fn: "new_york_closed_v1", p_user: null, p_clock: null, p_country: null},
        {fn: "new_york_closed_v1", p_user: READER, p_clock: 120, p_country: "DE"}
    ]);
});

test("one plain sentence in the site's language, and the page offers nothing under it", () => {
    assert.equal(closedReply("English"), "Animal chats are closed in your area for now because of a new law in New York.");
    assert.match(closedReply("Indonesian"), /^Obrolan dengan hewan ditutup/);
    for (const other of ["Klingon", "", null, undefined]) assert.equal(closedReply(other), closedReply("English"));
    for (const language of ["English", "Indonesian"]) assert.ok(!/[\n*_`[\]<>#]/.test(closedReply(language)));
    assert.equal(CLOSED_FIELDS.turn_kind, "crisis");
    const hook = readFileSync("src/components/ask-animaldex/use-ask-thread.ts", "utf8");
    for (const frame of ["event", "whole"]) assert.ok(hook.includes(`emergency = ${frame}.turn_kind === "crisis";`), frame);
    assert.equal(hook.split("const offers = emergency ? [] : offersFor(").length, 3);
});

test("the animal never hears that it said it: the sentence and the message under it are left out of the conversation", () => {
    const hello = {role: "user", content: "Hi"};
    const back = {role: "assistant", content: "Hi there."};
    const asked = {role: "user", content: "How was your day?"};
    const closed = (language: string) => ({role: "assistant", content: ` ${closedReply(language)}\n`});
    assert.deepEqual(withoutClosedTurns([hello, back, asked, closed("English"), asked, closed("Indonesian")]), [hello, back]);
    assert.deepEqual(withoutClosedTurns([closed("English"), hello, back]), [hello, back]);
    // A person quoting it, or an animal's own words around it, stays.
    const quoted = [{role: "user", content: closedReply("English")}, {role: "assistant", content: `${closedReply("English")} So I sleep.`}, null];
    assert.deepEqual(withoutClosedTurns(quoted), quoted);
    assert.equal(withoutClosedTurns(undefined), undefined);
});

test("the chat route: an emergency first, then the sentence, before the limit and the sleeping animal, and the message goes back", () => {
    const route = readFileSync("src/app/api/ask/stream/route.ts", "utf8");
    const at = (words: string) => {
        assert.equal(route.split(words).length, 2, words);
        return route.indexOf(words);
    };
    const block = route.slice(at("if (await closedPending) {"), at("if (crisisRead) return await crisisResponse(await crisisFor());"));
    assert.ok(at("return askJson(ageRestrictedBody(askLanguageName(body.locale)), 403);") < at("if (await closedPending) {"));
    assert.ok(at("if (await closedPending) {") < at("if (rate && !rate.allowed) {"));
    assert.ok(at("if (rate && !rate.allowed) {") < at("if (sleepBlock) {"));
    const order = ["return await crisisResponse(crisis);", "await refund();", "return fixedResponse(closedReply("].map((words) => block.indexOf(words));
    assert.ok(order[0] > 0 && order[0] < order[1] && order[1] < order[2], String(order));
    // On a call the message is read for an emergency too, which an open call leaves to its prompt.
    assert.ok(block.includes("body.call === true && !safety.on.has(\"safety_crisis_everywhere\") ? askForCrisis(safety) : crisisPending"));
});

test("a gathering, a visit and a debate say the reader's clock to the server that answers them", () => {
    const turn = {
        action: "start" as const, kind: "gather" as const, animalId: "x", captureId: null, animalIds: [], question: "", languageName: "English",
        requestId: null, payWithCredits: false, countryCode: "DE"
    };
    assert.equal((arkGatheringRequestBody({...turn, utcOffsetMinutes: 0}).ark_gathering as Record<string, unknown>).utc_offset_minutes, 0);
    assert.ok(!("utc_offset_minutes" in arkGatheringRequestBody({...turn, utcOffsetMinutes: null}).ark_gathering));
    const visit = {animalId: "x", speciesProfileId: null, question: "Hi", history: [], languageName: null, requestId: null, payWithCredits: false, countryCode: null};
    assert.equal((arkTalkRequestBody({...visit, utcOffsetMinutes: 120}).animal_power_query as Record<string, unknown>).utc_offset_minutes, 120);
    assert.ok(!("utc_offset_minutes" in arkTalkRequestBody(visit).animal_power_query));
    const debate = readFileSync("src/app/api/ask/debate/route.ts", "utf8");
    assert.ok(debate.includes("utc_offset_minutes: resolveUtcOffset(body.utc_offset_minutes)"));
    assert.ok(readFileSync("src/components/debates/debate-thread.tsx", "utf8").includes("utc_offset_minutes: -new Date().getTimezoneOffset()"));
    assert.ok(readFileSync("src/components/ark/ark-gathering-sheet.tsx", "utf8").includes("utc_offset_minutes: -new Date().getTimezoneOffset()"));
});

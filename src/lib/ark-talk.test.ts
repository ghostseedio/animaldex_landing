import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import {
    arkTalkCard,
    arkTalkHeaderLine,
    arkTalkOpeners,
    arkTalkThreadRows,
    arkTalkWords,
    decodeArkTalkOpen,
    decodeArkTalkSettings
} from "@/lib/ark-talk";
import {forwardArkTalkTurn, type ArkTalkTurn} from "@/lib/ask-animaldex/ark-talk-proxy";
import {askCreditOverflow, askOverflowShort} from "@/lib/ask-animaldex/overflow";
import {askReplyReport} from "@/lib/ask-animaldex/report";
import {normalizeServerChatRows} from "@/lib/ask-animaldex/chat-sync";

// Shapes frozen by the server lane (ark-talk-others/fixtures), copied here so CI reads them.
const ANIMAL = "11111111-1111-4111-8111-111111111111";
const SPECIES = "22222222-2222-4222-8222-222222222222";
const HEADER = {
    animal_id: ANIMAL, species_profile_id: SPECIES, species_name: "Red Fox", kind_name: "Red Fox", model_slug: "red-fox",
    island: "wild", zone_label: "The woodland", life_stage: "adult", ark_days: 41, born_on_ark: false
};
const english = JSON.parse(fs.readFileSync("src/data/locales/en.json", "utf8")).askAnimalDex.arkTalk;
const words = arkTalkWords(english, english);

test("open: can talk, with its header line and openers in the reader's words", () => {
    const open = decodeArkTalkOpen({can_talk: true, ...HEADER, opener_keys: ["ate_today", "lives_near", "close_call", "your_day"]})!;
    assert.equal(open.canTalk, true);
    assert.equal(open.reason, null);
    assert.equal(open.name, "Red Fox");
    assert.equal(arkTalkHeaderLine(open, words), "The woodland · adult · 41 Ark days aboard");
    assert.deepEqual(arkTalkOpeners(open, words), ["What did you eat today?", "Who lives near you?", "Any close calls lately?", "What is your day like?"]);
});

test("open: the other names the apps' contract used are read too", () => {
    const open = decodeArkTalkOpen({can_talk: true, animal_id: ANIMAL, name: "Red Fox", zone: "The woodland", days_aboard: 1, openers: ["Hi?"]})!;
    assert.equal(arkTalkHeaderLine(open, words), "The woodland · 1 Ark day aboard");
    assert.deepEqual(arkTalkOpeners(open, words), ["Hi?"]);
    assert.equal(decodeArkTalkOpen({can_talk: true}), null);
    assert.equal(decodeArkTalkOpen(null), null);
});

test("an animal that is not talking gets a calm card, never an error", () => {
    const card = (reason: string, extra: Record<string, unknown> = {}) => {
        const open = decodeArkTalkOpen({can_talk: false, reason, ...HEADER, ...extra})!;
        return arkTalkCard(open.reason!, words, {name: open.name, hasSpeciesChat: true, backInHours: open.backInHours});
    };
    for (const reason of ["off", "owner_off", "blocked", "restricted", "something_new"]) {
        assert.deepEqual(card(reason), {text: "This animal isn’t talking right now.", action: {kind: "species", label: "Talk to a Red Fox instead"}}, reason);
    }
    assert.equal(card("resting", {back_in_hours: 6})!.text, "Resting away from the Ark, back in about 6 hours.");
    assert.equal(card("not_alive")!.text, "This animal has left the Ark.");
    assert.equal(card("budget")!.text, "The animals are resting. Back tomorrow.");
    assert.equal(card("budget")!.action, null);
    assert.deepEqual(card("sign_in_required"), {text: "Sign in to talk to this Red Fox.", action: {kind: "signin", label: "Sign in"}});
    // Your own animal opens your own chat.
    assert.equal(card("mine"), null);
});

test("thread and settings decode as the database answers them", () => {
    const rows = normalizeServerChatRows(arkTalkThreadRows({messages: [
        {id: "66666666-6666-4666-8666-666666666661", role: "user", body: "Hi fox!", client_message_id: "44444444-4444-4444-8444-444444444444", reply_to: null, created_at: "2026-12-13T10:00:00Z"},
        {id: "66666666-6666-4666-8666-666666666662", role: "assistant", body: "Dusk.", client_message_id: null, reply_to: "66666666-6666-4666-8666-666666666661", created_at: "2026-12-13T10:00:04Z"}
    ]}));
    assert.deepEqual(rows.map((row) => row.role), ["user", "assistant"]);
    assert.deepEqual(arkTalkThreadRows(null), []);
    assert.deepEqual(decodeArkTalkSettings({enabled: true, digest_enabled: false, closed_capture_ids: ["33333333-3333-4333-8333-333333333333", "x"]}), {
        enabled: true, digestEnabled: false, closedCaptureIds: ["33333333-3333-4333-8333-333333333333"]
    });
    assert.equal(decodeArkTalkSettings({}), null);
});

const TURN: ArkTalkTurn = {
    animalId: ANIMAL, speciesProfileId: SPECIES, question: "Hi fox!", history: [], languageName: "English",
    requestId: "44444444-4444-4444-8444-444444444444", payWithCredits: false, countryCode: "GB"
};

function upstream(response: Response) {
    const sent: Array<{url: string; init: RequestInit}> = [];
    return {
        sent,
        options: {
            url: "https://db.example", apiKey: "public-key", token: "reader-token",
            now: () => Date.parse("2026-12-13T23:00:00Z"),
            fetch: (async (url: string, init: RequestInit) => {
                sent.push({url, init});
                return response;
            }) as unknown as typeof fetch
        }
    };
}

const jsonReply = (body: unknown, status = 200) => new Response(JSON.stringify(body), {status, headers: {"Content-Type": "application/json"}});

test("a visitor turn goes to the chat function with the reader's own token, and its stream comes back untouched", async () => {
    const stream = 'data: {"delta": "Dusk. "}\n\ndata: {"done": true, "follow_up_prompts": [], "remaining": 29, "limit": 30}\n\n';
    const stub = upstream(new Response(stream, {headers: {"Content-Type": "text/event-stream"}}));
    const response = await forwardArkTalkTurn(TURN, stub.options);
    assert.equal(response.status, 200);
    assert.match(response.headers.get("content-type")!, /text\/event-stream/);
    assert.equal(await response.text(), stream);
    assert.equal(stub.sent[0].url, "https://db.example/functions/v1/generate-applied-insight");
    assert.equal((stub.sent[0].init.headers as Record<string, string>).Authorization, "Bearer reader-token");
    assert.deepEqual(JSON.parse(stub.sent[0].init.body as string), {
        mode: "animal_power_query",
        ark_animal_id: ANIMAL,
        animal_power_query: {
            species_profile_id: SPECIES, user_question: "Hi fox!", conversation_history: [], language_name: "English",
            request_id: "44444444-4444-4444-8444-444444444444", country_code: "GB", surface: "web", stream: true,
            generate: true, pay_with_credits: false
        }
    });
});

test("out of messages answers as the web's own 429, with the Credits offer as the database sent it", async () => {
    const overflow = {available: true, cost: 1, balance: 12, messages_per_credit: 2, is_pro: false};
    const response = await forwardArkTalkTurn(TURN, upstream(jsonReply({
        ok: true, result: null, reason: "daily_limit_reached",
        allowance: {remaining: 0, limit: 30, is_pro: false, resets_at: "2026-12-14T00:00:00Z"}, credit_overflow: overflow
    })).options);
    assert.equal(response.status, 429);
    assert.deepEqual(await response.json(), {
        error: "limit_reached", reason: "daily_limit_reached", remaining: 0, limit: 30, retryAfterSeconds: 3600,
        resetsAt: "2026-12-14T00:00:00Z", signedIn: true, isPro: false, creditOverflow: overflow
    });
});

test("a sleeping animal answers as asleep with when it wakes, never as a failure", async () => {
    const response = await forwardArkTalkTurn(TURN, upstream(jsonReply({error: "animal_asleep", reason: "asleep", wakes_at: "2026-12-14T05:40:00Z", wakes_in_minutes: 400, extra: "dropped"}, 409)).options);
    assert.equal(response.status, 409);
    assert.deepEqual(await response.json(), {error: "animal_asleep", reason: "asleep", wakes_at: "2026-12-14T05:40:00Z", wakes_in_minutes: 400});
    const dormant = await forwardArkTalkTurn(TURN, upstream(jsonReply({error: "animal_asleep", reason: "dormant", wakes_at: null, wakes_in_minutes: null}, 409)).options);
    assert.deepEqual(await dormant.json(), {error: "animal_asleep", reason: "dormant", wakes_at: null, wakes_in_minutes: null});
    // Any other 409 is still a failure.
    assert.equal((await forwardArkTalkTurn(TURN, upstream(jsonReply({error: "something_else"}, 409)).options)).status, 502);
});

test("a refusal, the age gate and a failure each answer as themselves", async () => {
    for (const reason of ["not_here", "not_now", "cooling_down", "retry"]) {
        const response = await forwardArkTalkTurn(TURN, upstream(jsonReply({ok: true, result: null, reason})).options);
        assert.equal(response.status, 409);
        assert.deepEqual(await response.json(), {error: "ark_talk_unavailable", reason});
    }
    const age = await forwardArkTalkTurn(TURN, upstream(jsonReply({error: "age_restricted", code: "age_restricted", message: "13 and up"}, 403)).options);
    assert.equal(age.status, 403);
    assert.equal((await age.json()).error, "age_restricted");
    assert.equal((await forwardArkTalkTurn(TURN, upstream(jsonReply({error: "boom"}, 500)).options)).status, 502);
    assert.equal((await forwardArkTalkTurn(TURN, upstream(jsonReply({}, 401)).options)).status, 401);
});

test("a reply that comes in one piece is framed as the chat reads it", async () => {
    const response = await forwardArkTalkTurn(TURN, upstream(jsonReply({
        ok: true, result: {applied_insight: "Dusk.", follow_up_prompts: ["Again?"]}, remaining: 29, limit: 30
    })).options);
    const frames = (await response.text()).trim().split("\n\n").map((frame) => JSON.parse(frame.slice(6)));
    assert.deepEqual(frames, [{delta: "Dusk."}, {remaining: 29, limit: 30, done: true, follow_up_prompts: ["Again?"]}]);
});

test("the Credits offer is passed on with exactly the keys the database sent", () => {
    const today = {available: false, cost: 1, balance: 0};
    assert.deepEqual(askCreditOverflow(today), today);
    assert.equal(JSON.stringify(askCreditOverflow(today)), JSON.stringify(today));
    assert.equal(askCreditOverflow(null), null);
    assert.equal(askOverflowShort(askCreditOverflow(today)), false);
    assert.equal(askOverflowShort(askCreditOverflow({...today, eligible: true})), true);
    assert.equal(askOverflowShort(askCreditOverflow({...today, requires_pro: false})), true);
    assert.equal(askOverflowShort(askCreditOverflow({...today, eligible: false, requires_pro: false})), false);
});

test("a reported visitor reply is filed against the animal, with no card and no owner", () => {
    assert.deepEqual(askReplyReport({choice: "Offensive or harmful", animalName: "Red Fox", replyText: "Hi", captureId: SPECIES, arkAnimalId: ANIMAL}), {
        contentId: ANIMAL, reason: "animal_reply:ark_talk:Offensive or harmful", snapshot: "Red Fox: Hi"
    });
    assert.equal(askReplyReport({choice: "Something else", animalName: "Red Fox", replyText: "Hi", captureId: null}).reason, "animal_reply: Something else");
});

test("chats that name no Ark animal go the way they always did", () => {
    const route = fs.readFileSync("src/app/api/ask/stream/route.ts", "utf8");
    // One early branch, taken only when the body names an Ark animal.
    assert.ok(route.includes("if (body.ark_animal_id !== undefined) return arkTalkTurn(request, body);"));
    assert.equal(route.match(/arkTalkTurn\(/g)!.length, 1);
    // The one new field of a reply is for Pro past the day's window, which the database has to say.
    assert.ok(route.includes("...(rate?.isPro && rate.deepPro === false ? {everyday_model: true} : {}),"));
    const speech = fs.readFileSync("src/app/api/ask/speech/route.ts", "utf8");
    assert.ok(speech.includes("body.payWithCredits === true && uuid(body.requestId) ?"));
});

test("every switch is checked on the server before anything Ark talk answers", () => {
    for (const file of ["talk/open", "talk/thread", "talk/settings"]) {
        const route = fs.readFileSync(`src/app/api/ark/${file}/route.ts`, "utf8");
        assert.ok(route.includes("arkTalkOn("), file);
    }
    for (const file of ["dialogues", "dialogues/[id]", "dialogues/[id]/voice"]) {
        const route = fs.readFileSync(`src/app/api/ark/${file}/route.ts`, "utf8");
        assert.ok(route.includes("arkSwitchOn("), file);
    }
    assert.match(fs.readFileSync("src/data/ark-talk.ts", "utf8"), /if \(!\(await arkTalkOn\(\)\)\) return arkTalkUnavailable\("off"\);/);
});

test("a listed tester is asked for with their own session, and signed out nothing more is read", () => {
    const data = fs.readFileSync("src/data/ark-talk.ts", "utf8");
    const on = data.slice(data.indexOf("export async function arkTalkOn"), data.indexOf("export async function arkTalkWordsFor"));
    assert.ok(on.includes("arkSwitchOn(ARK_TALK_FLAG)"), "the public switch first");
    assert.ok(on.includes("if (!who) return false;"), "signed out stops at the switch");
    assert.ok(on.includes('arkTalkRpc(who.client, "app_feature_flags_v1"'), "the reader's own client, not the shared read");
    const access = fs.readFileSync("src/components/ark/ark-talk-access.ts", "utf8");
    assert.ok(access.includes("if (on || !requestHasSupabaseAuthCookie(document.cookie)) return on;"));
    assert.ok(access.includes('cache: "no-store"'));
});

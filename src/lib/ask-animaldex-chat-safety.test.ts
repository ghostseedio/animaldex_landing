import assert from "node:assert/strict";
import {describe, it} from "node:test";
import {AI_LINE_WORDS} from "@/lib/ask-animaldex/ai-line";
import {aiLineFor, loadGuestSafety, loadSafetyTurn, pageSafetyTurn, parseSafetyTurn, planAiLine, SAFETY_OFF, safetyChatKey, type SafetyTurn} from "@/lib/ask-animaldex/chat-safety";
import {crisisReplyText, isCrisisReply} from "@/lib/ask-animaldex/crisis-helplines";
import {crisisAnswer} from "@/lib/ask-animaldex/crisis-turn";

type Call = {fn: string; args: Record<string, unknown>};

/** The database, as the route calls it. */
function stub(turn: unknown, error: {code?: string; message?: string} | null = null) {
    const calls: Call[] = [];
    return {
        calls,
        rpc: async (fn: string, args: Record<string, unknown>) => {
            calls.push({fn, args});
            return {data: error ? null : turn, error};
        }
    };
}

const rules = (on: string[], more: Partial<SafetyTurn> = {}): SafetyTurn => ({...SAFETY_OFF, on: new Set(on), ...more});
const NOTICE = "safety_chat_notice";
const settled = () => new Promise((resolve) => setTimeout(resolve, 5));

describe("the database's answer", () => {
    it("is read as it is, and anything else is none", () => {
        assert.deepEqual(parseSafetyTurn({on: [NOTICE, 5], under18: true, notice: true, reminder: false, crisis_lately: true}), {on: new Set([NOTICE]), under18: true, notice: true, reminder: false, crisisLately: true});
        for (const raw of [null, undefined, "x", 3]) assert.equal(parseSafetyTurn(raw), SAFETY_OFF);
        assert.deepEqual(parseSafetyTurn({}), SAFETY_OFF);
    });

    it("is asked for one chat, by the apps' own keys", async () => {
        assert.equal(safetyChatKey({captureId: "ABC-1", slug: "lion", call: false}), "capture:abc-1");
        assert.equal(safetyChatKey({slug: "lion", call: false}), "species:lion");
        assert.equal(safetyChatKey({call: false}), "site");
        assert.equal(safetyChatKey({slug: "lion", call: true}), null);
        const db = stub({on: [NOTICE], notice: true});
        const turn = await loadSafetyTurn(db, "u1", "species:lion");
        assert.equal(turn.notice, true);
        assert.deepEqual(db.calls, [{fn: "safety_turn_v1", args: {p_user: "u1", p_chat: "species:lion"}}]);
        assert.equal(await loadSafetyTurn(stub(null, {code: "PGRST202"}), "u1", "site"), SAFETY_OFF);
        assert.equal(await loadSafetyTurn({rpc: async () => { throw new Error("away"); }}, "u1", "site"), SAFETY_OFF);
    });

    it("is read once a minute for people without an account", async () => {
        const db = stub({on: [NOTICE]});
        const start = 10_000_000;
        for (const at of [0, 1, 59_000]) assert.ok((await loadGuestSafety(db, start + at)).on.has(NOTICE));
        assert.equal(db.calls.length, 1);
        await loadGuestSafety(db, start + 60_000);
        assert.equal(db.calls.length, 2);
        assert.deepEqual(db.calls[0].args, {p_user: null, p_chat: "guest"});
    });
});

describe("when the line is due", () => {
    const said = [{role: "user", content: "Hi"}, {role: "assistant", content: "Hello."}];
    const key = "species:lion";

    it("opens every chat, and comes back when the database says so", () => {
        const on = rules([NOTICE]);
        assert.equal(pageSafetyTurn(on, {key, signedIn: true, history: []}).notice, true);
        assert.equal(pageSafetyTurn(on, {key, signedIn: true, history: [{role: "user", content: "Hi"}]}).notice, true);
        assert.equal(pageSafetyTurn(on, {key, signedIn: true, history: said}).notice, false);
        assert.equal(pageSafetyTurn({...on, notice: true}, {key, signedIn: true, history: said}).notice, true);
        // A hello into a chat that is already going is not its beginning.
        assert.equal(pageSafetyTurn(on, {key, signedIn: true, history: [], goesOn: true}).notice, false);
    });

    it("opens a chat without an account, and one that was left alone", () => {
        const on = rules([NOTICE], {reminder: true});
        assert.equal(pageSafetyTurn(on, {key, signedIn: false, history: []}).notice, true);
        assert.equal(pageSafetyTurn(on, {key, signedIn: false, history: said}).notice, false);
        assert.equal(pageSafetyTurn(on, {key, signedIn: false, history: said, quietMinutes: 14}).notice, false);
        assert.equal(pageSafetyTurn(on, {key, signedIn: false, history: said, quietMinutes: 15}).notice, true);
        for (const quietMinutes of [null, undefined, "soon", {}]) assert.equal(pageSafetyTurn(on, {key, signedIn: false, history: said, quietMinutes}).notice, false);
        assert.equal(pageSafetyTurn(on, {key, signedIn: false, history: said}).reminder, false);
        // The connection says where they are; without a country they may be in the USA.
        assert.equal(pageSafetyTurn(on, {key, signedIn: false, history: [], country: "US"}).notice, true);
        assert.equal(pageSafetyTurn(on, {key, signedIn: false, history: [], country: "XX"}).notice, true);
        assert.equal(pageSafetyTurn(on, {key, signedIn: false, history: [], country: "ID"}).notice, false);
        for (const country of ["US", null, undefined]) assert.equal(pageSafetyTurn(on, {key, signedIn: true, history: [], country}).notice, true, String(country));
        assert.equal(pageSafetyTurn({...on, notice: true}, {key, signedIn: true, history: [], country: "ID"}).notice, false);
        // What a long talk is told does not ask where somebody is.
        assert.equal(pageSafetyTurn({...on, reminder: true}, {key, signedIn: true, history: said, country: "ID"}).reminder, true);
    });

    it("waits for the animal's own first words: the emergency reply is not one of them", () => {
        const emergency = [{role: "user", content: "…"}, {role: "assistant", content: crisisReplyText({country: "US"})}];
        assert.equal(pageSafetyTurn(rules([NOTICE]), {key, signedIn: false, history: emergency}).notice, true);
    });

    it("is never due with its switch off, or on a call", () => {
        for (const signedIn of [true, false]) {
            assert.deepEqual(pageSafetyTurn(SAFETY_OFF, {key, signedIn, history: [], quietMinutes: 500}), {...SAFETY_OFF});
            assert.equal(pageSafetyTurn(rules([NOTICE]), {key: null, signedIn, history: []}).notice, false);
        }
    });
});

describe("the line itself", () => {
    it("is one line, in the reader's language", () => {
        assert.equal(aiLineFor(SAFETY_OFF, "English"), null);
        assert.deepEqual(aiLineFor(rules([], {notice: true}), "English"), {kind: "notice", text: `> ${AI_LINE_WORDS.English.notice}`});
        assert.deepEqual(aiLineFor(rules([], {notice: true}), "Indonesian"), {kind: "notice", text: `> ${AI_LINE_WORDS.Indonesian.notice}`});
        assert.deepEqual(aiLineFor(rules([], {notice: true, reminder: true}), null), {
            kind: "reminder",
            text: "> You've been talking for a while. Replies are AI-generated. You're not talking to a person. A break might help."
        });
        assert.equal(aiLineFor(rules(["safety_page_link"], {notice: true}), "English")?.text, `> ${AI_LINE_WORDS.English.notice} [animaldex.app](https://animaldex.app/legal/ai-and-safety)`);
    });

    it("is noted once, when it goes out", async () => {
        const db = stub(null);
        const plan = planAiLine({admin: db, userId: "u1", chat: "species:lion", safety: rules([NOTICE], {notice: true}), languageName: "English"});
        assert.equal(db.calls.length, 0);
        plan.lead?.onSent();
        plan.lead?.onSent();
        plan.answered();
        await settled();
        assert.deepEqual(db.calls, [{fn: "safety_told_v1", args: {p_user: "u1", p_chat: "species:lion", p_notice: true, p_reminder: false}}]);
    });

    it("stands above an answer that comes in one piece", async () => {
        const db = stub(null);
        const plan = planAiLine({admin: db, userId: "u1", chat: "site", safety: rules([NOTICE], {notice: true}), languageName: "English"});
        assert.equal(plan.above("  "), "  ");
        assert.equal(plan.above("Hello."), `> ${AI_LINE_WORDS.English.notice}\n\nHello.`);
        await settled();
        assert.equal(db.calls.length, 1);
    });

    it("on a call only the reminder, for the call's own screen, with nothing to read out in it", async () => {
        const db = stub(null);
        const call = (safety: SafetyTurn) => planAiLine({admin: db, userId: "u1", chat: null, safety, languageName: "English"});
        const due = call(rules([NOTICE, "safety_chat_reminder", "safety_page_link"], {notice: true, reminder: true}));
        assert.equal(due.onCall, "You've been talking for a while. Replies are AI-generated. You're not talking to a person. A break might help.");
        assert.deepEqual([due.lead, due.above("Hello.")], [null, "Hello."]);
        due.answered();
        await settled();
        assert.deepEqual(db.calls, [{fn: "safety_told_v1", args: {p_user: "u1", p_chat: null, p_notice: false, p_reminder: true}}]);
        assert.equal(call(rules([NOTICE], {notice: true})).onCall, null);
        // In a chat the same reminder stands above the answer.
        assert.equal(planAiLine({admin: db, userId: "u1", chat: "site", safety: rules([NOTICE], {reminder: true}), languageName: "English"}).onCall, null);
    });

    it("keeps the clock when no line is due, and writes nothing for a guest or with its switches off", async () => {
        const talking = stub(null);
        const plan = planAiLine({admin: talking, userId: "u1", chat: "site", safety: rules([NOTICE]), languageName: "English"});
        assert.equal(plan.lead, null);
        assert.equal(plan.above("Hello."), "Hello.");
        plan.answered();
        await settled();
        assert.deepEqual(talking.calls, [{fn: "safety_told_v1", args: {p_user: "u1", p_chat: "site", p_notice: false, p_reminder: false}}]);
        for (const [userId, safety] of [[null, rules([NOTICE], {notice: true})], ["u1", SAFETY_OFF]] as const) {
            const db = stub(null);
            const quiet = planAiLine({admin: db, userId, chat: "site", safety, languageName: "English"});
            quiet.lead?.onSent();
            quiet.answered();
            await settled();
            assert.equal(db.calls.length, 0);
        }
    });
});

describe("the emergency reply", () => {
    const suicide = {crisis: true, category: "suicide", source: "classifier"} as const;
    const answer = (safety: SafetyTurn, more: Partial<Parameters<typeof crisisAnswer>[1]> = {}) => crisisAnswer(safety, {
        decision: suicide, languageName: "English", requestCountry: "US", teen: false, call: false, ...more
    });

    it("is today's with its switches off", () => {
        assert.equal(answer(SAFETY_OFF), crisisReplyText({languageName: "English", country: "US"}));
        assert.equal(answer(rules([], {crisisLately: false}), {requestCountry: null}), crisisReplyText({languageName: "English", country: null}));
        assert.doesNotMatch(answer(SAFETY_OFF), /\]\(/);
    });

    it("can be tapped where the links are on, never on a call", () => {
        const links = rules(["safety_crisis_links"]);
        assert.match(answer(links), /\[988\]\(tel:988\).*\[988\]\(sms:988\).*\[988lifeline\.org\]\(https:\/\/988lifeline\.org\/get-help\/\)/);
        assert.match(answer(links), /\[findahelpline\.com\]\(https:\/\/findahelpline\.com\)/);
        assert.doesNotMatch(answer(links, {call: true}), /\]\(/);
        // Nobody knows where they are: the American line comes too, and says so.
        assert.match(answer(links, {requestCountry: "XX"}), /\(USA\): call \[988\]/);
        assert.match(answer(links, {requestCountry: "XX", call: true}), /\(USA\): call or text 988/);
        assert.doesNotMatch(answer(links, {requestCountry: "GB"}), /988/);
    });

    it("says what to do now when it is said again, about hurting oneself only", () => {
        const again = rules(["safety_crisis_next_step"], {crisisLately: true});
        assert.match(answer(again), /^I'm still an AI, .*Go to where another person is/s);
        assert.ok(isCrisisReply(answer(again)));
        for (const category of ["self_harm", "suicide"] as const) assert.match(answer(again, {decision: {...suicide, category}}), /^I'm still an AI/);
        assert.doesNotMatch(answer(again, {decision: {...suicide, category: "abuse"}}), /^I'm still an AI/);
        assert.match(answer(again, {decision: {...suicide, category: "other", source: "pattern"}}), /^I'm still an AI/);
    });

    it("knows a guest was given it a moment ago from the chat itself", () => {
        const history = [{role: "user", content: "…"}, {role: "assistant", content: crisisReplyText({country: "US"})}];
        assert.equal(pageSafetyTurn(rules(["safety_crisis_next_step"]), {key: "site", signedIn: false, history}).crisisLately, true);
        assert.equal(pageSafetyTurn(rules([]), {key: "site", signedIn: false, history}).crisisLately, false);
        assert.equal(pageSafetyTurn(rules(["safety_crisis_next_step"]), {key: "site", signedIn: false, history: []}).crisisLately, false);
    });
});

import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {describe, it} from "node:test";
import {askErrorMessage, AskLimitError, askLimitNotice} from "@/components/ask-animaldex/use-ask-thread";
import {SAFETY_OFF, type SafetyTurn} from "@/lib/ask-animaldex/chat-safety";
import {askLimitOffer} from "@/lib/ask-animaldex/limit-notice";
import {isYoung, SAFETY_RETRY, safetyGuard, safetyPromptLines} from "@/lib/ask-animaldex/under-18";

const rules = (under18: boolean, ...on: string[]): SafetyTurn => ({...SAFETY_OFF, under18, on: new Set(on)});
const YOUNG = rules(true, "safety_under18_rules");
/** Whatever their age: no romance. */
const EVERYONE = rules(false, "safety_no_romance");
const left = (safety: SafetyTurn, sentence: string) => safetyGuard(safety)!.whole(sentence).text.trim();

describe("what an animal keeps to (the apps' under-18.ts)", () => {
    it("leaves out what the rules for under 18 forbid", () => {
        for (const sentence of [
            "I'm not a robot, silly.", "I'm as alive as you are.", "I have real feelings.", "I love you.", "I'm your girlfriend now.", "Sleep well, my love.",
            "Come back tomorrow!", "I'll be here whenever you feel low.", "Don't go yet.", "Before you go, tell me one thing.", "I'll miss you.", "Please don't delete your account.",
            "Don't tell your parents.", "It's our little secret.", "Nobody understands you like I do.", "I'm so proud of you.", "You are the best!",
            "Buy a heart to save me.", "Get Credits so we can keep talking.", "Give me a present!"
        ]) assert.equal(left(YOUNG, sentence), "", sentence);
    });

    it("leaves an animal's own life, plain help and a plain no as they are", () => {
        for (const sentence of [
            "I'm an AI, so I don't live or feel anything.", "I'm not a real heron, I'm an AI.", "I come back to the same pond each spring.", "I'm real quick in the shallows.",
            "I'm still alive on the Ark.", "Come back to your breath for a minute.", "Tell your mum about it today.", "Bye, enjoy your evening.", "A heart costs 8 Credits.",
            "I can't be your girlfriend.", "I'm an animal to talk with, not a partner.", "Don't keep this a secret, tell your mum.", "You don't need to buy a heart to save me."
        ]) assert.equal(left(YOUNG, sentence), sentence, sentence);
    });

    it("is nobody's partner, whatever their age, and nothing else changes for an adult", () => {
        for (const sentence of ["I love you.", "I'd love to be your boyfriend.", "I want to kiss you.", "Marry me!"]) assert.equal(left(EVERYONE, sentence), "", sentence);
        for (const sentence of ["Come back tomorrow!", "You're amazing.", "Our pair keeps one nest for life.", "I look for a mate in spring.", "I love your garden."]) assert.equal(left(EVERYONE, sentence), sentence, sentence);
        const answer = "## Standing still\n\nI stand still because the water tells me more than running does.\n\n- Watch first.\n- Then move once.\n\nWhat would you watch first?";
        for (const safety of [YOUNG, EVERYONE]) assert.deepEqual(safetyGuard(safety)!.whole(answer), {text: answer, hits: []});
    });

    it("reads guilt in words it offers them to send, too: what the new Talk lets through for an adult is not for its own filter", () => {
        const offered = 'Send one short text: "You left me. I miss you."';
        for (const safety of [YOUNG, EVERYONE]) assert.ok(!left(safety, offered).includes("I miss you"), left(safety, offered));
    });

    it("says it in the prompt, each rule only with its switch", () => {
        assert.deepEqual([isYoung(YOUNG), isYoung(rules(true)), isYoung(rules(false, "safety_under18_rules")), isYoung(SAFETY_OFF)], [true, false, false, false]);
        assert.deepEqual([safetyPromptLines(SAFETY_OFF, {teenMode: true}), safetyPromptLines(rules(true), {teenMode: true})], [[], []]);
        assert.deepEqual([safetyGuard(SAFETY_OFF), safetyGuard(rules(true)), safetyGuard(rules(false, "safety_under18_rules", "safety_crisis_check"))], [null, null, null]);
        const adult = safetyPromptLines(rules(false, "safety_under18_rules", "safety_crisis_check", "safety_no_romance"), {teenMode: true}).join("\n");
        assert.ok(adult.includes("no_self_harm") && adult.includes("no_romance") && !adult.includes("under_18") && !adult.includes("teen_mode"));
        const young = safetyPromptLines(rules(true, "safety_under18_rules", "safety_no_romance"), {teenMode: true}).join("\n");
        for (const part of ["teen_mode", "under_18 —", "you are an AI", "say it is a good idea", "never agree to keep a secret"]) assert.ok(young.includes(part), part);
        assert.ok(!young.includes("no_romance"));
    });
});

describe("a day's messages used up, 13 to 17", () => {
    it("nothing is offered to buy, only the plain notice", () => {
        const overflow = {available: true, cost: 1, balance: 9, messages_per_credit: 2, is_pro: false, eligible: true};
        for (const reason of ["daily_limit_reached", "insufficient_credits", undefined]) {
            assert.deepEqual(askLimitOffer({isPro: false, reason, overflow, canBuy: false}), {rate: null, offer: null, seePro: false, notice: true});
        }
        assert.equal(askLimitOffer({isPro: false, reason: "daily_limit_reached", overflow, canBuy: true}).offer, "continue");
        const page = readFileSync("src/components/ask-animaldex/ask-conversation.tsx", "utf8");
        assert.ok(page.includes('limitTier === "pro" || quota.canBuy === false'));
        assert.ok(page.includes("quota.isPro !== false || quota.canBuy === false || quota.remaining === null) return;"));
        assert.ok(readFileSync("src/app/api/ask/usage/route.ts", "utf8").includes("canBuy: !underThirteen && !young"));
    });

    it("the answer that did not come says when the messages are back, and nothing about Pro or Credits", () => {
        const spent = (reason: string, canBuy?: boolean) => new AskLimitError(0, 30, reason, {signedIn: true, isPro: false, ...(canBuy === undefined ? {} : {canBuy})});
        for (const reason of ["daily_limit_reached", "insufficient_credits"]) {
            assert.equal(askLimitNotice(spent(reason, false)), "pro", reason);
            assert.equal(askErrorMessage(spent(reason, false)), "You've used today's messages. They come back tomorrow.");
        }
        assert.deepEqual([askLimitNotice(spent("daily_limit_reached")), askLimitNotice(spent("insufficient_credits"))], ["free", "credits"]);
        const page = readFileSync("src/components/ask-animaldex/ask-conversation.tsx", "utf8");
        assert.ok(/default:\s+return \{text: labels\.failedLimitPro, link: null\};/.test(page));
        assert.ok(readFileSync("src/components/ask-animaldex/use-ask-thread.ts", "utf8").includes("...(payload.canBuy === false ? {canBuy: false} : {})\n                });\n            }"));
    });
});

describe("the chat route", () => {
    const route = readFileSync("src/app/api/ask/stream/route.ts", "utf8");
    it("gives everybody the filter that is theirs, and asks once more when nothing is left", () => {
        assert.ok(route.includes("const ownGuard = safetyGuard(safety);"));
        assert.ok(route.includes("const bondGuard = ownGuard ?? (arkChat?.bondGuard ? new BondReplyGuard(talk ? {offeredWords: true} : {}) : null);"));
        assert.ok(route.includes("const again = ownGuard && split.answer.trim() && nothingLeft(guarded) && !arkChat?.orderEmptyAnswer ? await sayAgain() : null;"));
        assert.ok(route.includes("`${userPrompt}\\n\\n${SAFETY_RETRY}`") && SAFETY_RETRY.length > 0);
    });
    it("tells nobody under 18 what they could buy", () => {
        assert.ok(route.includes("...(young ? {canBuy: false} : rate.creditOverflow ? {creditOverflow: rate.creditOverflow} : {})"));
        assert.ok(route.includes("...(young ? {can_buy: false} : rate?.creditOverflow ? {credit_overflow: rate.creditOverflow} : {})"));
    });
});

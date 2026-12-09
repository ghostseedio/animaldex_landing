import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {dirname, join} from "node:path";
import test from "node:test";
import {fileURLToPath} from "node:url";

// Talk for all users (3.4 C34-TALK, owner 12-09: "keep things dynamic as
// possible without hardcoding fixed routes to cater for ALL user types"),
// ported from the apps' server: the turn read's free fields, routing on its
// depth only (no word list decides), the debate gate, and the turn guide.
import * as turnKind from "@/lib/ask-animaldex/turn-kind";
import {buildAskKindVerdictPrompt, parseAskTurnDepth, parseAskTurnRead} from "@/lib/ask-animaldex/kind-verdict";
import {
    DEFAULT_CHAT_ROUTING,
    debateSurfaces,
    deepModelFor,
    parseChatRoutingConfig,
    routeChatTurn
} from "@/lib/ask-animaldex/chat-routing";
import {turnGuideLines} from "@/lib/ask-animaldex/reply-guards";
import {askReplyLengthFor} from "@/lib/ask-animaldex/reply-length";
import {smallTalkByWords} from "@/lib/ask-animaldex/small-talk";
import {ANIMAL_AUTO_MODE_RULES} from "@/lib/ask-animaldex/companion";
import {companionLoopRules} from "@/lib/ask-animaldex/companion-focus";

const flat = (text: string) => text.replace(/\s+/g, " ");
const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const route = readFileSync(join(root, "src/app/api/ask/stream/route.ts"), "utf8");

const base = {
    depth: "full" as "full" | "light" | null,
    greeting: false,
    call: false,
    isPro: false,
    personaEffort: "low" as const,
    maxEffort: "medium",
    config: DEFAULT_CHAT_ROUTING,
    chatModel: "claude-opus-5-5",
    callModel: "claude-haiku-5-5"
};

test("the turn read asks what they need, how deep, whether they would act, and whether it is sensitive", () => {
    const prompt = flat(buildAskKindVerdictPrompt({animalName: "African Lion", powerName: "Pride Command", message: "why is ur tail so fluffy"}));
    assert.ok(prompt.includes("0. needs: in one sentence, what they want from this reply"));
    assert.ok(prompt.includes("depth: full when it deserves a real answer (any question of fact, however short or casual"));
    assert.ok(prompt.includes("light only for a hello, thanks, a laugh, a one-line reaction or a quick move in a game already going"));
    assert.ok(prompt.includes("open_to_action: would they welcome something to do or try in their own life now"));
    assert.ok(prompt.includes("1. kind: the shape of the take."));
    assert.ok(prompt.includes(
        'Chat: {"kind": "chat", "safety": true or false, "app": true or false, "needs": "one sentence", "depth": "light" or "full", "open_to_action": true or false, "sensitive": true or false}'
    ));
});

test("the free fields: what they need, how deep, open to acting, sensitive", () => {
    const fact = parseAskTurnRead({
        kind: "chat",
        safety: false,
        app: false,
        needs: "They want to know how big a T. rex really was.",
        depth: "FULL",
        open_to_action: false,
        sensitive: false
    });
    assert.equal(fact.needs, "They want to know how big a T. rex really was.");
    assert.equal(fact.depth, "full");
    assert.equal(fact.verdict, null);
    assert.equal(parseAskTurnRead({kind: "chat", safety: false, needs: "A hello back.", depth: "light"}).depth, "light");
    assert.equal(parseAskTurnRead({kind: "chat", safety: false, depth: "deep"}).depth, null);
    assert.equal(parseAskTurnDepth(undefined), null);
    const torn = parseAskTurnRead({kind: "decision", safety: false, open_to_action: true, sensitive: "yes", verdict: "Wait a week"});
    assert.equal(torn.open_to_action, true);
    assert.equal(torn.sensitive, false);
    assert.equal("needs" in parseAskTurnRead({kind: "chat", safety: false}), false);
});

test("routing is on depth only: light is the small-talk model; full, or no read at all, is the deep model", () => {
    const deepFree = {tier: "deep", model: "claude-sonnet-5-5", effort: "medium", thinking: "adaptive", fallback: true};
    assert.equal(routeChatTurn({...base, depth: "light"}).tier, "small_talk");
    assert.equal(routeChatTurn({...base, depth: "light"}).model, "claude-haiku-5-5");
    // A fact question read as full is deep, whatever its words.
    assert.deepEqual(routeChatTurn({...base, depth: "full"}), deepFree);
    // A failed read (depth null): the deep model, never a guess from the words.
    assert.deepEqual(routeChatTurn({...base, depth: null}), deepFree);
    assert.deepEqual(routeChatTurn({...base, depth: null, isPro: true}), {...deepFree, model: "claude-opus-5-5"});
    // The Pro rule is unchanged.
    assert.equal(deepModelFor(DEFAULT_CHAT_ROUTING, true), "claude-opus-5-5");
    assert.equal(deepModelFor(DEFAULT_CHAT_ROUTING, false), "claude-sonnet-5-5");
    // A report on their step or a Trial question is never small talk, and a hello is a greeting.
    assert.equal(routeChatTurn({...base, depth: "light", forceDeep: true}).tier, "deep");
    assert.equal(routeChatTurn({...base, greeting: true, depth: null}).tier, "greeting");
    // A call keeps its own model.
    assert.equal(routeChatTurn({...base, call: true}).tier, "call");
});

test("no word list decides a turn any more: the kind and app-question guessers are gone", () => {
    const exported = Object.keys(turnKind);
    assert.equal(exported.includes("resolveTurnKind"), false);
    assert.equal(exported.includes("looksLikeAppQuestion"), false);
    // The words-only reading only keeps the small-talk shortcut off a problem, a decision or an idea.
    assert.equal(turnKind.heuristicTurnKind("Should I take the job in Lisbon or stay?"), "decision");
    assert.equal(smallTalkByWords({message: "should i stay or go"}), false);
    assert.equal(smallTalkByWords({message: "thanks!"}), true);
    // The route routes on the read's depth, and a failed read is no guess.
    assert.ok(route.includes('const turnKind: TurnKind | null = isGreeting ? null : smallTalk ? "chat" : turnRead?.kind ?? null;'));
    assert.ok(route.includes('const turnDepth: AskTurnDepth | null = isGreeting ? null : smallTalk ? "light" : turnRead?.depth ?? null;'));
    assert.ok(route.includes("depth: turnDepth,\n            greeting: isGreeting,"), "routeChatTurn is given the read's depth");
    assert.ok(route.includes("appQuestion: turnRead?.app === true,"));
    assert.equal(route.includes("resolveTurnKind"), false);
    assert.equal(route.includes("looksLikeAppQuestion"), false);
});

test("the turn guide: light is small talk; a read's needs give the reply exactly that, whatever the kind", () => {
    const chat = turnGuideLines({kind: "chat", hasTake: false, message: "wdyn lol", replies: [], depth: "light"});
    assert.ok(chat[0].startsWith("this_turn — small talk."));
    // "chat" alone no longer means small talk.
    assert.equal(turnGuideLines({kind: "chat", hasTake: false, message: "x", replies: []}).some((line) => line.startsWith("this_turn")), false);
    const fact = turnGuideLines({
        kind: "chat",
        hasTake: false,
        message: "how big was a t rex",
        replies: [],
        depth: "full",
        needs: "They want to know how big a T. rex really was."
    });
    assert.ok(fact[0].startsWith('this_turn — what they want from this reply, read before it: "They want to know how big a T. rex really was."'));
    assert.ok(fact.join(" ").includes("gets the real answer with the detail a curious person wants"));
    // An idea with no take still gets its own line beside it.
    const idea = turnGuideLines({kind: "idea", hasTake: false, message: "a podcast", replies: [], depth: "full", needs: "Help with an idea."});
    assert.ok(idea.some((line) => line.startsWith("this_turn — they brought an idea.")));
});

test("a full turn is a few sentences at least, whatever it is about", () => {
    // A short, casual question of fact is still a real answer when the read says full.
    for (const message of ["tail?", "what are you eating", "ur tail is so fluffy"]) {
        assert.equal(askReplyLengthFor({message, mode: "auto"}), "short", message);
        assert.equal(askReplyLengthFor({message, mode: "auto", depth: "light"}), "short", message);
        const tier = askReplyLengthFor({message, mode: "auto", depth: "full"});
        assert.ok(tier === "medium" || tier === "full", `${message}: ${tier}`);
    }
    // A few words of acknowledgement stay a few words, even when read as full.
    assert.equal(askReplyLengthFor({message: "ok", mode: "auto", depth: "full"}), "few_words");
});

test("the ways to talk are examples of reading the person, never routes; the lesson is not an agenda", () => {
    const rules = flat(ANIMAL_AUTO_MODE_RULES.join("\n"));
    assert.ok(rules.includes("Whatever it is, first answer what they asked, fully and truly, as yourself."));
    assert.ok(rules.includes("- Curious (a question about you, your kind, other animals, dinosaurs, the wild, science, anything)"));
    assert.ok(rules.includes("Never turn it into a lesson or advice they did not ask for."));
    assert.ok(rules.includes("- Playing (a game, a story, a role-play, a what-if)"));
    assert.ok(rules.includes("- Wanting company: be with them, warmly, as yourself; no fixing unless they ask."));
    assert.equal(rules.includes("- Chatting (a hello"), false);
    const loop = flat(companionLoopRules({offersSteps: true}).join("\n"));
    assert.ok(loop.includes("Your lesson is how you see a life, not an agenda."));
    assert.equal(loop.includes("You help through your lesson, always."), false);
    // "Your Trial" wording is allowed; a challenge, a task or homework never.
    assert.ok(loop.includes("You may call it their Trial (the app shows it as Your Trial), never a challenge, a task, homework or Apply It Your Way"));
    assert.equal(/\bnever call it a Trial\b/i.test(loop), false);
});

test("debates are hidden: no offer unless debate_offers is true, whatever the build says it draws", () => {
    assert.equal(DEFAULT_CHAT_ROUTING.debateOffers, false);
    assert.equal(parseChatRoutingConfig(null).debateOffers, false);
    assert.equal(parseChatRoutingConfig({}).debateOffers, false);
    assert.equal(parseChatRoutingConfig({debate_offers: "true"}).debateOffers, false);
    assert.equal(parseChatRoutingConfig({debate_offers: 1}).debateOffers, false);
    assert.equal(parseChatRoutingConfig({debate_offers: true}).debateOffers, true);
    const advertised = ["step", "card", "debate"];
    // A 3.3 build still says "debate": off, nothing is offered in the chat or on a call.
    assert.deepEqual(debateSurfaces({cards: true, ownerCall: false, advertised, debateOffers: false}), {debateCards: false, callDebates: false});
    assert.deepEqual(debateSurfaces({cards: false, ownerCall: true, advertised, debateOffers: false}), {debateCards: false, callDebates: false});
    // On, as before: the chat's card, or the call's spoken offer, for a build that says so.
    assert.deepEqual(debateSurfaces({cards: true, ownerCall: false, advertised, debateOffers: true}), {debateCards: true, callDebates: false});
    assert.deepEqual(debateSurfaces({cards: false, ownerCall: true, advertised, debateOffers: true}), {debateCards: false, callDebates: true});
    assert.deepEqual(debateSurfaces({cards: true, ownerCall: false, advertised: ["step", "card"], debateOffers: true}), {debateCards: false, callDebates: false});
    // The route reads the column once, before the debate state is asked for, and gates both surfaces through it.
    const gateAt = route.indexOf("const {debateCards, callDebates} = debateSurfaces({");
    const stateAt = route.indexOf("const debateStateAsked = ");
    assert.ok(gateAt > 0 && stateAt > gateAt, "the gate must come before the debate state is asked for");
    assert.ok(route.includes("debateOffers: debateOffersOn"));
    // A missing column, or no way to read it, is off.
    assert.ok(route.includes("?? DEFAULT_CHAT_ROUTING).debateOffers"));
});

test("a hello may carry today's Ark story and this turn's options as data", () => {
    assert.ok(route.includes("buildAskGreetingUserPrompt({packet, recordInSystem: true, referral: Boolean(referral), turnGuide: extra.length > 0 ? extra : null})"));
});

test("the one-piece answer carries no chip: its prompt has no next options, the stream's does", () => {
    assert.ok(route.includes("userPrompt: userPromptWith(false),"));
    assert.ok(route.includes("const userPrompt = userPromptWith(true);"));
    assert.ok(route.includes("...(next ? {next} : {})"));
    // Recorded as shown on the web, only for a signed-in reader with a species.
    assert.ok(route.includes("if (next && viewer.userId && speciesId && service) {"));
    assert.ok(route.includes("void recordNextShown(service, {"));
});

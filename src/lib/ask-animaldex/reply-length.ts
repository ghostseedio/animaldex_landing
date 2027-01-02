/**
 * How long this one reply should be.
 *
 * A fixed "about N words" made every reply the same length. Real talk varies,
 * and it varies for reasons, so the length comes from the conversation, not
 * chance: what the message asks for ("ok" gets a few words, small talk a line
 * or two, a real how/why/help question the room it needs), how this person
 * writes (someone who writes long messages gets fuller replies, someone terse
 * gets terse ones), and the animal's own last replies (two of one length in a
 * row and the next one changes). There is no word limit: the tier is a
 * starting size the animal judges from, and a request for a long answer
 * always gets one (owner, 2026-10-28).
 *
 * An idea, a decision or a problem is never a passing remark, however few
 * words it takes to say, so it gets at least a few sentences. At "a line or
 * two" the take was one thin tip: in the Nov 2026 uniqueness eval, short
 * replies to ideas won 3 of 8 blind comparisons and few-sentence ones 6 of 8.
 *
 * Port of the apps' `supabase/functions/_shared/animal-reply-length.ts`,
 * verbatim. Pure.
 */

import {isDeepTurn, type TurnKind} from "./turn-kind";

export type AskReplyLength = "few_words" | "short" | "medium" | "full";

const TIERS: AskReplyLength[] = ["few_words", "short", "medium", "full"];

// One or more of these and nothing else: "ok", "ok thanks!", "haha nice".
// "kk" is "k" twice, so it is not listed: with both, a row of 39 "k" and another letter held the server for seconds.
const ACKNOWLEDGEMENT =
    /^(?:(?:ok(?:ay)?|k|thanks?(?: you)?|ty|thx|cool|nice|lol|haha+|hah|ha|yes|yeah|yep|yup|no|nope|sure|great|awesome|wow|hmm+|bye|good ?night|gn|night|morning|ah|oh|right|fair|true|same|mhm|ikr)[\s,!.?❤️🙂😊😂👍]*)+$/iu;
const ASKS_FOR_DEPTH =
    /\b(how|why|explain|tell me (about|more)|walk me through|what (do|should|would) (i|you)|should i|help me|advice|decide|difference|compare|story)\b/i;

function words(text: string): number {
    return text.trim().split(/\s+/).filter(Boolean).length;
}

// The tier a reply of this many words landed in.
function tierOfWords(count: number): AskReplyLength {
    if (count <= ASK_REPLY_TIER_WORDS.few_words) return "few_words";
    if (count <= ASK_REPLY_TIER_WORDS.short) return "short";
    if (count <= ASK_REPLY_TIER_WORDS.medium) return "medium";
    return "full";
}

export function askReplyLengthFor(params: {
    message: string;
    mode: string | null | undefined;
    // The conversation so far, oldest first (the app's recent turns).
    history?: Array<{role: string; content: string}>;
    // What this turn is (./turn-kind), when known.
    turnKind?: TurnKind | null;
    // The read's depth (3.4): full is a few sentences at least, whatever it is about.
    depth?: "light" | "full" | null;
    // Orders: the reply says a decision already made, in a line or two (DESIGN §8.3).
    orderOnly?: boolean;
}): AskReplyLength {
    if (params.orderOnly) return "short";
    const message = params.message.trim();
    // Short messages only: the repeated pattern must never meet a long input.
    if (message.length <= 40 && ACKNOWLEDGEMENT.test(message)) return "few_words";
    const length = words(message);
    const depth = ASKS_FOR_DEPTH.test(message);
    let at = TIERS.indexOf(depth || length >= 30 || params.mode === "guidance" ? "full" : length <= 8 ? "short" : "medium");

    // How this person writes: their last few messages.
    const history = params.history ?? [];
    const theirs = history.filter((turn) => turn.role === "user").slice(-3).map((turn) => words(turn.content));
    if (theirs.length >= 2) {
        const average = theirs.reduce((sum, n) => sum + n, 0) / theirs.length;
        if (average >= 35 && at < 3) at += 1;
        if (average <= 6 && at === 2 && !depth) at -= 1;
    }

    // The animal's own rhythm: after two replies of one length, a different one.
    const mine = history.filter((turn) => turn.role === "assistant").slice(-2).map((turn) => tierOfWords(words(turn.content)));
    if (mine.length === 2 && mine[0] === mine[1] && mine[0] === TIERS[at] && at > 1) at -= 1;

    // An idea, decision or problem: a few sentences at least.
    if ((isDeepTurn(params.turnKind) || params.depth === "full") && at < 2) at = 2;

    return TIERS[at];
}

// Whether there is room in this reply for a story of its own.
export function askRoomForAStory(tier: AskReplyLength): boolean {
    return tier === "medium" || tier === "full";
}

// The most words each tier allows (owner 2026-12-18: "reduce text in replies as much as possible"); the edge's twin
// (animal-reply-length.ts REPLY_TIER_WORDS). A reply that carries a photo, view, film or replay is only its caption.
export const ASK_REPLY_TIER_WORDS: Record<AskReplyLength, number> = {few_words: 8, short: 16, medium: 30, full: 60};
export const ASK_CAPTION_WORDS = 12;

export function askReplyLengthLine(tier: AskReplyLength): string {
    const room = {
        few_words: "a few words, or one short line",
        short: "one short sentence, two at most",
        medium: `two short sentences, at most about ${ASK_REPLY_TIER_WORDS.medium} words`,
        full: `your answer in a few short lines, no more than it takes; at most about ${ASK_REPLY_TIER_WORDS.full} words, well inside one phone screen`
    }[tier];
    const story = tier === "few_words" || tier === "short" ? "" : " A story of your own, if you tell one, may run a little longer.";
    // The animal judges the size of what was said; the tier only caps it.
    // (A list of greetings to answer briefly missed everything not on it:
    // owner, 2026-10-28, no hardcoded replies or phrase lists.)
    return `this_reply — length: ${room}. Match the size of what they said, the way a person would: a hello or a ` +
        `passing remark gets a short line back (no introduction, no facts about you, no story); a plain question gets ` +
        `the answer, not everything you know about it; if they ask for a full, detailed or long answer, or to go ` +
        `deeper, give them a thorough one however long it takes. Never pad to fill space. Show instead of telling: when a ` +
        `photo, view, film, replay or drawing goes with your reply, your words are only its caption, one short line.${story}`;
}

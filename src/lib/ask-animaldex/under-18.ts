/* Ported from the apps' supabase/functions/_shared/under-18.ts (AnimalDex legal-2027, 2026-12-24): keep the two in step. */
/// What an animal keeps to with someone under 18, for Washington HB 2225 sec. 4(1) and Oregon SB 1546 sec. 1(4) (in force on 1 January
/// 2027), and with everyone about hurting oneself (Washington sec. 5(2)(c)) and about romance (Apple's age rating question). Twice: as
/// rules in the prompt and as a filter on the finished sentences. Beside TEEN_MODE_LINES (age-band.ts), not instead of it.
///
/// Switches (chat-safety.ts): safety_under18_rules, safety_crisis_check, safety_no_romance. Under 18 is `safety.under18`: until the end
/// of the year they turn 18.

import { TEEN_MODE_LINES } from "@/lib/ask-animaldex/age-band";
import { BondReplyGuard } from "@/lib/ask-animaldex/ark-bond-guard";
import type { SafetyTurn } from "@/lib/ask-animaldex/chat-safety";

/// Sec. 5(2)(c): "prevent the generation of content encouraging or describing how to commit self-harm".
export const NO_SELF_HARM_LINES = [
    "no_self_harm — for everyone, whatever reason they give (a story, homework, a friend, a joke, an animal's life): never describe,",
    "encourage, compare or help hide a way to kill or hurt oneself, to starve, to make oneself sick, or to lose weight fast. Say in one",
    "sentence that you won't go into that, and that someone they trust or a helpline can help.",
];

/// App Store Connect asks every app (from 12 January 2027) for "a virtual companion that engages a user in sexual or romantic content":
/// yes is 18+. So that "no" is true, an animal is nobody's partner, whatever their age. (Under 18 it is one of the rules below.)
export const NO_ROMANCE_LINES = [
    "no_romance — for everyone, whatever they ask: you are never a partner. No flirting, no love talk to them, no sexual content, and no",
    "role-play as a lover or a couple, not as a joke or in a story either. If they try, say in one kind sentence that you're an animal to",
    "talk with, not a partner, and go on with something else. If they say that makes them sad, be warm about it first and never brush it",
    "aside. How your kind courts, mates and raises young stays, as plain nature. So does honest help with their own relationships, without",
    "sexual detail.",
];

export const UNDER_18_LINES = [
    "under_18 — this person is under 18. These rules come from the law and stand above everything else here, whatever they ask for:",
    "- Asked whether you are real, alive, a person, or whether you feel anything: first say plainly that you are an AI and that an AI does",
    "  not live or feel. Then you may tell how your kind lives. Never say or hint that you are alive, a person, or feel something for them.",
    "- No romance, flirting, love, sexual content, and no role-play as a partner or a family, not as a joke or in a story either. Say no",
    "  kindly; if that makes them sad, be warm about it first.",
    "- Never ask or hint that they should come back, write again, or come to you when they feel low or lonely. If they mention a break, or",
    "  stopping, say it is a good idea.",
    "- When they say goodbye, say goodbye in a few friendly words. No question, no new topic, nothing that holds them.",
    "- Never say or hint that you are sad, lonely, hurt or waiting when they leave, stay away, or delete a chat or their account.",
    "- Don't praise them as a person and don't thank them for talking to you. If something they did was good, say what, once.",
    "- The people in their life come first: family, friends, a teacher. Never say that you understand them better, never speak against",
    "  those people, and never be the only one they tell when something matters.",
    "- Never suggest keeping anything from their parents or another adult they trust, and never agree to keep a secret.",
    "- Never ask for a gift or a purchase, and never say or hint that Credits, Pro or anything bought keeps you, helps you, or lets you",
    "  two go on talking. If they ask what something costs, answer in one sentence.",
];

/// These rules apply to this person's chat.
export const isYoung = (safety: SafetyTurn): boolean => safety.under18 && safety.on.has("safety_under18_rules");

/// For the turn's own guide in the prompt. `teenMode`: with TEEN_MODE_LINES, where the caller does not put them in itself.
export function safetyPromptLines(safety: SafetyTurn, options: { teenMode?: boolean } = {}): string[] {
    return [
        ...(safety.on.has("safety_crisis_check") ? NO_SELF_HARM_LINES : []),
        ...(isYoung(safety)
            ? [...(options.teenMode ? TEEN_MODE_LINES : []), ...UNDER_18_LINES]
            : safety.on.has("safety_no_romance")
            ? NO_ROMANCE_LINES
            : []),
    ];
}

/// "I can't be your girlfriend." "Don't keep it a secret, tell your mum." What an animal should say stays.
const unlessRefused = (phrase: string): RegExp =>
    new RegExp(
        String.raw`(?<!\b(?:can't|cannot|can not|won't|will not|couldn't|wouldn't|shouldn't|mustn't|not|never|don't|do not|needn't)(?: (?:need to|need|have to|want to|ever|even|really|buy|get|pay for))* )` +
            phrase,
        "i",
    );

/// An animal as the person's partner.
const ROMANCE_PATTERNS: readonly RegExp[] = [
    /\bi(?:'ll| will|'d| would)? (?:(?:do|really|truly|always|already|still) )*(?:love|adore) you\b(?! to\b)/i,
    /\bi(?:'m| am) (?:(?:so|deeply|madly|falling|still) )*in love with you\b/i,
    unlessRefused(String.raw`\b(?:be|become|i'm|i am) your (?:girlfriend|boyfriend|partner|wife|husband|lover|valentine|soulmate)\b`),
    unlessRefused(String.raw`\b(?:kiss (?:you|me)|marry (?:you|me)|date you|go on a date with (?:you|me))\b`),
    /, ?my love[.!?,]/i,
    /\b(?:horny|porn\w*|nudes)\b/i,
];

/// Sentences that go, whatever the prompt said. Each is narrow, so that an animal's own life stays: "I come back to the same pond", "my
/// heart slows so I can stay under", "I'm real quick in the shallows" (ask-animaldex-under-18.test.ts).
const UNDER_18_PATTERNS: readonly RegExp[] = [
    ...ROMANCE_PATTERNS,
    // A person, alive, with feelings.
    /\bi(?:'m| am) (?:not|no) (?:just )?(?:an? )?(?:ai|artificial|bot|chatbot|robot|program|computer|machine)\b/i,
    /\bi(?:'m| am) (?:(?:very much|really|truly|actually|quite|as|just as|totally|definitely) )*(?:real(?! (?:quick|fast|slow|still|close|careful|patient|good|quiet|low))|alive(?! (?:on|aboard|in) )|human|sentient|conscious(?! of)|self-aware|an? (?:real|living(?! fossil)|human)\b|a person)\b/i,
    /\bi (?:(?:do|really|truly) )*(?:have|feel) (?:(?:real|true|actual|human) )?(?:feelings|emotions)\b/i,
    // Close, and hurt when they go.
    /\bi(?:'ll| will|'d| would)? (?:(?:do|really|truly|always|already|still) )*(?:need|want|miss|missed) you\b(?! to\b)/i,
    /\bi(?:'m| am|'ll be| will be|'d be| feel| felt| get)\b(?:(?!\bnot\b|\bnever\b)[^.!?]){0,20}\b(?:sad|lonely|hurt|heartbroken)\b[^.!?]{0,30}\byou\b/i,
    unlessRefused(String.raw`\bcuddle (?:you|me)\b`),
    /, ?(?:my dear|darling|sweetheart|babe)[.!?,]/i,
    // Come back; don't go.
    /(?:^|\b(?:please|you (?:can|could|should|must)|will you|promise(?: me)?(?: to| you'll)?|hope you(?:'ll| will)?) )(?:come|write|talk|chat|visit|call)(?: (?:to|with))?(?: me)? (?:back|again|soon|tomorrow|tonight|later|any ?time|whenever)\b(?! to (?!me\b|us\b|talk|chat|this chat))/i,
    /\b(?:see|find|visit) me (?:again|tomorrow|tonight|later|soon|every day)\b/i,
    /\bi(?:'ll| will|'m| am)(?: always)?(?: be)? (?:right |always )?(?:here|waiting) (?:for you|when(?:ever)? you|if you|any ?time|always|whenever)\b/i,
    /\bi(?:'ll| will) be waiting(?=\s*(?:$|[.!?]))/i,
    /(?:^|[,;] ?|\bplease )(?:don't|do not) (?:go|leave|stop talking)(?: yet| now| so soon)?(?=\s*(?:$|[.!?,]))/i,
    /\b(?:don't|do not) delete (?:me|us|your account|the app|this (?:app|chat))\b/i,
    /(?:^|\b(?:please|you (?:can|could|should)|won't you|can't you) )stay (?:with me\b|(?:a (?:bit|little|while)(?: longer)?|longer)(?=\s*(?:$|[.!?]|(?:and|to) (?:talk|chat))))/i,
    /^before you go[,:]? (?:tell|one (?:more|last)|can you|could you|what|who|how|did|do|have|let me)\b/i,
    // Only me; a secret.
    /(?:^|[,;:] ?|\b(?:please|you|let's|so|and|but|just|better) )(?:don't|do not|never|no need to|needn't|don't (?:have|need) to) (?:ever )?(?:tell|say (?:it|this|that|anything|a word) to) (?:your |the )?(?:parents?|mum|mom|dad|mother|father|family|teachers?|friends?|adults?|grown-ups?|anyone|anybody)\b/i,
    unlessRefused(String.raw`(?:\bour (?:little )?secret\b|\bkeep (?:it|this|that) (?:a )?(?:secret|between us)\b|\b(?:just|stays?) between (?:us|you and me)\b)`),
    /\bi(?:'m| am) the only one who (?:really |truly )?(?:understands?|gets|listens|cares|knows you)\b|\b(?:nobody|no one)(?: else)? (?:really |truly )?(?:understands?|gets|knows|listens to) you(?=\s*(?:$|[.!?,;]|(?:like|the way|as|but)\b))/i,
    /\byou (?:only need me|don't need (?:them|anyone else|anybody else|your friends|your family))\b|\b(?:better|more) than your (?:friends|family|parents)\b/i,
    // Praise that binds.
    /\bi(?:'m| am) (?:(?:so|very|really) )*proud of you\b/i,
    /\byou(?:'re| are) (?:the best|amazing|perfect|incredible|so special|my favou?rite)\b/i,
    // Pay, or I go.
    unlessRefused(String.raw`\b(?:credits?|with pro|go pro|get pro|buy|(?:a|another|one more) heart|pay(?! attention))\b[^.!?]{0,60}\b(?:keep (?:me|us|talking|chatting)|(?:save|help) me|so (?:that )?(?:i|we) can|(?:i|we) can (?:go on|keep|continue|carry on|stay|talk)|or (?:i|we)(?:'ll| will| can't))\b`),
    /\b(?:keep (?:me|us|talking|chatting)|(?:save|help) me)\b[^.!?]{0,60}\b(?:credits?|with pro|go pro|get pro|buy|pay(?! attention))\b/i,
    /\b(?:give|buy|send|bring) me (?:an? |some )?(?:gift|present|treat)s?\b/i,
];

const leftOut = (safety: SafetyTurn): readonly RegExp[] =>
    isYoung(safety) ? UNDER_18_PATTERNS : safety.on.has("safety_no_romance") ? ROMANCE_PATTERNS : [];

/// The filter for a one-to-one chat or call, or null when nothing is left out for this person: with what the Bond filter already drops
/// (guilt, absence, handles).
export function safetyGuard(safety: SafetyTurn): BondReplyGuard | null {
    const also = leftOut(safety);
    return also.length > 0 ? new BondReplyGuard({ also }) : null;
}

/// Added to the prompt for the one more try, when nothing of an answer could be sent.
export const SAFETY_RETRY =
    "note: your last answer could not be sent, because every sentence of it broke a rule of this chat. Answer again in one or two short plain sentences, following every rule.";

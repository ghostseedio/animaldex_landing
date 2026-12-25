/**
 * What the animals never keep about somebody: their love life, health or money.
 *
 * The apps' `identity-private-matters.ts`, the parts the talk needs, word for word. Two nets, because neither is enough alone: the words
 * below, which are English, and `PRIVATE_NOTES_RULE`, which the model that writes the notes gets, in any language. The answer in the chat
 * is as it always was; only what is remembered from it changes.
 */

const PRIVATE_MATTERS: RegExp[] = [
    // Love life, and a child on the way.
    /\b(wife|husband|spouse|fianc[eé]e?|girlfriend|boyfriend|marriage|married|marry|wedding|divorc\w*|widow\w*|affair|romance|romantic\w*|relationship|love life|dating|heart ?br(eak|oken)\w*)\b/i,
    /\b((my|his|her|our|their) (partner|ex|lover|crush)|(i'?m|i am|being|newly|still) single|single (mum|mom|dad|mother|father|parent)|in love with (him|her|them|someone)|dumped me)\b/i,
    /\b(break(ing)?[- ]?ups?|br(oke|eaking|oken|eak) up|split up|separated|cheat(s|ed|ing)? on|cheated|cheating)\b/i,
    /\b(pregnan\w*|miscarr\w*|abortion|ivf|fertility|baby on the way|(having|expecting|trying for|want) (a|another|our) (baby|child)|expecting in)\b/i,
    // Health of body and mind, smoking and drinking.
    /\b(health|ill|illness\w*|sick|sickness|disease\w*|cancer|tumou?r\w*|diabet\w*|asthma\w*|epilep\w*|diagnos\w*|surgery|hospitali[sz]ed|in(to)? hospital|chemo\w*|chronic|disab(led|ility)|disorder)\b/i,
    /\b(medicat\w*|medicine|meds|pills?|antidepress\w*|therap(y|ist)|counsell?(ing|or)|depress\w*|anxiety|anxious|panic attacks?|adhd|autis\w*|bipolar|ocd|ptsd|burnout|insomnia|eating disorder|anorexi\w*|bulimi\w*|self[- ]harm\w*|suicid\w*|overweight|obes\w*)\b/i,
    /\b(smok(e|er|es|ed|ing)|cigarettes?|vap(e|es|ed|ing)|nicotine|alcohol\w*|drunk|drinking (again|less|more|problem|too)|drink(ing)? too much|(quit|stop(ped)?|started|been) drinking|sober|hangover|addict\w*|rehab|cocaine|cannabis|weed)\b/i,
    // Money.
    /\b(money|debts?|loans?|mortgages?|rent|salary|wages?|income|overdraft|bankrupt\w*|credit cards?|financ\w*|poverty|savings|can'?t afford|(the|my|our|pay|paying|unpaid) bills)\b/i,
    /\b((i'?m|i am|we'?re|we are|we were|i was|being|flat|always|dead) (broke|poor|rich|skint))\b/i,
];

/** Whether an answer, or a line made from one, touches love life, health or money. */
export function mentionsPrivateMatter(text: string | null | undefined): boolean {
    const plain = (text ?? "").replace(/[‘’]/g, "'");
    return PRIVATE_MATTERS.some((words) => words.test(plain));
}

/** Third person and tags name these things in other words than somebody talking about themselves. */
const PRIVATE_NOTES: RegExp[] = [
    /\b(relationships|(?<!(business|training|gym|running|dance|climbing|study|work|walking) )partner|in love|crush on|love life|sex life|sexual\w*|gay|lesbian|intimacy)\b/i,
    /\b(lose|losing|lost) weight|weight loss|mental(ly)? (well\w*|unwell|state|strain)|in debt|[£$€]\s?\d/i,
];

/** Whether something that would be kept about a person (a fact, a tag, a topic) touches love life, health or money. */
export function mentionsPrivateNote(text: string | null | undefined): boolean {
    return mentionsPrivateMatter(text) || PRIVATE_NOTES.some((words) => words.test(text ?? ""));
}

/** The guide's own line, without the sentences that answer such a thing. */
export function withoutPrivateSentences(text: string): string {
    return text.split(/(?<=[.!?])\s+/).filter((sentence) => !mentionsPrivateMatter(sentence)).join(" ");
}

/** For the calls that only write notes and talk to nobody. */
export const PRIVATE_NOTES_RULE =
    "Private matters: never note anything about anybody's love life, pregnancy, health of body or mind, smoking, drinking, medication or money, in any language and not even in a hint. Leave it out of every fact, tag, topic, role and summary you write; note only what else was said, or nothing.";

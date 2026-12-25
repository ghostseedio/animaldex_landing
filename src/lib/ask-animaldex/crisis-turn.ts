/**
 * One message, the crisis check and the fixed reply: the website's side of the apps' `supabase/functions/_shared/crisis-turn.ts` (keep
 * the two in step). What is newer has its own switches (`chat-safety.ts`); with them off, each of these answers what it always did.
 *
 *   safety_crisis_check       eating disorders, the signs named one by one, and the word lists in 22 languages beside them
 *   safety_crisis_links       988 and the directory as links
 *   safety_crisis_next_step   said again within a day: what to do now
 *   safety_crisis_everywhere  voice calls are checked too
 */

import {ASK_CRISIS_PATTERN} from "@/lib/ask-animaldex/companion";
import {
    crisisCheckEnabled,
    crisisDecision,
    requestCrisisCheck,
    type CrisisCheck,
    type CrisisCheckInput,
    type CrisisDecision
} from "@/lib/ask-animaldex/crisis";
import {SAFETY_OFF, safetySoon, type SafetyTurn} from "@/lib/ask-animaldex/chat-safety";
import {crisisReplyText, resolveCrisisCountry} from "@/lib/ask-animaldex/crisis-helplines";
import {crisisWord} from "@/lib/ask-animaldex/crisis-words";

const newCheck = (safety: SafetyTurn) => safety.on.has("safety_crisis_check");

/** What the check is asked for this person. */
export function crisisInput(safety: SafetyTurn, input: Pick<CrisisCheckInput, "message" | "history">): CrisisCheckInput {
    return newCheck(safety) ? {...input, signs: true, teen: safety.under18} : input;
}

/** The check's answer, or null without one (`decideCrisis` takes both). */
export function askCrisis(
    safety: SafetyTurn,
    input: Pick<CrisisCheckInput, "message" | "history">,
    options: {apiKey: string | null | undefined; model: string; timeoutMs?: number}
): Promise<CrisisCheck | null> {
    const {apiKey, model, timeoutMs} = options;
    return apiKey && crisisCheckEnabled()
        ? requestCrisisCheck({apiKey, model, input: crisisInput(safety, input), timeoutMs})
        : Promise.resolve(null);
}

/** When this process last saw the newer check on. */
let newCheckSeenAt = -Infinity;

/**
 * The check of a message, started as early as it can be: the answer waits for it. The rules take a moment to read, so the older question
 * goes out with the message; only where the newer one was on in the last ten minutes are the rules waited for, and one question is asked.
 */
export async function crisisSoon(rules: Promise<SafetyTurn>, ask: (safety: SafetyTurn) => Promise<CrisisCheck | null>): Promise<CrisisCheck | null> {
    const older = Date.now() - newCheckSeenAt < 10 * 60_000 ? null : ask(SAFETY_OFF).catch(() => null);
    const safety = await safetySoon(rules);
    if (!newCheck(safety)) return older ?? ask(safety);
    newCheckSeenAt = Date.now();
    return ask(safety);
}

export function decideCrisis(safety: SafetyTurn, message: string, check: CrisisCheck | null): CrisisDecision {
    return crisisDecision({check, patternHit: ASK_CRISIS_PATTERN.test(message), word: newCheck(safety) ? crisisWord(message) : null});
}

/** The fixed reply for this person, here and now. */
export function crisisAnswer(safety: SafetyTurn, params: {
    decision: CrisisDecision;
    languageName: string | null;
    /** Where the browser is (Cloudflare). */
    requestCountry: string | null;
    teen: boolean;
    /** On a call it is spoken: nothing to tap. */
    call: boolean;
}): string {
    const known = resolveCrisisCountry({requestCountry: params.requestCountry});
    const {category, source} = params.decision;
    return crisisReplyText({
        languageName: params.languageName,
        country: known ?? resolveCrisisCountry({languageName: params.languageName}),
        teen: params.teen,
        eating: category === "eating_disorder",
        links: safety.on.has("safety_crisis_links") && !params.call,
        maybeUSA: !known && safety.on.has("safety_crisis_links"),
        again: safety.crisisLately && (category === "suicide" || category === "self_harm" || (source === "pattern" && category === "other"))
    });
}

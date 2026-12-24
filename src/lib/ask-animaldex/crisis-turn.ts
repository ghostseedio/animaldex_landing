/**
 * The fixed reply to an emergency for this person, here and now: the website's side of the apps'
 * `supabase/functions/_shared/crisis-turn.ts` (keep the two in step). With its switches off (`chat-safety.ts`) it is what it always was.
 *
 *   safety_crisis_links       988 and the directory as links
 *   safety_crisis_next_step   said again within a day: what to do now
 */

import type {CrisisDecision} from "@/lib/ask-animaldex/crisis";
import type {SafetyTurn} from "@/lib/ask-animaldex/chat-safety";
import {crisisReplyText, resolveCrisisCountry} from "@/lib/ask-animaldex/crisis-helplines";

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
        links: safety.on.has("safety_crisis_links") && !params.call,
        maybeUSA: !known,
        again: safety.crisisLately && (category === "suicide" || category === "self_harm" || (source === "pattern" && category === "other"))
    });
}

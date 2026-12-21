/**
 * "Look after it" from the browser (the web match of iOS `ArkInjuriesSection.lookAfter`): the real act first (`/api/ark/injury-care`, the edge function
 * `ark-injury-care`: the care day with its effect, a rest order when Orders are open, its thank-you in the chat); on ANY failure of that (a server
 * without the function, a 500, offline, a bad answer) the plain care day as before (`ark_injury_support_v1`). A refusal the server gives with a code
 * (age, not_yours, nothing_to_heal) is its answer and is not retried. Pure over the two calls it is handed, so it is tested with stubs.
 */

import {decodeArkInjuryCare, decodeArkInjurySupport, type ArkInjuryCare} from "@/lib/ark-around-me";

export type InjuryCareDeps = {
    /** POST {capture_id} to the care function's route; rejects or answers a non-2xx on any failure. */
    care: (captureId: string) => Promise<{ok: boolean; json: () => Promise<unknown>}>;
    /** `ark_injury_support_v1 {p_capture}` as the signed-in person: the plain care day. */
    plain: (captureId: string) => Promise<{data: unknown; error: unknown}>;
};

const EMPTY = {isNew: false, effect: null, healsNow: null, careLine: null, restLine: null, restingText: null} as const;

/** The answer to show, or null when neither path got through (the button then says it could not). */
export async function lookAfterInjury(captureId: string, deps: InjuryCareDeps): Promise<ArkInjuryCare | null> {
    const id = captureId.toLowerCase();
    try {
        const response = await deps.care(id);
        if (response.ok) {
            const answer = decodeArkInjuryCare(await response.json().catch(() => null));
            if (answer) return answer;
        }
    } catch {
        // Fall through to the plain care day.
    }
    try {
        const {data, error} = await deps.plain(id);
        if (error) return null;
        const plain = decodeArkInjurySupport(data);
        return plain.ok || plain.code ? {ok: plain.ok, code: plain.code, ...EMPTY} : null;
    } catch {
        return null;
    }
}

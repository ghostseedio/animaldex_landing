/**
 * 3.4 Companions S4 on the web (SPEC D4; DECISIONS 654, 660): a card whose Ark animal is gone takes no new turns.
 *
 * The web's chat (`/api/ask/stream`) answers with its own models rather than through `generate-applied-insight`, so it
 * checks the same thing the server's lock does (`supabase/functions/_shared/ark-chat-lock.ts`) and answers the same
 * refusal: HTTP 409 `{code: "animal_gone", error: "animal_gone", capture_id}` (`arkAnimalGoneBody`).
 * - The switch: `app_feature_flags` key `ark_chat_death_lock`, read as the web reads every app switch
 *   (`app_feature_flags_v1`, `data/app-feature-flags.ts`, kept a minute). Off, unread or failed: the turn goes on.
 * - The check: `ark_chat_capture_gone_v1(p_capture_id)` (service role), true only when that card's own Ark animal is
 *   eaten, starved, died_old, deforested or swatted. Recovering, alive, rehomed, never aboard: false. Any error: false.
 * - Never refused: a greeting, an emergency (the crisis word list: the helplines must still answer), a chat with no
 *   card. Group chats have their own route and are never locked.
 *
 * Pure: the route hands in the switch read and the service client.
 */

import {arkAnimalGoneBody, isArkLifeId} from "@/lib/ark-capture-lives";

export const ARK_CHAT_DEATH_LOCK_FLAG = "ark_chat_death_lock";

type GoneReader = {
    rpc: (fn: "ark_chat_capture_gone_v1", args: {p_capture_id: string}) => PromiseLike<{data: unknown; error: unknown}>;
};

/** Whether this turn is refused: not a greeting or an emergency, on a card whose animal is gone, with the switch on. */
export async function arkTurnRefused(input: {
    isGreeting: boolean;
    isEmergency: boolean;
    captureId: string | null | undefined;
    service: GoneReader | null;
    lockOn: () => Promise<boolean>;
}): Promise<boolean> {
    if (input.isGreeting || input.isEmergency || !input.service) return false;
    const captureId = typeof input.captureId === "string" ? input.captureId.toLowerCase() : "";
    if (!isArkLifeId(captureId)) return false;
    if (!(await input.lockOn().catch(() => false))) return false;
    try {
        const {data, error} = await input.service.rpc("ark_chat_capture_gone_v1", {p_capture_id: captureId});
        return !error && data === true;
    } catch {
        return false;
    }
}

/** The refusal (HTTP 409), as the server's. */
export {arkAnimalGoneBody};

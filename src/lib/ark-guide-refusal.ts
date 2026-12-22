/**
 * ARK-GUIDE (2026-12-20): Guide must never be a dead end. Live guiding is refused for reasons a moment mends (the Ark is busy
 * or catching up, the live room is full, the start pose does not fit yet): the owner pressed "Guide {name}" and got one grey
 * line and nothing else. When practice is offered, the same animal is guided in practice instead ("Practice · doesn't count",
 * the bar's toggle goes back to live), and the line says what happened.
 *
 * Not for an escape (a real peril: a practice run does not save it), nor for a refusal practice would not change (age, not its
 * owner, signed out, sessile, an egg ...): those keep their plain line (`controlLine`).
 */

import {controlLine} from "@/lib/ark-live-config";

/** The refusals of a live start that are the Ark's moment, not the person or the animal. */
export const LIVE_RETRY_REASONS: ReadonlySet<string> = new Set(["not_now", "busy", "full", "store", "slow", "network", "start_pose", "no_key", "off"]);

/**
 * What to do with a refused live start of the owner's own animal: the line to say and whether to guide in practice instead, or
 * null for the plain refusal line (`controlLine("refused", reason)`).
 */
export function liveRefusalFallback(reason: string | null | undefined, o: {practiceOn: boolean; own: boolean; escape: boolean; name: string}): {line: string; practice: true} | null {
    if (!o.practiceOn || !o.own || o.escape || !reason || !LIVE_RETRY_REASONS.has(reason)) return null;
    return {line: `${controlLine("refused", reason)} Practising ${o.name} for now: nothing counts. Turn practice off in the bar to try live again.`, practice: true};
}

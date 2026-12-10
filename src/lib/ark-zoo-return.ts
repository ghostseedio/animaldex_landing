/**
 * "Back into the zoo" (C34-FOLLOWUPS 4, owner 12-10): a released wild animal (one that came out of the zoo by a release)
 * can go back into a zoo enclosure for one month's zoo upkeep (8 Credits; free with Pro). Server: `ark_zoo_return_v1`
 * (20270124172000), called by `/api/ark/upkeep` with `{action: "zoo_return", animalId, clientKey}` as the signed-in owner.
 * The page never sends a price: the server charges once per `clientKey`. Pure.
 *
 * While the function is not there (PGRST202 / 404) or its switch is off (`zoo_return_unavailable`) the button is hidden and
 * nothing is said.
 */

import type {ArkCaptureLife} from "@/lib/ark-capture-lives";
import {arkIsReleased, type ArkCapturePlace} from "@/lib/ark-capture-place";

/** The price when the place read has none (the server's `upkeep_credits` default). */
export const ARK_ZOO_RETURN_DEFAULT_CREDITS = 8;

/** What a return can come back with when it did not go through (the server's own messages, plus `failed`). */
export const ARK_ZOO_RETURN_PROBLEMS = [
    "insufficient_credits",
    "zoo_return_unavailable",
    "zoo_return_not_owner",
    "zoo_return_gone",
    "zoo_return_not_released",
    "zoo_return_card_in_trade",
    "zoo_return_not_now",
    "zoo_return_key_invalid",
    "not_authenticated",
    "failed"
] as const;
export type ArkZooReturnProblem = (typeof ARK_ZOO_RETURN_PROBLEMS)[number];

export type ArkZooReturnResult = {returned: boolean; replay: boolean; creditsSpent: number; pro: boolean; enclosure: string | null; paidUntil: string | null; balance: number};

/** The server's error message as a code the page has words for. */
export function arkZooReturnProblem(message: string | null | undefined): ArkZooReturnProblem {
    const m = (message ?? "").toLowerCase();
    for (const code of ARK_ZOO_RETURN_PROBLEMS) if (code !== "failed" && m.includes(code)) return code;
    return "failed";
}

/** The route's answer to a refused return: the code and the HTTP status (a missing function reads as "unavailable"). */
export function arkZooReturnRefusal(error: {code?: string | null; message?: string | null}, missing: boolean): {code: ArkZooReturnProblem; status: number} {
    if (missing) return {code: "zoo_return_unavailable", status: 503};
    const code = arkZooReturnProblem(error.message);
    // A switched-off server says the same: nothing to offer right now.
    if (code === "zoo_return_unavailable") return {code, status: 503};
    return {code, status: code === "failed" ? 502 : code === "not_authenticated" ? 401 : 400};
}

function record(value: unknown): Record<string, unknown> | null {
    return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}
const num = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? value : null);
const when = (value: unknown): string | null => (typeof value === "string" && value.length <= 48 && !Number.isNaN(Date.parse(value)) ? value : null);

/** `ark_zoo_return_v1`'s answer (or the route's copy of it), checked; null when it is not a success. */
export function decodeArkZooReturn(raw: unknown): ArkZooReturnResult | null {
    const row = record(raw);
    if (!row || row.returned !== true) return null;
    const balance = num(row.balance);
    return {
        returned: true,
        replay: row.replay === true,
        creditsSpent: Math.max(Math.round(num(row.credits_spent ?? row.creditsSpent) ?? 0), 0),
        pro: row.pro === true,
        enclosure: typeof row.enclosure === "string" && row.enclosure.trim() ? row.enclosure.trim().slice(0, 80) : null,
        paidUntil: when(row.paid_until ?? row.paidUntil),
        balance: balance !== null ? Math.max(Math.round(balance), 0) : 0
    };
}

/** One page's memory that the server cannot do it (no function, or its switch is off): the button stays hidden. */
let unavailable = false;
export const arkZooReturnUnavailable = () => unavailable;
export function markArkZooReturnUnavailable(value = true) {
    unavailable = value;
}

/**
 * The button's show rule: a card whose animal is alive (not recovering, gone or off the Ark) and living in the wild
 * after a release from the zoo (S7 v2: `released_at` and `released_from`), with its animal id, and the server not known
 * to lack the function.
 */
export function arkCanOfferZooReturn(life: Pick<ArkCaptureLife, "status"> | null | undefined, place: ArkCapturePlace | null | undefined, serverUnavailable = unavailable): boolean {
    if (serverUnavailable || life?.status !== "alive" || !place?.animalId) return false;
    return arkIsReleased(place) && place.releasedAt !== null;
}

/** The price the button and its confirm show: 0 for Pro (or an owner whose upkeep is nothing), else the place read's upkeep price, else 8. */
export function arkZooReturnCredits(place: Pick<ArkCapturePlace, "upkeepCredits" | "pro"> | null | undefined): number {
    if (!place) return ARK_ZOO_RETURN_DEFAULT_CREDITS;
    if (place.pro || place.upkeepCredits === 0) return 0;
    return place.upkeepCredits ?? ARK_ZOO_RETURN_DEFAULT_CREDITS;
}

/** What the sheet does with the route's answer. */
export type ArkZooReturnOutcome =
    | {kind: "done"; creditsSpent: number}
    | {kind: "short"}
    /** The server cannot do it (no function, switch off): the button goes, nothing is said. */
    | {kind: "unavailable"}
    | {kind: "failed"};

/** `/api/ark/upkeep`'s answer to a zoo return, as the sheet reads it. */
export function arkZooReturnOutcome(httpOk: boolean, body: unknown): ArkZooReturnOutcome {
    const row = record(body);
    if (httpOk && row?.ok === true) {
        const made = decodeArkZooReturn(row.zooReturn);
        return made ? {kind: "done", creditsSpent: made.creditsSpent} : {kind: "failed"};
    }
    const code = typeof row?.code === "string" ? row.code : "";
    if (code === "insufficient_credits") return {kind: "short"};
    if (code === "zoo_return_unavailable") return {kind: "unavailable"};
    return {kind: "failed"};
}

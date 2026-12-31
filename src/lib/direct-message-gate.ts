/**
 * Wildlife Guide messaging gate (AnimalDex 3.4, migration 20270125130000).
 * Messages between people are locked (the owner, 31 December 2026, migration
 * 20270299410000): a new chat opens only when both follow each other or one
 * of them bought one of the other's Wildlife Guides. An existing thread and
 * support stay open. `direct_message_gate` answers before a chat opens; the
 * `direct_messages` insert refuses with P0001 and the reason as its details:
 * "guide_required" where the other person sells a guide, "follow_required"
 * where they sell none. Any reason means locked, whatever `allowed` says
 * (older apps read only that). Pure helpers: client and server import this file.
 */

import type {GuideCard} from "@/lib/virtual-wildlife-guides";

export type DirectMessageGateReason = "guide_required" | "follow_required";

export type DirectMessageGate =
    | {allowed: true}
    | {allowed: false; reason: DirectMessageGateReason; guides: GuideCard[]};

/** What the server says stands in the way, or null: the chat is open. */
export function gateReason(allowed: unknown, reason: unknown): DirectMessageGateReason | null {
    if (reason === "follow_required") return "follow_required";
    return reason || allowed === false ? "guide_required" : null;
}

/** The insert's refusal, in any of the forms PostgREST hands it back. */
export function isGuideRequiredError(error: {message?: string | null; details?: string | null; code?: string | null} | null | undefined) {
    if (!error) return false;
    const message = error.message ?? "";
    return error.details === "guide_required"
        || message.includes("guide_required")
        || message.includes("Wildlife Guides to message them");
}

/** The insert's refusal as the reason to show, or null when it failed for something else. */
export function gateReasonOfError(error: Parameters<typeof isGuideRequiredError>[0]): DirectMessageGateReason | null {
    if (isGuideRequiredError(error)) return "guide_required";
    const said = `${error?.details ?? ""} ${error?.message ?? ""}`;
    return said.includes("follow_required") || said.includes("Follow each other, and you can write") ? "follow_required" : null;
}

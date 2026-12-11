/**
 * Wildlife Guide messaging gate (AnimalDex 3.4, migration 20270125130000).
 * To start a chat with someone, the reader owns one of their Wildlife Guides,
 * unless the server finds an exemption (an existing thread, mutual follows,
 * the reader is the author, support). `direct_message_gate` answers before a
 * chat opens; the `direct_messages` insert refuses with P0001 /
 * details "guide_required" when the gate is on. Pure helpers: client and
 * server import this file.
 */

import type {GuideCard} from "@/lib/virtual-wildlife-guides";

export type DirectMessageGate =
    | {allowed: true}
    | {allowed: false; reason: string; guides: GuideCard[]};

/** The insert's refusal, in any of the forms PostgREST hands it back. */
export function isGuideRequiredError(error: {message?: string | null; details?: string | null; code?: string | null} | null | undefined) {
    if (!error) return false;
    const message = error.message ?? "";
    return error.details === "guide_required"
        || message.includes("guide_required")
        || message.includes("Wildlife Guides to message them");
}

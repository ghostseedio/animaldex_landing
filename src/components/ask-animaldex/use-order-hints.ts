"use client";

/**
 * "Try asking" (lane ORDER-HINTS 2026-12-19; `ark-order-hints.ts`): once per open chat with the person's own Ark animal, ask the server for
 * the 2-3 orders this animal's kind could be given (`/api/ask/order-hints`). Anything but an open gate (a refusal, an older server, offline,
 * Ark cards off: an order's answer is a card) draws nothing of Orders. The ideas step aside after two messages sent since they arrived.
 */

import {useEffect, useRef, useState} from "react";
import {useAppFeatureFlag} from "@/components/use-app-feature-flag";
import {decodeOrderHints, type ArkOrderHintsRead} from "@/lib/ark-order-hints";
import {trackEvent} from "@/lib/analytics";

export type OrderHintsState = {read: ArkOrderHintsRead; /** Messages the person sent since the ideas arrived. */ sent: number};

export function useOrderHints({captureId, speciesProfileId, enabled, sentCount, held = false, given}: {
    captureId: string | null;
    speciesProfileId: string | null;
    /** The chat is the person's own, plain, alive animal's (no visit, Trial or call). */
    enabled: boolean;
    /** How many messages the person has sent in this thread so far. */
    sentCount: number;
    /** The two kinds of Talk are in their place (`use-talk-kinds.ts`), or being asked for: nothing is asked or drawn here. */
    held?: boolean;
    /** The server's answer, when the chat has it already: nothing is asked again. */
    given?: unknown;
}): OrderHintsState | null {
    const cardsOn = useAppFeatureFlag("ark_cards", false, enabled && Boolean(captureId));
    const [state, setState] = useState<{captureId: string; read: ArkOrderHintsRead; baseline: number} | null>(null);
    const sentRef = useRef(sentCount);
    sentRef.current = sentCount;

    useEffect(() => {
        if (!enabled || held || !cardsOn || !captureId) return undefined;
        let cancelled = false;
        const answer = given !== undefined ? Promise.resolve(given) : fetch("/api/ask/order-hints", {
            method: "POST",
            headers: {"Content-Type": "application/json"},
            body: JSON.stringify({capture_id: captureId, species_profile_id: speciesProfileId})
        }).then((response) => (response.ok ? response.json() as Promise<unknown> : null));
        void answer
            .then((payload) => {
                const read = decodeOrderHints(payload);
                if (cancelled || !read) return;
                setState({captureId, read, baseline: sentRef.current});
                trackEvent("order_hints_shown", {count: read.hints.length, ordered: read.ordered, surface: "web"});
            })
            .catch(() => undefined);
        return () => {
            cancelled = true;
        };
    }, [enabled, held, given, cardsOn, captureId, speciesProfileId]);

    if (!enabled || held || !state || state.captureId !== captureId) return null;
    return {read: state.read, sent: Math.max(sentCount - state.baseline, 0)};
}

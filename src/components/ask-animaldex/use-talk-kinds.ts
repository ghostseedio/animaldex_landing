"use client";

/**
 * TALK-WEB (`talk-kinds.ts`): asks the server what the person could say next in the chat with their own animal, for its lesson and for the
 * Ark: once as the chat opens, and again when the chat says so (`turn`). What it holds stays until the new answer is there. Behind
 * `talk_two_kinds`.
 */

import {useEffect, useRef, useState} from "react";
import {useAppFeatureFlag} from "@/components/use-app-feature-flag";
import {decodeTalkRead, talkStatusesAfter, type TalkRead, type TalkStatusAt} from "@/lib/talk-kinds";

/** Longer than this and what the chat already holds stays. */
const PATIENCE_MS = 4000;

export type TalkKindsState = {
    /** `asking`: the switch is on and the first answer is on its way. `off`: today's chat. */
    phase: "off" | "asking" | "on";
    read: TalkRead | null;
    /** When it was read; null before the first answer. */
    readAt: number | null;
    /** The status to draw, and where in time each stands. */
    statuses: readonly TalkStatusAt[];
    /** What the server answered when it was not `talk`: today's ideas are drawn from it, without a second request. */
    today?: unknown;
};

const NO_STATUSES: readonly TalkStatusAt[] = [];
const OFF: TalkKindsState = {phase: "off", read: null, readAt: null, statuses: NO_STATUSES};

export function useTalkKinds({captureId, speciesProfileId, enabled, turn, openedAt}: {
    captureId: string | null;
    speciesProfileId: string | null;
    /** The chat is the person's own animal's (no visit, no Trial thread). */
    enabled: boolean;
    /** Goes up when it is time to ask again. */
    turn: number;
    /** When this chat opened: its first status stands after what was written before. */
    openedAt: number;
}): TalkKindsState {
    const switchedOn = useAppFeatureFlag("talk_two_kinds", false, enabled && Boolean(captureId));
    const [state, setState] = useState<{captureId: string; readAt: number; read: TalkRead | null; statuses: readonly TalkStatusAt[]; today?: unknown} | null>(null);
    const known = state && state.captureId === captureId ? state : null;
    // An answer without `talk` is today's chat until it is opened again.
    const active = enabled && switchedOn && Boolean(captureId) && !(known && !known.read);

    const openedAtRef = useRef(openedAt);
    openedAtRef.current = openedAt;
    useEffect(() => {
        if (!active || !captureId) return undefined;
        let cancelled = false;
        const abort = new AbortController();
        const timer = window.setTimeout(() => abort.abort(), PATIENCE_MS);
        void fetch("/api/ask/order-hints", {
            method: "POST",
            headers: {"Content-Type": "application/json"},
            body: JSON.stringify({capture_id: captureId, species_profile_id: speciesProfileId, talk: true}),
            signal: abort.signal
        })
            .then((response) => (response.ok ? response.json() as Promise<unknown> : undefined))
            .catch(() => undefined)
            .then((payload) => {
                window.clearTimeout(timer);
                if (cancelled) return;
                const read = decodeTalkRead(payload);
                // No answer, or `ok: false`, keeps what was there (its age too, so the next answer asks again); an answer without `talk`
                // does not.
                const refused = !read && (payload as {ok?: unknown} | null | undefined)?.ok !== true;
                setState((current) => {
                    const before = current?.captureId === captureId ? current : null;
                    if (refused && before?.read) return before;
                    const statuses = before?.statuses ?? NO_STATUSES;
                    return {captureId, readAt: Date.now(), read, statuses: read ? talkStatusesAfter(statuses, read, statuses.length > 0 ? Date.now() : openedAtRef.current) : NO_STATUSES, ...(read ? {} : {today: payload})};
                });
            });
        return () => {
            cancelled = true;
            window.clearTimeout(timer);
            abort.abort();
        };
    }, [active, captureId, speciesProfileId, turn]);

    if (!active) return enabled && switchedOn && known?.today !== undefined ? {...OFF, today: known.today} : OFF;
    if (!known) return {phase: "asking", read: null, readAt: null, statuses: NO_STATUSES};
    return {phase: "on", read: known.read, readAt: known.readAt, statuses: known.statuses};
}

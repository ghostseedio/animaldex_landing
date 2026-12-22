"use client";

/**
 * ARK-PERIL (CONTRACT-PERIL.md 10.1; lane PERIL-2): the warning cards of the owner's animal's perils of the last two days
 * (`ark_peril_cards_v1`) join the `ark_peril` messages that told them, in the owner's own chat (iOS `restorePerilCards`). Off for this
 * person (the flag, testers, under 13), not aboard, or any failure: nothing changes.
 *
 * PERIL-CARD-LIVE (owner, 2026-12-21: "how do i know if this is still valid, it happened an hour ago"): a danger card must not be trusted
 * from the minute it was drawn, so the thread reads again
 *   - when the chat opens, when the tab comes back into view or the window gets focus (a read that finished a moment ago is not repeated),
 *   - the second after a live danger's window ends (`until_at`), and when a card asks (its window ran out, a tap found the danger over),
 *   - every minute (the server's pace) while a danger is live, every 5 minutes while only passed ones are about,
 *   - and stops after a read that finds no peril cards at all, until the page is opened or comes back.
 * The timing is `perilNextCheckDelay` / `perilShouldReadOnReturn` (src/lib/ark-cards/peril.ts), tested without a browser.
 */

import {useEffect} from "react";
import {browserCardRpc} from "@/lib/ark-cards/reads";
import {
    attachPerilCards, PERIL_REFRESH_EVENT, PERIL_RETRY_MS, perilNextCheckDelay, perilShouldReadOnReturn, readPerilCards
} from "@/lib/ark-cards/peril";

type Thread<M> = (update: (current: M[]) => M[]) => void;

/** Two reads asked for by cards within this many ms of each other are one read. */
const FORCED_GAP_MS = 2_000;

export function usePerilCards<M extends {animalMessageId?: string; arkCards?: unknown[]}>({captureId, locale, enabled, transformThread}: {
    /** The owner's own card (their chat with it); null: not theirs, nothing read. */
    captureId: string | null;
    locale: string;
    /** After the animal's own messages have joined the thread (the cards need their messages). */
    enabled: boolean;
    transformThread: Thread<M>;
}): void {
    useEffect(() => {
        if (!enabled || !captureId) return undefined;
        let cancelled = false;
        let reading = false;
        let again = false;
        let timer: ReturnType<typeof setTimeout> | null = null;
        let lastReadAt: number | null = null;
        const hidden = () => typeof document !== "undefined" && document.visibilityState === "hidden";
        const schedule = (delay: number | null) => {
            if (timer) clearTimeout(timer);
            timer = null;
            if (delay !== null && !cancelled) timer = setTimeout(() => void read(), delay);
        };
        const read = async () => {
            if (cancelled) return;
            if (reading) {
                // (Asked while a read is out: one more follows it, so the asker sees what happened after it began.)
                again = true;
                return;
            }
            // (A tab nobody is looking at is not read; coming back reads at once.)
            if (hidden()) {
                schedule(null);
                return;
            }
            reading = true;
            try {
                const rpc = await browserCardRpc();
                if (!rpc || cancelled) return;
                const {cards, nextMs, failed} = await readPerilCards(rpc, captureId, locale);
                if (cancelled) return;
                lastReadAt = Date.now();
                if (failed) {
                    schedule(PERIL_RETRY_MS);
                    return;
                }
                if (cards.length) transformThread((current) => attachPerilCards(cards, current) ?? current);
                schedule(perilNextCheckDelay(cards, Date.now(), nextMs));
            } finally {
                reading = false;
                if (again && !cancelled) {
                    again = false;
                    void read();
                }
            }
        };
        const onReturn = () => {
            if (hidden() || !perilShouldReadOnReturn(lastReadAt, Date.now())) return;
            void read();
        };
        let lastForcedAt = 0;
        const onAsked = () => {
            const now = Date.now();
            if (now - lastForcedAt < FORCED_GAP_MS) return;
            lastForcedAt = now;
            void read();
        };
        document.addEventListener("visibilitychange", onReturn);
        window.addEventListener("focus", onReturn);
        window.addEventListener(PERIL_REFRESH_EVENT, onAsked);
        void read();
        return () => {
            cancelled = true;
            if (timer) clearTimeout(timer);
            document.removeEventListener("visibilitychange", onReturn);
            window.removeEventListener("focus", onReturn);
            window.removeEventListener(PERIL_REFRESH_EVENT, onAsked);
        };
    }, [captureId, locale, enabled, transformThread]);
}

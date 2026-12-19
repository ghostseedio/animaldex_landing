"use client";

/**
 * ARK-PERIL (CONTRACT-PERIL.md 10.1; lane PERIL-2): the warning cards of the owner's animal's perils of the last two days
 * (`ark_peril_cards_v1`) join the `ark_peril` messages that told them, in the owner's own chat (iOS `restorePerilCards`). While one is
 * still live it is read again at the server's pace (about a minute), so the countdown, "You've got this" and the aftermath stay true.
 * Off for this person (the flag, testers, under 13), not aboard, or any failure: nothing changes.
 */

import {useEffect} from "react";
import {browserCardRpc} from "@/lib/ark-cards/reads";
import {attachPerilCards, perilCardsLive, readPerilCards} from "@/lib/ark-cards/peril";

type Thread<M> = (update: (current: M[]) => M[]) => void;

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
        let timer: ReturnType<typeof setTimeout> | null = null;
        const read = async () => {
            const rpc = await browserCardRpc();
            if (!rpc || cancelled) return;
            const {cards, nextMs} = await readPerilCards(rpc, captureId, locale);
            if (cancelled) return;
            if (cards.length) transformThread((current) => attachPerilCards(cards, current) ?? current);
            // Read again only while a danger is still open, and never more than a few times an hour once it is quiet.
            if (perilCardsLive(cards)) timer = setTimeout(() => void read(), nextMs ?? 60_000);
        };
        void read();
        return () => {
            cancelled = true;
            if (timer) clearTimeout(timer);
        };
    }, [captureId, locale, enabled, transformThread]);
}

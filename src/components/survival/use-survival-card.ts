"use client";

import {useCallback, useEffect, useState} from "react";
import {decodeSurvivalCard, survivalBoarding, SURVIVAL_POLL_MS, SURVIVAL_SLOW_MS, type SurvivalCard} from "@/lib/survival";

/**
 * One card's `survival_card_v1`, read again while it is boarding (every 10 s, for at most 15 minutes) and after a
 * change. `card` is null while unread and whenever the switch is off: nothing new is then drawn.
 */
export function useSurvivalCard(captureId: string | null): {card: SurvivalCard | null; reload: () => void} {
    const [read, setRead] = useState<{id: string; card: SurvivalCard | null} | null>(null);
    const [round, setRound] = useState(0);
    const reload = useCallback(() => setRound((value) => value + 1), []);
    useEffect(() => {
        if (!captureId) return;
        let off = false;
        let timer = 0;
        const began = Date.now();
        const once = () => {
            void fetch(`/api/survival/card?capture=${encodeURIComponent(captureId)}`, {cache: "no-store", credentials: "same-origin"})
                .then((response) => (response.ok ? response.json() as Promise<{card?: unknown}> : null))
                .then((body) => {
                    if (off || !body) return;
                    const card = decodeSurvivalCard(body.card);
                    setRead({id: captureId, card});
                    if (card && survivalBoarding(card) && card.boarding?.step !== "cannot" && Date.now() - began < SURVIVAL_SLOW_MS) timer = window.setTimeout(once, SURVIVAL_POLL_MS);
                })
                .catch(() => undefined);
        };
        once();
        return () => {
            off = true;
            window.clearTimeout(timer);
        };
    }, [captureId, round]);
    return {card: read && read.id === captureId ? read.card : null, reload};
}

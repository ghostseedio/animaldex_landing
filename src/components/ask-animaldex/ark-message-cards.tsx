"use client";

import React from "react";
import {AnimalChatArkCardBlock} from "@/components/ask-animaldex/animal-chat-blocks";
import type {ArkCard} from "@/lib/ark-cards/types";

/**
 * The 3.6 Ark cards under an animal's reply (lane WEB-CARDS): the order card, the Circle link, a friend, a recap, a
 * legend, a warning. One card per id (a later copy of the same id replaces the earlier: CONTRACT-CARDS §0.3). Each draws
 * through the `ark_card` renderer, which hides it while its switch is off. The needs strip, the Circle screen and the
 * return stack are not here: they have their own hosts.
 */
export default function ArkMessageCards({cards}: {cards: readonly ArkCard[]}) {
    const byId = new Map<string, ArkCard>();
    for (const card of cards) {
        const known = byId.get(card.id);
        if (!known || card.seq >= known.seq) byId.set(card.id, card);
    }
    return (
        <div className="flex w-full flex-col gap-2.5" data-testid="ark-message-cards">
            {Array.from(byId.values()).map((card) => <AnimalChatArkCardBlock key={card.id} card={card} />)}
        </div>
    );
}

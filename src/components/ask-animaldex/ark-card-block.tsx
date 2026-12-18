"use client";

/**
 * The `ark_card` renderer (lane WEB-CARDS; DECISIONS-UX U11): one capability token, every 3.6 card a variant of it. The
 * order card (stateful, updated in place), the circle card, and the generic server-laid-out card (friend, recap, legend,
 * warning). A card whose switch is off on this client draws nothing (the server never sends one whose switch is off, and
 * the client hides a variant it receives anyway); nothing leaves a gap or a dead button.
 *
 * Loaded lazily from `animal-chat-blocks.tsx`, so none of it is in the Ark page's static bundle.
 */

import React, {useContext} from "react";
import {AnimalChatBlockContext} from "@/components/ask-animaldex/animal-chat-blocks";
import ArkStoryCardView from "@/components/ask-animaldex/ark-story-card";
import OrderCard from "@/components/ask-animaldex/order-card";
import {ArkCircleCard} from "@/components/ark/ark-circle";
import {useAppFeatureFlag} from "@/components/use-app-feature-flag";
import Link from "@/app/[locale]/_components/link";
import {ARK_CARD_WORDS_EN} from "@/lib/ark-cards/words";
import type {ArkCard} from "@/lib/ark-cards/types";
import {readOrderViaRpc} from "@/lib/ark-cards/order-read";

export default function ArkCardBlock({card}: {card: ArkCard}) {
    const context = useContext(AnimalChatBlockContext);
    const cardsOn = useAppFeatureFlag("ark_cards", context?.cardFlags?.cards ?? false);
    const replaysFlag = useAppFeatureFlag("ark_order_replays", context?.cardFlags?.replays ?? false);
    const circleFlag = useAppFeatureFlag("ark_circle", context?.cardFlags?.circle ?? false);
    // A page that shows fixtures says what is on; everywhere else the server's switches decide.
    const on = context?.cardFlags ? (context.cardFlags.cards ?? cardsOn) : cardsOn;
    if (!context || !on) return null;
    const words = context.cardWords ?? ARK_CARD_WORDS_EN;
    const locale = context.locale || "en";
    const send = context.sendFromCard ?? null;

    switch (card.variant) {
        case "order":
            return (
                <OrderCard
                    initial={card.order}
                    words={words}
                    locale={locale}
                    read={context.readOrder === undefined ? readOrderViaRpc : context.readOrder}
                    replaysOn={context.cardFlags?.replays ?? replaysFlag}
                    onSend={send}
                    link={Link}
                />
            );
        case "circle":
            if (!(context.cardFlags?.circle ?? circleFlag)) return null;
            return <ArkCircleCard circle={card.circle} words={words} animalName={card.circle.animalName ?? context.animalName} onOpen={context.openCircle ?? null} />;
        case "story":
            return <ArkStoryCardView card={card.story} label={null} onSend={send} link={Link} />;
    }
}

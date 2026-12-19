"use client";

/**
 * The `ark_card` renderer (lane WEB-CARDS; DECISIONS-UX U11, CONTRACT-CARDS): one capability token, every 3.6 card a variant
 * of it. The order card (stateful, updated in place), the circle link, and the generic server-laid-out card (friend, recap,
 * legend, warning, standalone replay). A card whose switch is off on this client draws nothing (the server never sends one
 * whose switch is off, and the client hides a variant it receives anyway); nothing leaves a gap or a dead button. The needs
 * strip and the return stack are not thread cards: they have their own hosts (`needs-host.tsx`, `return-stack-host.tsx`).
 *
 * Loaded lazily from `animal-chat-blocks.tsx`, so none of it is in the Ark page's static bundle.
 */

import React, {useContext, useMemo, useState} from "react";
import {useMatchWords} from "@/app/[locale]/(authenticated)/app/_components/app-shell-chrome";
import {AnimalChatBlockContext} from "@/components/ask-animaldex/animal-chat-blocks";
import ArkStoryCardView from "@/components/ask-animaldex/ark-story-card";
import OrderCard from "@/components/ask-animaldex/order-card";
import OrderAroundToggle, {orderShowsAround} from "@/components/ask-animaldex/order-around-toggle";
import {ArkCircleLink} from "@/components/ark/ark-circle";
import {useAppFeatureFlag} from "@/components/use-app-feature-flag";
import Link from "@/app/[locale]/_components/link";
import {ARK_CARD_WORDS_EN} from "@/lib/ark-cards/words";
import {browserCardRpc, createOrderReader, setOrderNotify, type OrderRead} from "@/lib/ark-cards/reads";
import type {ArkCard} from "@/lib/ark-cards/types";

export default function ArkCardBlock({card}: {card: ArkCard}) {
    const context = useContext(AnimalChatBlockContext);
    const flags = context?.cardFlags;
    const cardsFlag = useAppFeatureFlag("ark_cards", false);
    const replaysFlag = useAppFeatureFlag("ark_order_replays", false);
    const circleFlag = useAppFeatureFlag("ark_circle", false);
    const locale = context?.locale || "en";
    const match = useMatchWords();
    const [letDecide, setLetDecide] = useState(false);

    const read = useMemo<OrderRead | null>(() => {
        if (context?.readOrder !== undefined) return context.readOrder;
        return async (shown) => {
            const rpc = await browserCardRpc();
            return rpc ? createOrderReader(rpc, locale)(shown) : null;
        };
    }, [context?.readOrder, locale]);

    // The bell on an open order (`voyage_animal_order_notify_v1`): stored as the signed-in person; false where there is no client (a fixture page).
    const notify = useMemo(() => async (orderId: string, on: boolean) => {
        const rpc = await browserCardRpc();
        return rpc ? setOrderNotify(rpc, orderId, on) : false;
    }, []);
    const photoWords = useMemo(() => ({caption: context?.snapCaption ?? null, taking: context?.snapTaking ?? null, filming: context?.snapFilming ?? null}), [context?.snapCaption, context?.snapTaking, context?.snapFilming]);

    // A page that shows fixtures says what is on (`cardFlags`); everywhere else the server's switches decide.
    const cardsOn = flags?.cards ?? cardsFlag;
    const replaysOn = flags?.replays ?? replaysFlag;
    const circleOn = flags?.circle ?? circleFlag;
    if (!context || !cardsOn) return null;
    const words = context.cardWords ?? ARK_CARD_WORDS_EN;
    const send = context.sendFromCard ?? null;

    switch (card.variant) {
        case "order":
            return <OrderCard initial={card} words={words} match={match} locale={locale} read={read} replaysOn={replaysOn} onSend={send} now={context.cardNow} netOverride={context.cardNet} onNotify={notify} photoWords={photoWords} aroundSlot={orderShowsAround(card.order) ? <OrderAroundToggle /> : null} />;
        case "circle_link":
            return circleOn ? <ArkCircleLink card={card} onOpen={context.openCircle ?? null} /> : null;
        case "circle":
        case "needs":
        case "return_stack":
            // Screens and strips, drawn by their own hosts: never in the thread.
            return null;
        default:
            // friend, legend, recap, warning, replay. A warning the person let Luna decide is closed.
            if (card.variant === "warning" && letDecide) return null;
            return (
                <ArkStoryCardView
                    card={card}
                    words={words}
                    locale={locale}
                    replaysOn={replaysOn}
                    handlers={{
                        onSend: send,
                        onOpenCircle: circleOn ? context.openCircle ?? null : null,
                        onTalk: context.focusComposer ?? null,
                        onLetDecide: () => setLetDecide(true),
                        arkHref: (action) => (action.type === "open_animal" && action.animalId ? `/ark?focus=${encodeURIComponent(action.animalId)}` : null)
                    }}
                    link={Link}
                />
            );
    }
}

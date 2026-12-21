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

import React, {useCallback, useContext, useEffect, useMemo, useState} from "react";
import {setArkGuideDanger} from "@/lib/ark-guide";
import {useMatchWords} from "@/app/[locale]/(authenticated)/app/_components/app-shell-chrome";
import {AnimalChatBlockContext} from "@/components/ask-animaldex/animal-chat-blocks";
import ArkStoryCardView from "@/components/ask-animaldex/ark-story-card";
import OrderCard from "@/components/ask-animaldex/order-card";
import OrderAroundToggle, {orderShowsAround} from "@/components/ask-animaldex/order-around-toggle";
import {ArkCircleLink} from "@/components/ark/ark-circle";
import {useAppFeatureFlag} from "@/components/use-app-feature-flag";
import Link from "@/app/[locale]/_components/link";
import {ArkIcon} from "@/components/ark/ark-card-icons";
import {ARK_CARD_WORDS_EN} from "@/lib/ark-cards/words";
import {browserCardRpc, createOrderReader, setOrderNotify, type OrderRead} from "@/lib/ark-cards/reads";
import {dismissArkCard, isArkCardDismissed} from "@/lib/ark-cards/dismissals";
import {decodeArkCard} from "@/lib/ark-cards/decode";
import {guardPerilTap, perilIsQuiet, readPerilCards, requestPerilRefresh, supportPeril} from "@/lib/ark-cards/peril";
import type {ArkCard, ArkCardAction, ArkStoryCard} from "@/lib/ark-cards/types";

/**
 * An Ark address for a card's button: `open_animal` its animal; ARK-PERIL's `open_ark` with `guide` ("Guide it live") the Ark on the
 * person's own animal, steering it (`?focus=<its id>&guide=1`: ark-view starts control once the room offers it), or the Ark itself
 * when the chat does not know the animal's id. `quiet`: the card is a calm warning (PREDATOR-LIVE), so the Ark does not paint it as an escape.
 */
export function arkCardHref(action: ArkCardAction, ownAnimalId: string | null | undefined, quiet = false): string | null {
    if (action.type === "open_animal") return action.animalId ? `/ark?focus=${encodeURIComponent(action.animalId)}` : null;
    if (action.type === "open_ark" && action.guide) {
        const id = action.animalId ?? ownAnimalId ?? null;
        // (PREDATOR-LIVE: from a quiet warning `&calm=1`, so the Ark steers it without the danger colour or the escape's red ring.)
        return id ? `/ark?focus=${encodeURIComponent(id.toLowerCase())}&guide=1${quiet ? "&calm=1" : ""}` : "/ark";
    }
    if (action.type === "open_ark") {
        // "Watch live" on an open order, and the Ark on its animal (iOS: Ark Lite opens on it).
        const id = action.animalId ?? ownAnimalId ?? null;
        return id ? `/ark?focus=${encodeURIComponent(id.toLowerCase())}` : "/ark";
    }
    return null;
}

const ORDER_ACTION = "inline-flex min-h-[44px] items-center gap-1 text-[13px] font-bold text-primary-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2";

export default function ArkCardBlock({card}: {card: ArkCard}) {
    const context = useContext(AnimalChatBlockContext);
    const flags = context?.cardFlags;
    const cardsFlag = useAppFeatureFlag("ark_cards", false);
    const replaysFlag = useAppFeatureFlag("ark_order_replays", false);
    const circleFlag = useAppFeatureFlag("ark_circle", false);
    const locale = context?.locale || "en";
    const match = useMatchWords();
    // "Let Luna decide" closes a peril warning for good (kept in this browser, the last 200 cards, as iOS keeps them).
    const [letDecide, setLetDecide] = useState(false);
    useEffect(() => {
        if (isArkCardDismissed(typeof window === "undefined" ? null : window.localStorage, card.id)) setLetDecide(true);
    }, [card.id]);
    // ARK-PERIL: "You've got this" answers with the peril's newer card, which replaces this one in place.
    const [newer, setNewer] = useState<ArkCard | null>(null);
    const [supporting, setSupporting] = useState(false);
    // GUIDE-MERGE: a live peril's warning marks its animal in danger, so its "Guide {name}" on the Ark is the danger colour too.
    // PREDATOR-LIVE: only an urgent one; a quiet warning (a hunter nearby that may not come) leaves the button ordinary.
    useEffect(() => {
        if (card.variant !== "warning") return;
        const id = card.actions.find((action) => action.type === "open_ark" && action.guide)?.animalId ?? null;
        if (id) setArkGuideDanger(id, card.state === "live" && !perilIsQuiet(card));
    }, [card]);

    // PERIL-CARD-LIVE: a tap on a danger asks the server whether it is still on first (an ended danger sends nothing: the card says "That danger
    // is over"), and the copy it brings back replaces this one in place; this card's own window running out asks the thread to read again.
    const guardCapture = card.variant === "warning" ? card.animal?.captureId ?? context?.captureId ?? null : null;
    const perilGuard = useMemo(() => {
        if (!guardCapture) return null;
        return async (story: ArkStoryCard): Promise<boolean> => {
            const verdict = await guardPerilTap({
                card: story,
                now: Date.now(),
                reread: async () => {
                    const rpc = await browserCardRpc();
                    if (!rpc) return null;
                    const answer = await readPerilCards(rpc, guardCapture, locale);
                    return answer.failed ? null : answer.cards;
                }
            });
            const fresh = verdict.raw ? decodeArkCard(verdict.raw) : null;
            if (fresh && fresh.variant === "warning" && fresh.id === story.id) setNewer(fresh);
            if (!verdict.go || verdict.reason === "passed") requestPerilRefresh();
            return verdict.go;
        };
    }, [guardCapture, locale]);
    const onPerilStale = useCallback(() => requestPerilRefresh(), []);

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
    const shown: ArkCard = newer && newer.id === card.id && newer.seq >= card.seq ? newer : card;
    const words = context.cardWords ?? ARK_CARD_WORDS_EN;
    const send = context.sendFromCard ?? null;

    switch (shown.variant) {
        case "order": {
            // An open order's own buttons ("Watch live", "Do a Trial"): what this chat can do of them, as iOS (`order.actions.filter(canDo)`).
            const openActions = (actions: ArkCardAction[]) => {
                const drawn = actions.map((action) => {
                    const label = `${action.label}`;
                    if (action.type === "send_message") {
                        return send && action.text ? <button key={action.label} type="button" className={ORDER_ACTION} onClick={() => send(action.text!)} data-testid="order-open-action">{label}<ArkIcon.chevron size={12} /></button> : null;
                    }
                    if (action.type === "open_ark" || action.type === "open_animal") {
                        const href = arkCardHref(action, context.arkAnimalId);
                        return href ? <Link key={action.label} href={href} className={ORDER_ACTION} data-testid="order-open-action">{label}<ArkIcon.chevron size={12} /></Link> : null;
                    }
                    return null;
                }).filter(Boolean);
                return drawn.length ? <div className="flex flex-wrap items-center justify-end gap-x-4 border-t border-white/10 pt-1" data-testid="order-open-actions">{drawn}</div> : null;
            };
            return <OrderCard initial={shown} words={words} match={match} locale={locale} read={read} replaysOn={replaysOn} onSend={send} now={context.cardNow} netOverride={context.cardNet} onNotify={notify} photoWords={photoWords} aroundSlot={orderShowsAround(shown.order) ? <OrderAroundToggle /> : null} openActions={openActions} />;
        }
        case "circle_link":
            return circleOn ? <ArkCircleLink card={shown} onOpen={context.openCircle ?? null} /> : null;
        case "circle":
        case "needs":
        case "return_stack":
            // Screens and strips, drawn by their own hosts: never in the thread.
            return null;
        default:
            // friend, legend, recap, warning, replay. A warning the person let Luna decide is closed.
            if (shown.variant === "warning" && letDecide) return null;
            return (
                <ArkStoryCardView
                    card={shown}
                    words={words}
                    locale={locale}
                    replaysOn={replaysOn}
                    handlers={{
                        onSend: send,
                        onOpenCircle: circleOn ? context.openCircle ?? null : null,
                        onTalk: context.focusComposer ?? null,
                        onLetDecide: () => {
                            dismissArkCard(typeof window === "undefined" ? null : window.localStorage, shown.id);
                            setLetDecide(true);
                        },
                        arkHref: (action) => arkCardHref(action, context.arkAnimalId, perilIsQuiet(shown)),
                        perilGuard,
                        onStale: onPerilStale,
                        // (Only in the owner's own chat: the button needs their card, and one tap at a time.)
                        onSupport: send && !supporting ? (action) => {
                            const capture = shown.animal?.captureId ?? context.captureId ?? null;
                            if (!capture || action.perilK === null || action.perilK === undefined) return;
                            setSupporting(true);
                            void (async () => {
                                const rpc = await browserCardRpc();
                                const answer = rpc ? await supportPeril(rpc, capture, action.perilK!) : null;
                                if (answer) setNewer(answer.card);
                                setSupporting(false);
                            })();
                        } : null
                    }}
                    link={Link}
                />
            );
    }
}

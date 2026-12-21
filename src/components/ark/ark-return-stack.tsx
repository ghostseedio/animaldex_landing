"use client";

/**
 * The return stack (lane WEB-CARDS, FLOWS 2.8, DECISIONS-UX U5, CONTRACT-CARDS §6.4; behind `ark_return_stack`): when the
 * person opens their animal's chat after time away AND the server has good news to tell, a compact Stories-style stack of
 * three to five cards at the top of the chat. Good news only (a new friend, a friend's warning that saved it, young born, an
 * event survived, an order result they have not seen); never "I missed you", never "welcome back", never a loss. Skippable
 * (Skip, Close, Escape), no auto-advance (so reduced motion has nothing to respect), each card read out as it appears. The
 * last card ends on the next move: the server's "That's everything." and "Talk to Luna". Every word is the server's.
 *
 * `onSeen` fires once, when the stack is finished or dismissed (the server then does not offer these items again). Nothing
 * to show: no stack, and the chat is never delayed for it. A chat chunk only: the Ark page's own "while you were away" is
 * untouched, so nothing enters the page's static bundle.
 *
 * STACK-FIX (owner, 2026-12-21): in an animal's chat the stack holds only that animal's items (`lib/ark-cards/return-stack.ts`); the
 * cross-animal catch-up is the chat drawer's "While you were away" dialog (`ark-return-stack-dialog.tsx`), whose cards each carry their
 * own "Talk to {name}" (`itemTalk`) and which has no shared closing "Talk to" (`hideLastTalk`).
 */

import React, {useCallback, useEffect, useRef, useState} from "react";
import {ArkIcon} from "@/components/ark/ark-card-icons";
import ArkCardFace from "@/components/ark/ark-card-face";
import {arkMomentAgo} from "@/lib/ark-moments";
import {ARK_CARD_WORDS_EN, fillCardWords, type ArkCardWords} from "@/lib/ark-cards/words";
import type {ArkReturnStackCard, ArkStackItem} from "@/lib/ark-cards/types";

const FOCUS = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1";

export function ArkReturnStack({card, name, words = ARK_CARD_WORDS_EN, locale = "en", now = Date.now(), startAt = 0, onSeen, onClose, onTalk, itemTalk = null, hideLastTalk = false, ariaLabel}: {
    card: ArkReturnStackCard;
    name: string;
    words?: ArkCardWords;
    locale?: string;
    now?: number;
    /** The card it opens on (a fixture page's picture of the last one); 0 for the first. */
    startAt?: number;
    /** Finished or dismissed: tell the server (`ark_return_stack_seen_v1`). Called once. */
    onSeen: () => void;
    onClose: () => void;
    /** The last card's move: the chat with the keyboard up. */
    onTalk: () => void;
    /** Each card's own "Talk to {name}" (the drawer's stack, where the cards are about different animals); `can` says whether that animal's chat can be opened. */
    itemTalk?: {can: (item: ArkStackItem) => boolean; go: (item: ArkStackItem) => void} | null;
    /** The closing card draws no "Talk to" (the cards named their own animals). */
    hideLastTalk?: boolean;
    /** The region's name for a screen reader, when the server's sentence for the whole offer is not it. */
    ariaLabel?: string;
}) {
    const items = card.items;
    const total = items.length;
    // The index `total` is the closing card ("That's everything.").
    const [index, setIndex] = useState(Math.max(0, Math.min(total, startAt)));
    const root = useRef<HTMLElement | null>(null);
    const seen = useRef(false);

    const markSeen = useCallback(() => {
        if (seen.current) return;
        seen.current = true;
        onSeen();
    }, [onSeen]);
    const dismiss = useCallback(() => {
        markSeen();
        onClose();
    }, [markSeen, onClose]);
    const next = useCallback(() => setIndex((now) => Math.min(total, now + 1)), [total]);
    const previous = useCallback(() => setIndex((now) => Math.max(0, now - 1)), []);

    // The closing card means it was all read.
    useEffect(() => {
        if (index >= total) markSeen();
    }, [index, total, markSeen]);

    useEffect(() => {
        const onKey = (event: KeyboardEvent) => {
            const active = document.activeElement;
            if (!root.current?.contains(active) && active !== document.body) return;
            if (event.key === "ArrowRight") next();
            else if (event.key === "ArrowLeft") previous();
            else if (event.key === "Escape") dismiss();
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [next, previous, dismiss]);

    if (total === 0) return null;
    const last = index >= total;
    const item = last ? null : items[index]!;
    const when = item?.at ? arkMomentAgo(item.at, locale, now) : null;
    const talk = hideLastTalk ? undefined : card.last.actions.find((action) => action.type === "talk");
    const itemName = item?.animal?.name ?? name;
    const canTalkToItem = Boolean(item && itemTalk?.can(item));

    return (
        <section
            ref={root}
            role="region"
            aria-roledescription="carousel"
            aria-label={ariaLabel || card.a11y || fillCardWords(words.stack.label, {name})}
            className="relative flex w-full flex-col gap-2 overflow-hidden"
            style={{borderRadius: "var(--r-inline)", backgroundColor: "var(--ask-panel)", boxShadow: "inset 0 0 0 1px var(--ask-hairline)", padding: 12}}
            data-testid="return-stack"
            data-index={index}
        >
            <div className="flex items-center gap-1.5" aria-hidden="true" data-testid="return-progress">
                {Array.from({length: total + 1}, (_, position) => (
                    <i key={position} className={`block h-[3px] flex-1 rounded-full ${position <= index ? "bg-[rgb(var(--c-primary-text-400))]" : "bg-white/20"}`} />
                ))}
            </div>

            {/* Each card is announced as it appears. */}
            <div aria-live="polite" className="flex flex-col gap-2" data-testid="return-card">
                {item ? (
                    <>
                        <p className="sr-only">{fillCardWords(words.stack.card, {n: index + 1, total})} {item.a11y}</p>
                        <div className="flex items-center gap-2.5" aria-hidden="true">
                            {item.posterUrl ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img src={item.posterUrl} alt="" loading="lazy" decoding="async" className="block h-14 w-14 rounded-panel object-cover" />
                            ) : <ArkCardFace url={item.animal?.iconUrl ?? null} size={44} />}
                            {item.kindLabel ? <span className="text-[11px] font-bold uppercase leading-4 tracking-[0.1em] text-primary-400">{item.kindLabel}</span> : null}
                        </div>
                        <p aria-hidden="true" className="m-0 text-[15px] font-semibold leading-[21px] text-white">{item.text}</p>
                        <p aria-hidden="true" className="m-0 text-[11px] leading-4 text-ink-400">{[item.animal?.name ?? name, when].filter(Boolean).join(" · ")}</p>
                        {canTalkToItem ? (
                            <div>
                                <button type="button" onClick={() => {
                                    markSeen();
                                    itemTalk!.go(item);
                                }} className={`inline-flex min-h-[44px] items-center gap-1 rounded-full border border-[rgb(var(--c-primary-text-400))] px-4 text-[13px] font-bold text-primary-400 ${FOCUS}`} data-testid="return-item-talk">
                                    {fillCardWords(words.stack.talkTo, {name: itemName})}<ArkIcon.chevron size={12} />
                                </button>
                            </div>
                        ) : null}
                    </>
                ) : (
                    <p className="m-0 font-display text-[22px] font-extrabold uppercase leading-6 tracking-wide text-white">{card.last.text}</p>
                )}
            </div>

            <div className="flex items-center justify-between gap-2">
                <button type="button" onClick={previous} disabled={index === 0} aria-label={words.stack.previous} className={`grid h-11 w-11 place-items-center rounded-full text-ink-300 enabled:hover:text-white disabled:opacity-35 ${FOCUS}`}>
                    <ArkIcon.chevronBack size={16} />
                </button>
                <div className="flex items-center gap-1">
                    {last ? (
                        talk ? (
                            <button type="button" onClick={() => {
                                markSeen();
                                onTalk();
                            }} className={`inline-flex min-h-[44px] items-center gap-1 rounded-full border border-[rgb(var(--c-primary-text-400))] px-4 text-[13px] font-bold text-primary-400 ${FOCUS}`} data-testid="return-talk">
                                {talk.label}<ArkIcon.chevron size={12} />
                            </button>
                        ) : null
                    ) : (
                        <button type="button" onClick={next} className={`inline-flex min-h-[44px] items-center gap-1 rounded-full px-3 text-[13px] font-bold text-primary-400 ${FOCUS}`} data-testid="return-next">
                            {words.stack.next}<ArkIcon.chevron size={12} />
                        </button>
                    )}
                    <button type="button" onClick={dismiss} className={`inline-flex min-h-[44px] items-center px-3 text-[12px] font-semibold text-ink-300 hover:text-white ${FOCUS}`} data-testid="return-skip">
                        {card.skipLabel || words.stack.close}
                    </button>
                </div>
            </div>
        </section>
    );
}

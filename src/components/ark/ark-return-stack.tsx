"use client";

/**
 * The return stack (lane WEB-CARDS, FLOWS 2.8, DECISIONS-UX U5; behind `ark_return_stack`): when the person opens their
 * animal's chat after time away AND there are real moments worth telling, a compact Stories-style stack of up to five
 * cards at the top of the chat. Good news only and in that order (a new friend, a friend's warning that saved it, a young
 * born, an event survived, an order result they have not seen); never "I missed you", never "welcome back", never a loss
 * (a friend's death is told only when asked). Skippable (Close, Escape), no auto-advance (reduced motion respected: there
 * is none to respect), each card read out as it appears. The last card ends on the next move: "Talk to Luna".
 *
 * It reads the same rows as the story messages, so the two never disagree (the server picks them; CONTRACT-CARDS.md).
 * Nothing to show: no stack, and the chat is not delayed for it. A chat chunk only (the Ark page's own "while you were
 * away" is untouched, so nothing enters the page's static bundle).
 */

import React, {useCallback, useEffect, useRef, useState} from "react";
import {ArkIcon} from "@/components/ark/ark-card-icons";
import {arkMomentAgo} from "@/lib/ark-moments";
import {ARK_CARD_WORDS_EN, fillCardWords, type ArkCardWords} from "@/lib/ark-cards/words";
import type {ArkReturnCard} from "@/lib/ark-cards/types";

/** At most this many cards (3 to 5 is the design; one real moment is still a stack of one). */
export const RETURN_STACK_MAX = 5;

export function ArkReturnStack({cards, name, words = ARK_CARD_WORDS_EN, locale = "en", now = Date.now(), onClose, onTalk}: {
    cards: readonly ArkReturnCard[];
    name: string;
    words?: ArkCardWords;
    locale?: string;
    now?: number;
    onClose: () => void;
    /** The last card's move: the chat with the keyboard up. */
    onTalk: () => void;
}) {
    const shown = cards.slice(0, RETURN_STACK_MAX);
    const total = shown.length;
    // The index `total` is the closing card ("That's everything.").
    const [index, setIndex] = useState(0);
    const root = useRef<HTMLElement | null>(null);

    const next = useCallback(() => setIndex((now) => Math.min(total, now + 1)), [total]);
    const previous = useCallback(() => setIndex((now) => Math.max(0, now - 1)), []);

    useEffect(() => {
        const onKey = (event: KeyboardEvent) => {
            if (!root.current?.contains(document.activeElement) && document.activeElement !== document.body) return;
            if (event.key === "ArrowRight") next();
            else if (event.key === "ArrowLeft") previous();
            else if (event.key === "Escape") onClose();
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [next, previous, onClose]);

    if (total === 0) return null;
    const last = index >= total;
    const card = last ? null : shown[index]!;
    const when = card?.when ? arkMomentAgo(card.when, locale, now) : null;

    return (
        <section
            ref={root}
            role="region"
            aria-roledescription="carousel"
            aria-label={fillCardWords(words.stack.label, {name})}
            className="relative flex w-full flex-col gap-2 overflow-hidden"
            style={{borderRadius: "var(--r-panel)", backgroundColor: "var(--ask-panel)", padding: 12}}
            data-testid="return-stack"
            data-index={index}
        >
            <div className="flex items-center gap-1.5" aria-hidden="true" data-testid="return-progress">
                {Array.from({length: total + 1}, (_, position) => (
                    <i key={position} className={`block h-[3px] flex-1 rounded-full ${position <= index ? "bg-[rgb(var(--c-primary-text-400))]" : "bg-white/20"}`} />
                ))}
                <button type="button" onClick={onClose} aria-label={words.stack.close} className="-my-3 -mr-2 ml-1 grid h-11 w-11 shrink-0 place-items-center text-ink-300 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1">
                    <ArkIcon.close size={14} />
                </button>
            </div>

            {/* Each card is announced as it appears. */}
            <div aria-live="polite" className="flex flex-col gap-2" data-testid="return-card">
                {card ? (
                    <>
                        <p className="sr-only">{fillCardWords(words.stack.card, {n: index + 1, total})}</p>
                        {card.still ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={card.still.url} alt="" width={card.still.width} height={card.still.height} loading="lazy" decoding="async" className="block w-full max-w-[360px] object-cover" style={{borderRadius: "var(--r-panel)", aspectRatio: "16 / 10"}} />
                        ) : null}
                        <p className="m-0 text-[15px] font-semibold leading-[21px] text-white">{card.text}</p>
                        <p className="m-0 text-[11px] leading-4 text-ink-400">{[name, when].filter(Boolean).join(" · ")}</p>
                    </>
                ) : (
                    <>
                        <p className="m-0 font-display text-[22px] font-extrabold uppercase leading-6 tracking-wide text-white">{words.stack.done}</p>
                    </>
                )}
            </div>

            <div className="flex items-center justify-between gap-2">
                <button type="button" onClick={previous} disabled={index === 0} aria-label={words.stack.previous} className="grid h-11 w-11 place-items-center rounded-full text-ink-300 enabled:hover:text-white disabled:opacity-35 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1">
                    <ArkIcon.chevronBack size={16} />
                </button>
                {last ? (
                    <button type="button" onClick={onTalk} className="inline-flex min-h-[44px] items-center gap-1 rounded-full border border-[rgb(var(--c-primary-text-400))] px-4 text-[13px] font-bold text-primary-text-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2" data-testid="return-talk">
                        {fillCardWords(words.stack.talk, {name})}<ArkIcon.chevron size={12} />
                    </button>
                ) : (
                    <button type="button" onClick={next} className="inline-flex min-h-[44px] items-center gap-1 rounded-full px-3 text-[13px] font-bold text-primary-text-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2" data-testid="return-next">
                        {words.stack.next}<ArkIcon.chevron size={12} />
                    </button>
                )}
            </div>
        </section>
    );
}

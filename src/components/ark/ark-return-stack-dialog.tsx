"use client";

/**
 * "While you were away", the chat drawer's neutral place for the return stack (lane STACK-FIX, owner 2026-12-21). The stack
 * (`ark_return_stack_v1`) is about all the person's animals, so inside one animal's chat only that animal's items show; the rest wait here.
 * A row at the top of the drawer, only while unseen items exist (any animal): the first one's animal face, the words, a count. A tap opens
 * the full unseen stack in a modal dialog (focus moves in and stays in, Escape, Skip and a tap on the backdrop close it); every card names
 * its animal (face, name, time) and has its own "Talk to {name}", which opens that animal's chat and closes the dialog. Finishing or
 * dismissing it marks all its items seen (on this device, and with the server once nothing is left unseen). A chat chunk only.
 */

import React, {useCallback, useEffect, useRef, type KeyboardEvent as ReactKeyboardEvent} from "react";
import ArkCardFace from "@/components/ark/ark-card-face";
import {ArkReturnStack} from "@/components/ark/ark-return-stack";
import {ARK_CARD_WORDS_EN, type ArkCardWords} from "@/lib/ark-cards/words";
import type {ArkReturnStackCard, ArkStackItem} from "@/lib/ark-cards/types";

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** The drawer's top row: the first unseen item's animal, "While you were away", how many. Draws nothing without a stack. */
export function ArkWhileAwayRow({card, words = ARK_CARD_WORDS_EN, onOpen}: {card: ArkReturnStackCard | null; words?: ArkCardWords; onOpen: () => void}) {
    if (!card || card.items.length === 0) return null;
    const first = card.items[0]!;
    const count = card.items.length;
    return (
        <button
            type="button"
            onClick={onOpen}
            aria-haspopup="dialog"
            aria-label={`${words.stack.away}, ${count}`}
            className="mx-2 mt-2 flex min-h-[56px] w-[calc(100%-1rem)] items-center gap-3 rounded-[var(--r-inline)] bg-white/[0.06] px-3 py-2 text-left transition-colors hover:bg-white/[0.1] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1"
            data-testid="chat-menu-away"
        >
            <ArkCardFace url={first.animal?.iconUrl ?? null} size={40} />
            <span className="min-w-0 flex-1 truncate text-[15px] font-semibold leading-5 text-white">{words.stack.away}</span>
            <span aria-hidden="true" className="grid h-6 min-w-6 place-items-center rounded-full bg-[rgb(var(--c-primary-text-400))] px-1.5 text-[12px] font-bold leading-4 text-black" data-testid="chat-menu-away-count">{count}</span>
        </button>
    );
}

export function ArkReturnStackDialog({card, words = ARK_CARD_WORDS_EN, locale = "en", canTalk, onTalk, onSeen, onClose}: {
    card: ArkReturnStackCard;
    words?: ArkCardWords;
    locale?: string;
    /** Whether that animal's chat can be opened from here (it is one of their animals in this list). */
    canTalk: (item: ArkStackItem) => boolean;
    /** Opens that animal's chat; the dialog closes too. */
    onTalk: (item: ArkStackItem) => void;
    /** Finished or dismissed, by any way out: all its items are seen. Called once. */
    onSeen: () => void;
    onClose: () => void;
}) {
    const panel = useRef<HTMLDivElement | null>(null);
    const seen = useRef(false);
    const closed = useRef(false);
    const markSeen = useCallback(() => {
        if (seen.current) return;
        seen.current = true;
        onSeen();
    }, [onSeen]);
    const close = useCallback(() => {
        if (closed.current) return;
        closed.current = true;
        onClose();
    }, [onClose]);
    const dismiss = useCallback(() => {
        markSeen();
        close();
    }, [markSeen, close]);

    // Focus in on open, back to what opened it on close.
    useEffect(() => {
        const previous = document.activeElement as HTMLElement | null;
        panel.current?.focus();
        return () => {
            window.setTimeout(() => previous?.focus?.(), 0);
        };
    }, []);

    // Escape closes (and says it was seen); Tab stays inside. The menu behind never hears either.
    const onKeyDown = useCallback((event: ReactKeyboardEvent<HTMLDivElement>) => {
        if (event.key === "Escape") {
            event.stopPropagation();
            dismiss();
            return;
        }
        if (event.key !== "Tab") return;
        // (Only Escape and Tab are kept from the menu behind; the arrows reach the stack.)
        event.stopPropagation();
        const root = panel.current;
        if (!root) return;
        const focusable = Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((node) => node.offsetParent !== null || node === document.activeElement);
        if (focusable.length === 0) {
            event.preventDefault();
            root.focus();
            return;
        }
        const first = focusable[0]!;
        const last = focusable[focusable.length - 1]!;
        const active = document.activeElement;
        if (event.shiftKey && (active === first || active === root)) {
            event.preventDefault();
            last.focus();
        } else if (!event.shiftKey && active === last) {
            event.preventDefault();
            first.focus();
        }
    }, [dismiss]);

    return (
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label={words.stack.away} onKeyDown={onKeyDown} data-testid="return-away-dialog">
            <button type="button" tabIndex={-1} aria-label={words.stack.close} className="absolute inset-0 bg-black/70" onClick={dismiss} data-testid="return-away-backdrop" />
            <div ref={panel} tabIndex={-1} className="relative w-full max-w-[420px] outline-none">
                <ArkReturnStack
                    card={card}
                    name=""
                    words={words}
                    locale={locale}
                    ariaLabel={words.stack.away}
                    hideLastTalk
                    itemTalk={{
                        can: canTalk,
                        go: (item) => {
                            markSeen();
                            onTalk(item);
                            close();
                        }
                    }}
                    onSeen={markSeen}
                    onClose={close}
                    onTalk={dismiss}
                />
            </div>
        </div>
    );
}


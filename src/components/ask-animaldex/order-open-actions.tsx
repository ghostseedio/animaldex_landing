"use client";

/**
 * An open order's own buttons ("Watch live", "Do a Trial"): what this chat can do of them, as iOS (`order.actions.filter(canDo)`). Above
 * "Do a Trial" stands why (the owner, 26 December 2026): its animal's chance of reaching old age now and with Trials, in the words and
 * from the read the Ark's own panel has (`ark-around-me`, `survival`), the same read as the map above it, so nothing is asked twice.
 * Without that read, or when a Trial today no longer counts, the link stands alone, as the server words it.
 */

import React, {useContext} from "react";
import {useMatchWords, useShellLocale} from "@/app/[locale]/(authenticated)/app/_components/app-shell-chrome";
import Link from "@/app/[locale]/_components/link";
import {AnimalChatBlockContext} from "@/components/ask-animaldex/animal-chat-blocks";
import {ArkIcon} from "@/components/ark/ark-card-icons";
import {useArkAround} from "@/components/ark/use-ark-around";
import {ARK_OLD_AGE_TINT, arkTrialReason} from "@/lib/ark-panel-lines";
import type {ArkCardAction} from "@/lib/ark-cards/types";

const ORDER_ACTION = "inline-flex min-h-[44px] items-center gap-1 text-[13px] font-bold text-primary-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2";

/** An open order's "Do a Trial": the button that says the survival read's own `ask`, or the only one that says anything (the server puts no other there). */
export function orderTrialAction(actions: readonly ArkCardAction[], ask: string | null = null): ArkCardAction | null {
    const says = actions.filter((action) => action.type === "send_message" && Boolean(action.text));
    return says.find((action) => action.text === ask) ?? (says.length === 1 ? says[0] : null);
}

export default function OrderOpenActions({actions, onSend, hrefOf}: {
    actions: readonly ArkCardAction[];
    /** Sends the person's own message; null: this chat cannot, and no such button is drawn. */
    onSend: ((text: string) => void) | null;
    hrefOf: (action: ArkCardAction) => string | null;
}) {
    const context = useContext(AnimalChatBlockContext);
    const words = useMatchWords();
    const locale = useShellLocale();
    const offersTrial = onSend !== null && actions.some((action) => action.type === "send_message" && Boolean(action.text));
    const {read} = useArkAround(offersTrial ? context?.captureId ?? null : null, locale);
    const survival = read?.survival ?? null;
    const trial = offersTrial ? orderTrialAction(actions, survival?.ask) : null;
    const reason = trial ? arkTrialReason(survival, words, locale) : null;
    const drawn = actions.map((action) => {
        if (action.type === "send_message") {
            return onSend && action.text ? <button key={action.label} type="button" className={ORDER_ACTION} onClick={() => onSend(action.text!)} data-testid="order-open-action">{action === trial && reason ? reason.button : action.label}<ArkIcon.chevron size={12} /></button> : null;
        }
        if (action.type === "open_ark" || action.type === "open_animal") {
            const href = hrefOf(action);
            return href ? <Link key={action.label} href={href} className={ORDER_ACTION} data-testid="order-open-action">{action.label}<ArkIcon.chevron size={12} /></Link> : null;
        }
        return null;
    }).filter(Boolean);
    if (drawn.length === 0) return null;
    return (
        <div className="border-t border-white/10 pt-1" data-testid="order-open-actions">
            {reason?.lines ? (
                <div className="flex flex-col items-end gap-0.5 pt-1.5 text-end text-[12px] font-semibold leading-4" data-testid="order-trial-reason">
                    <p className="m-0 text-ink-100">
                        <span className="me-1.5 inline-block align-[-2px]" style={{color: ARK_OLD_AGE_TINT[reason.lines.tone]}} aria-hidden="true"><ArkIcon.heart size={12} /></span>
                        {reason.lines.now}
                    </p>
                    <p className="m-0 text-primary-400">{reason.lines.habit}</p>
                </div>
            ) : null}
            <div className="flex flex-wrap items-center justify-end gap-x-4">{drawn}</div>
        </div>
    );
}

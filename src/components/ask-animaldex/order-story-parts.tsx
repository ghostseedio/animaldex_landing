import React from "react";
import {OrderIcon, storyChipIcon, storyChipTone} from "@/components/ask-animaldex/order-icons";
import type {DealStatus} from "@/lib/ark-cards/order-deals";
import type {ArkOrderDeal, ArkOrderLive, ArkOrderMoment, ArkStoryChips} from "@/lib/ark-cards/types";

/**
 * The order story's pieces (lane ORDER-EXPERIENCE, iOS `ArkOrderStoryViews.swift`): what is around the animal now and what
 * changed for real (chips), the beat it is doing now (the live line), the moment teased on the poster, the deal and the
 * replay's end card. Every word is the server's, in the animal's voice; nothing is invented here. Presentational and pure over
 * props, so a unit test renders them without a page. Each fact is a SHAPE and a word (a claw, a heart), never colour alone.
 */

const FOCUS = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2";
const ACCENT_TEXT = "text-primary-400";
/** The accent over a picture (the page's own green steps down in the light theme; over a dark wash the lime stays). */
const ACCENT_ON_IMAGE = "text-[#a7f432]";
const FILLED_BUTTON = `inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-primary-400 px-4 text-[13px] font-bold leading-4 text-canvas-950 ${FOCUS}`;

/**
 * A titled row of fact chips: "Right now · Lion nearby · I'm tired today" (an open order) or "What changed · New friend: Mallard ·
 * Our first adventure" (a result). `onImage` is for chips drawn over a picture (the replay's end card): literal white on a dark
 * wash, so they read over any frame in either theme.
 */
export function StoryChips({chips, onImage = false, testId = "order-story-chips"}: {chips: ArkStoryChips; onImage?: boolean; testId?: string}) {
    return (
        <div role="group" aria-label={chips.title} className="flex flex-col gap-1.5" data-testid={testId}>
            <p aria-hidden="true" className={`m-0 text-[11px] font-bold leading-4 ${onImage ? "text-[#ffffff]/70" : "text-ink-400"}`}>{chips.title}</p>
            <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
                {chips.items.map((item) => {
                    const Icon = storyChipIcon(item.icon);
                    const tone = storyChipTone(item.icon);
                    return (
                        <li
                            key={`${item.key}|${item.text}`}
                            className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-semibold leading-4 ${onImage ? "bg-black/55 text-[#ffffff]" : "bg-white/[0.06] text-white"}`}
                            style={{boxShadow: onImage ? "inset 0 0 0 1px rgba(255, 255, 255, 0.22)" : "inset 0 0 0 1px var(--ask-hairline)"}}
                            data-icon={item.icon}
                        >
                            <span aria-hidden="true" className={`shrink-0 ${onImage ? (tone === "good" ? ACCENT_ON_IMAGE : "text-[#ffffff]/80") : tone === "good" ? ACCENT_TEXT : tone === "caution" ? "text-ink-100" : "text-ink-300"}`}><Icon size={11} /></span>
                            {item.text}
                        </li>
                    );
                })}
            </ul>
        </div>
    );
}

/**
 * While it acts: the beat it is doing now, in its own voice ("Creeping in, low and quiet…"), with a live dot; the line changes in
 * place as the room's beats arrive (the card is read every 3 s meanwhile). A status, said politely; the dot pulses only where
 * motion is welcome.
 */
export function LiveLine({live}: {live: ArkOrderLive}) {
    return (
        <p role="status" aria-live="polite" aria-atomic="true" className="m-0 flex items-start gap-2 text-[13px] font-semibold italic leading-5 text-white" data-testid="order-live" data-kind={live.kind}>
            <span aria-hidden="true" className="mt-[7px] block h-[7px] w-[7px] shrink-0 rounded-full bg-[rgb(var(--c-primary-text-400))] motion-safe:animate-pulse" />
            <span>{"\u201C"}{live.text}{"\u201D"}</span>
        </p>
    );
}

/**
 * On the replay's poster: "The moment · Whoa… so dizzy…" (a real beat), so the payoff is promised before the tap. Phrasing content
 * only (spans), since it sits inside the poster's button.
 */
export function MomentTeaser({moment}: {moment: ArkOrderMoment}) {
    return (
        <span className="flex max-w-full flex-col gap-px rounded-inline bg-black/60 px-2.5 py-1.5 text-left text-[#ffffff]" data-testid="order-moment-teaser">
            <span className={`inline-flex items-center gap-1 text-[11px] font-bold leading-4 ${ACCENT_ON_IMAGE}`}>
                <OrderIcon.sparkles size={11} />{moment.title}
            </span>
            <span className="line-clamp-2 text-[12px] font-semibold leading-4">{moment.text}</span>
        </span>
    );
}

/** Drawn over the poster when the replay has ended: what changed for real, on a dark fade so it reads over any picture. */
export function ReplayEndCard({changed}: {changed: ArkStoryChips}) {
    return (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 px-3 pb-3 pt-10" style={{background: "linear-gradient(to bottom, rgba(0, 0, 0, 0), rgba(0, 0, 0, 0.78))"}} data-testid="order-replay-end-card">
            <StoryChips chips={changed} onImage testId="order-replay-end-changed" />
        </div>
    );
}

/**
 * A refusal (or a tired partial) for a real need: the animal's proposal, "Let me eat first, then I'll do it", with "OK, deal".
 * One tap sends the need as the person's own message; once that order has settled the card offers the original order as the next
 * tap ("Now: spin 10 times"). Between the two, the agreement stays visible, quiet. Without a way to send (`onAgree` null, a card
 * that is only looked at) it is the words alone.
 */
export function DealView({deal, status, onAgree, onThen}: {deal: ArkOrderDeal; status: DealStatus; onAgree: (() => void) | null; onThen: (() => void) | null}) {
    return (
        <div className="flex flex-col items-start gap-2" data-testid="order-deal" data-status={status}>
            <p className="m-0 text-[13px] italic leading-5 text-white">{deal.text}</p>
            {onAgree && status === "offer" ? (
                <button type="button" className={FILLED_BUTTON} onClick={onAgree} data-testid="order-deal-agree">{deal.label}</button>
            ) : null}
            {onThen && status === "then" ? (
                <button type="button" className={FILLED_BUTTON} onClick={onThen} data-testid="order-deal-then">{deal.thenLabel}</button>
            ) : null}
            {status === "agreed" ? (
                // Agreed, waiting for the first step to settle: the mark stays, quiet, so the promise is visible.
                <p className="m-0 inline-flex items-center gap-1.5 text-[12px] font-bold leading-4 text-ink-400" data-testid="order-deal-agreed">
                    <span aria-hidden="true"><OrderIcon.checkCircle size={14} /></span>{deal.label}
                </p>
            ) : null}
        </div>
    );
}

/** On the first step's own card ("Go and eat something first", done): the deal's second step, one tap away. */
export function DealFollowUp({label, onClick}: {label: string; onClick: () => void}) {
    return (
        <div>
            <button type="button" className={FILLED_BUTTON} onClick={onClick} data-testid="order-deal-followup">{label}</button>
        </div>
    );
}

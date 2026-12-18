"use client";

/**
 * The needs and mood strip, and the sheet it opens (lane WEB-CARDS, FLOWS 2.2, DECISIONS-UX U3; CONTRACT-CARDS §6.1): under
 * the animal's name in the chat, four icons, each a distinct SHAPE with the server's one-word state (a leaf: Hungry; an eye:
 * Calm; a bolt: Rested; an ear: Believes your warnings). Never numbers, never percentages. A tap opens the sheet in place
 * (a band list, not a card): hunger, fear and energy as three pips (more is better) with the one-line detail ("Last ate · 3 h
 * ago"), and trust in WORDS ONLY, present only once the person has warned this animal. Fear is the present only ("a wolf is
 * near"), never a forecast. Hidden entirely when the animal is not aboard, the read cannot be used, or the switch is off.
 */

import React, {useId, useState} from "react";
import {ArkIcon, type ArkIconName} from "@/components/ark/ark-card-icons";
import {arkMomentAgo} from "@/lib/ark-moments";
import {ARK_CARD_WORDS_EN, fillCardWords, type ArkCardWords} from "@/lib/ark-cards/words";
import type {ArkCardAction, ArkNeedItem, ArkNeedsCard} from "@/lib/ark-cards/types";

const ICON: Record<ArkNeedItem["key"], ArkIconName> = {hunger: "hunger", fear: "fear", energy: "energy", trust: "listening"};
const FOCUS = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1";

/** "Last ate · 3 h ago": the server's text and, when it sent a time, the relative time (the server sends no date words). */
export function needDetail(item: ArkNeedItem, locale: string, now: number): string | null {
    if (!item.detail) return null;
    const age = item.detail.at ? arkMomentAgo(item.detail.at, locale, now) : null;
    return age ? `${item.detail.text} · ${age}` : item.detail.text;
}

function Pips({item}: {item: ArkNeedItem}) {
    if (item.pips === null || item.of === null) return null;
    return (
        <span aria-hidden="true" className="inline-flex items-center gap-[2px] text-primary-400" data-n={item.pips}>
            {Array.from({length: item.of}, (_, index) => (
                <i key={index} className={`block h-[9px] w-[5px] rounded-full border border-current ${index < item.pips! ? "bg-current" : ""}`} />
            ))}
        </span>
    );
}

export function NeedsStrip({card, words = ARK_CARD_WORDS_EN, open, onToggle, panelId, stale = false}: {
    card: ArkNeedsCard;
    words?: ArkCardWords;
    open: boolean;
    onToggle: () => void;
    panelId?: string;
    /** The values are the last known ones (offline): shown quietly, not hidden. */
    stale?: boolean;
}) {
    return (
        <ul
            aria-label={fillCardWords(words.needs.strip, {name: card.animal.name})}
            className={`m-0 flex list-none flex-wrap items-center gap-x-3 gap-y-1 border-b border-[color:var(--ask-hairline)] px-4 py-1 ${stale ? "opacity-70" : ""}`}
            data-testid="needs-strip"
        >
            {card.items.map((item) => {
                const Icon = ArkIcon[ICON[item.key]];
                return (
                    <li key={item.key}>
                        <button
                            type="button"
                            onClick={onToggle}
                            aria-expanded={open}
                            aria-controls={panelId}
                            aria-label={item.a11y}
                            className={`flex min-h-[44px] items-center gap-1.5 rounded-pill px-1 text-[11px] font-semibold leading-4 text-ink-300 hover:text-white ${FOCUS}`}
                            data-testid={`need-${item.key}`}
                            data-tone={item.tone ?? ""}
                        >
                            <span aria-hidden="true" className="text-primary-400"><Icon size={16} /></span>
                            <span aria-hidden="true">{item.word}</span>
                        </button>
                    </li>
                );
            })}
        </ul>
    );
}

/** The need rows of the sheet: icon, label, three pips, the server's word and its one-line detail. Reused by the Ark pill's "Right now". */
export function NeedsRows({card, locale = "en", now = Date.now(), edge = "px-4"}: {card: ArkNeedsCard; locale?: string; now?: number; /** The rows' side padding. */ edge?: string}) {
    return (
        <ul className="m-0 list-none p-0">
            {card.items.map((item) => {
                const Icon = ArkIcon[ICON[item.key]];
                const detail = needDetail(item, locale, now);
                return (
                    <li key={item.key} className={`flex items-center gap-3 border-b border-[color:var(--ask-hairline)] ${edge} py-2.5 last:border-b-0`} aria-label={item.a11y} data-testid={`needs-row-${item.key}`}>
                        <span aria-hidden="true" className="text-primary-400"><Icon size={18} /></span>
                        <span aria-hidden="true" className="w-[76px] shrink-0 text-[12px] font-semibold leading-4 text-white">{item.label}</span>
                        <Pips item={item} />
                        <span aria-hidden="true" className="flex min-w-0 flex-1 flex-col text-[12px] leading-4 text-ink-200">
                            <span className="font-semibold">{item.word}</span>
                            {detail ? <span className="text-ink-400">{detail}</span> : null}
                        </span>
                    </li>
                );
            })}
        </ul>
    );
}

export function NeedsSheet({card, words = ARK_CARD_WORDS_EN, id, locale = "en", now = Date.now(), offline = false, onTalk, onClose}: {
    card: ArkNeedsCard;
    words?: ArkCardWords;
    id?: string;
    locale?: string;
    now?: number;
    offline?: boolean;
    /** The card's `talk` action: focuses the composer. Null: no button. */
    onTalk?: ((action: ArkCardAction) => void) | null;
    onClose?: (() => void) | null;
}) {
    const age = card.updatedAt ? arkMomentAgo(card.updatedAt, locale, now) : null;
    const talk = card.actions.find((action) => action.type === "talk");
    return (
        <section id={id} aria-label={card.title} className="border-b border-[color:var(--ask-hairline)]" data-testid="needs-sheet">
            <div className="flex items-center justify-between bg-white/[0.04] px-4 py-1">
                <h3 className="m-0 text-[10px] font-bold uppercase tracking-[0.12em] text-ink-300">{card.title}</h3>
                <span className="flex items-center gap-1 text-[11px] leading-4 text-ink-400">
                    {offline ? <span role="status">{words.needs.offline}</span> : age ? <span>{fillCardWords(words.needs.updated, {age})}</span> : null}
                    {onClose ? <button type="button" onClick={onClose} aria-label={words.needs.close} className={`grid h-11 w-11 place-items-center text-ink-300 ${FOCUS}`}><ArkIcon.close size={14} /></button> : null}
                </span>
            </div>
            <NeedsRows card={card} locale={locale} now={now} />
            {talk && onTalk ? (
                <div className="flex flex-wrap items-center gap-3 px-4 py-2">
                    <button type="button" onClick={() => onTalk(talk)} className="inline-flex min-h-[44px] items-center text-[13px] font-semibold text-ink-200 underline underline-offset-2" data-testid="needs-talk">{talk.label}</button>
                </div>
            ) : null}
        </section>
    );
}

/** The strip with its sheet: one tap opens the sheet in place, another (or Close) puts it away. Nothing when there is no card. */
export default function BondNeeds({card, words = ARK_CARD_WORDS_EN, locale = "en", stale = false, onTalk = null, defaultOpen = false, now}: {
    card: ArkNeedsCard | null;
    /** The sheet starts open (a fixture page's picture). */
    defaultOpen?: boolean;
    /** A pinned clock (a fixture page); left out: now. */
    now?: number;
    words?: ArkCardWords;
    locale?: string;
    stale?: boolean;
    onTalk?: ((action: ArkCardAction) => void) | null;
}) {
    const [open, setOpen] = useState(defaultOpen);
    const id = useId();
    if (!card || card.items.length === 0) return null;
    return (
        <div data-testid="needs">
            <NeedsStrip card={card} words={words} open={open} onToggle={() => setOpen((now) => !now)} panelId={id} stale={stale} />
            {open ? <NeedsSheet card={card} words={words} id={id} locale={locale} now={now} offline={stale} onTalk={onTalk} onClose={() => setOpen(false)} /> : null}
        </div>
    );
}

"use client";

/**
 * The needs and mood strip, and the sheet it opens (lane WEB-CARDS, FLOWS 2.2, DECISIONS-UX U3): under the animal's name
 * in the chat, four icons, each a distinct SHAPE with a one-word state (a leaf: Hungry; an eye: Calm; a bolt: Rested; an
 * ear: Listens). Never numbers, never percentages. A tap opens the sheet in place (a band list, not a card): hunger,
 * fear and energy in three steps (more pips is better) with the one-line reason, and trust in WORDS ONLY, shown only once
 * the person has given a warning ("Believes your warnings"). Fear is about the present ("a wolf is near"), never a
 * forecast (decision 389). Hidden entirely when the animal is not aboard, the data cannot be read, or `ark_needs_ui` is off.
 */

import React, {useId, useState} from "react";
import {ArkIcon, type ArkIconName} from "@/components/ark/ark-card-icons";
import {arkMomentAgo} from "@/lib/ark-moments";
import {ARK_CARD_WORDS_EN, fillCardWords, type ArkCardWords} from "@/lib/ark-cards/words";
import type {ArkNeedsView} from "@/lib/ark-cards/types";

type NeedKey = "hunger" | "fear" | "energy" | "listening";

const ICON: Record<NeedKey, ArkIconName> = {hunger: "hunger", fear: "fear", energy: "energy", listening: "listening"};

/** The need's name in the reader's words. */
export function needName(key: NeedKey, words: ArkCardWords): string {
    return words.needs[key];
}

/** The band's word: `hunger0`…`listening2`. */
export function needState(key: NeedKey, band: 0 | 1 | 2, words: ArkCardWords, short = false): string {
    const record = words.needs as Record<string, string>;
    return record[`${short && key === "listening" ? "listeningShort" : key}${band}`] ?? "";
}

/** The items that show: hunger, fear, energy, and trust only once the person has given a warning. */
export function needsItems(needs: ArkNeedsView): Array<{key: NeedKey; band: 0 | 1 | 2; why: string | null}> {
    const items: Array<{key: NeedKey; band: 0 | 1 | 2; why: string | null}> = [
        {key: "hunger", band: needs.hunger.band, why: needs.hunger.why},
        {key: "fear", band: needs.fear.band, why: needs.fear.why},
        {key: "energy", band: needs.energy.band, why: needs.energy.why}
    ];
    if (needs.listening) items.push({key: "listening", band: needs.listening.band, why: null});
    return items;
}

/** "Hunger: hungry. Last ate this morning." */
export function needLabel(item: {key: NeedKey; band: 0 | 1 | 2; why: string | null}, words: ArkCardWords): string {
    const need = needName(item.key, words);
    const state = needState(item.key, item.band, words);
    return item.why ? fillCardWords(words.needs.itemWhy, {need, state, why: item.why}) : fillCardWords(words.needs.item, {need, state});
}

/** More pips is better: 3 for the best band, 1 for the one that needs attention. Trust has none (words only). */
export function needPips(band: 0 | 1 | 2): number {
    return 3 - band;
}

function Pips({n}: {n: number}) {
    return (
        <span aria-hidden="true" className="inline-flex items-center gap-[2px]" data-n={n}>
            {[0, 1, 2].map((index) => (
                <i key={index} className={`block h-[9px] w-[5px] rounded-[1px] border border-current ${index < n ? "bg-current" : ""}`} />
            ))}
        </span>
    );
}

export function NeedsStrip({needs, name, words = ARK_CARD_WORDS_EN, open, onToggle, panelId, stale = false}: {
    needs: ArkNeedsView;
    name: string;
    words?: ArkCardWords;
    open: boolean;
    onToggle: () => void;
    panelId?: string;
    /** The values are the last known ones (offline): shown quietly, not hidden. */
    stale?: boolean;
}) {
    const items = needsItems(needs);
    return (
        <ul
            aria-label={fillCardWords(words.needs.strip, {name})}
            className={`m-0 flex list-none flex-wrap items-center gap-x-3 gap-y-1 border-b border-[color:var(--ask-hairline)] px-4 py-1.5 ${stale ? "opacity-70" : ""}`}
            data-testid="needs-strip"
        >
            {items.map((item) => {
                const Icon = ArkIcon[ICON[item.key]];
                return (
                    <li key={item.key}>
                        <button
                            type="button"
                            onClick={onToggle}
                            aria-expanded={open}
                            aria-controls={panelId}
                            aria-label={needLabel(item, words)}
                            className="flex min-h-[44px] items-center gap-1.5 rounded-md px-1 text-[11px] font-semibold leading-4 text-ink-300 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1"
                            data-testid={`need-${item.key}`}
                            data-band={item.band}
                        >
                            <span aria-hidden="true" className="text-primary-text-400"><Icon size={16} /></span>
                            <span aria-hidden="true">{needState(item.key, item.band, words, true)}</span>
                        </button>
                    </li>
                );
            })}
        </ul>
    );
}

export function NeedsSheet({needs, name, words = ARK_CARD_WORDS_EN, id, locale = "en", now = Date.now(), offline = false, onNext, onTalk, onClose}: {
    needs: ArkNeedsView;
    name: string;
    words?: ArkCardWords;
    id?: string;
    locale?: string;
    now?: number;
    offline?: boolean;
    /** The sheet's next move ("Go find food"): sent as the person's message. */
    onNext?: ((say: string) => void) | null;
    onTalk?: (() => void) | null;
    onClose?: (() => void) | null;
}) {
    const items = needsItems(needs);
    const age = needs.asOf ? arkMomentAgo(needs.asOf, locale, now) : null;
    return (
        <section id={id} aria-label={fillCardWords(words.needs.title, {name})} className="border-b border-[color:var(--ask-hairline)]" data-testid="needs-sheet">
            <div className="flex items-center justify-between bg-white/[0.04] px-4 py-2">
                <h3 className="m-0 text-[10px] font-bold uppercase tracking-[0.12em] text-ink-300">{fillCardWords(words.needs.title, {name})}</h3>
                <span className="flex items-center gap-3 text-[11px] leading-4 text-ink-400">
                    {offline ? <span role="status">{words.needs.offline}</span> : age ? <span>{fillCardWords(words.needs.updated, {age})}</span> : null}
                    {onClose ? <button type="button" onClick={onClose} aria-label={words.needs.close} className="grid h-11 w-11 place-items-center text-ink-300"><ArkIcon.close size={14} /></button> : null}
                </span>
            </div>
            <ul className="m-0 list-none p-0">
                {items.map((item) => {
                    const Icon = ArkIcon[ICON[item.key]];
                    return (
                        <li key={item.key} className="flex items-center gap-3 border-b border-[color:var(--ask-hairline)] px-4 py-2.5 last:border-b-0" aria-label={needLabel(item, words)} data-testid={`needs-row-${item.key}`}>
                            <span aria-hidden="true" className="text-primary-text-400"><Icon size={18} /></span>
                            <span aria-hidden="true" className="w-[72px] shrink-0 text-[12px] font-semibold leading-4 text-white">{needName(item.key, words)}</span>
                            {item.key === "listening" ? null : <span className="text-primary-text-400"><Pips n={needPips(item.band)} /></span>}
                            <span aria-hidden="true" className="flex min-w-0 flex-1 flex-col text-[12px] leading-4 text-ink-200">
                                <span className="font-semibold">{needState(item.key, item.band, words)}</span>
                                {item.why ? <span className="text-ink-400">{item.why}</span> : null}
                            </span>
                        </li>
                    );
                })}
            </ul>
            {(needs.next && onNext) || onTalk ? (
                <div className="flex flex-wrap items-center gap-3 px-4 py-2.5">
                    {needs.next && onNext ? (
                        <button type="button" onClick={() => onNext(needs.next!.say)} className="inline-flex min-h-[44px] items-center rounded-full border border-[rgb(var(--c-primary-text-400))] px-4 text-[13px] font-bold text-primary-text-400" data-testid="needs-next">{needs.next.label}</button>
                    ) : null}
                    {onTalk ? <button type="button" onClick={onTalk} className="inline-flex min-h-[44px] items-center text-[13px] font-semibold text-ink-200 underline underline-offset-2">{fillCardWords(words.circle.talkTo, {name})}</button> : null}
                </div>
            ) : null}
        </section>
    );
}

/** The strip with its sheet: one tap opens the sheet in place, another (or Close) puts it away. */
export default function BondNeeds({needs, name, words = ARK_CARD_WORDS_EN, locale = "en", stale = false, onNext = null, onTalk = null}: {
    needs: ArkNeedsView | null;
    name: string;
    words?: ArkCardWords;
    locale?: string;
    stale?: boolean;
    onNext?: ((say: string) => void) | null;
    onTalk?: (() => void) | null;
}) {
    const [open, setOpen] = useState(false);
    const id = useId();
    // Hidden entirely: nothing read, the animal not aboard (zoo, recovering, gone).
    if (!needs || !needs.aboard) return null;
    return (
        <div data-testid="needs">
            <NeedsStrip needs={needs} name={name} words={words} open={open} onToggle={() => setOpen((now) => !now)} panelId={id} stale={stale} />
            {open ? <NeedsSheet needs={needs} name={name} words={words} id={id} locale={locale} offline={stale} onNext={onNext} onTalk={onTalk} onClose={() => setOpen(false)} /> : null}
        </div>
    );
}

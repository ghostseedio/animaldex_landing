"use client";

/**
 * The focus panel over the Ark (iOS ArkFocusHost / ArkFocusPanel; the web-match pass, 2026-12-19): the Ark opened on one animal is about that
 * animal. The camera is already on it (the panel's scene flies to the chat's animal: `ark-panel.tsx`), and this sheet sits over the foot of the world
 * with three heights (a peek of who it is and what to do, half, and nearly the whole panel; a tap on the handle steps through them), and can be put
 * away to a small pill with its art and name. It holds the sections of `ark-focus-sections.tsx` in the owner's order, and the others of its kind to step through (‹ 2 of 5 ›). "Talk" steps back to the chat
 * where the panel covers it (a phone); "Give an order" asks the chat to open its message bar for one (nothing is sent without a tap). Lazy: the
 * Ark page's static JavaScript stays inside its budget.
 */

import {useEffect, useState} from "react";
import ArkSpeciesIcon from "@/app/[locale]/(composited)/ark/ark-species-icon";
import {useMatchWords, useShellLocale} from "@/app/[locale]/(authenticated)/app/_components/app-shell-chrome";
import {arkNamedIconUrl} from "@/lib/ark-named-icon";
import {ArkFocusSections, useArkChatListening, useFocusLife, type ArkFocusSubject} from "@/components/ark/ark-focus-sections";
import {useArkActivityNow} from "@/components/ark/ark-right-now";
import {arkAroundAnimal, arkAroundCard, useArkAround} from "@/components/ark/use-ark-around";
import {useArkBundle} from "@/components/ark/use-ark-bundle";
import {arkAroundArtSlug, arkAroundSay} from "@/lib/ark-around-me";
import {arkFocusBand, arkFocusSubtitle, arkFocusTap, emitArkChatRequest, type ArkFocusDetent} from "@/lib/ark-focus";
import {arkFocusOwnerLine} from "@/lib/ark-panel-lines";

const HEIGHT: Record<Exclude<ArkFocusDetent, "hidden">, string> = {peek: "", half: "h-[56%]", full: "h-[calc(100%-6px)]"};

function Avatar({subject, size}: {subject: ArkFocusSubject; size: number}) {
    return (
        <span aria-hidden="true" className="grid shrink-0 place-items-center overflow-hidden rounded-full bg-[#f6f1e7]" style={{width: size, height: size}}>
            <ArkSpeciesIcon src={arkNamedIconUrl(subject.modelSlug ?? arkAroundArtSlug(subject.kind))} size={size} className="h-[82%] w-[82%] object-contain" />
        </span>
    );
}

/** "‹ 2 of 5 ›": the others of its kind aboard, in the card's own order; a chevron flies to the next and the panel follows (iOS ArkFocusCycler). */
function Cycler({index, count, onStep, words}: {index: number; count: number; onStep: (step: 1 | -1) => void; words: ReturnType<typeof useMatchWords>}) {
    const chevron = (step: 1 | -1, label: string, d: string) => (
        <button type="button" onClick={() => onStep(step)} aria-label={label} title={label} className="grid h-11 w-11 shrink-0 place-items-center rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-300" data-testid={step > 0 ? "ark-focus-cycle-next" : "ark-focus-cycle-prev"}>
            <span className="grid h-[30px] w-[30px] place-items-center rounded-full bg-white/10 text-white">
                <svg viewBox="0 0 20 20" className="h-3 w-3 rtl:rotate-180" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
            </span>
        </button>
    );
    return (
        <div role="group" aria-label={arkAroundSay(words.focusCycleCount, {index: index + 1, count})} className="ms-auto flex shrink-0 items-center" data-testid="ark-focus-cycle" data-index={index + 1} data-count={count}>
            {chevron(-1, words.focusPrevious, "M12.5 4.5 7 10l5.5 5.5")}
            <span aria-live="polite" className="whitespace-nowrap text-center text-[12.5px] font-extrabold tabular-nums text-white/65">{arkAroundSay(words.focusCycleCount, {index: (index + 1).toLocaleString(), count: count.toLocaleString()})}</span>
            {chevron(1, words.focusNext, "M7.5 4.5 13 10l-5.5 5.5")}
        </div>
    );
}

export function ArkFocusSheet({subject, mobile, onTalk = null, onClose, cycle = null, onStep, initial = "half", className = ""}: {
    subject: ArkFocusSubject;
    /** The panel covers the chat (a phone): a request the chat took steps the panel aside. */
    mobile: boolean;
    /** "Talk": its chat (the chat beside the panel is already its own; this is for someone else's animal, or a phone's way back). Absent: no button. */
    onTalk?: (() => void) | null;
    /** Step aside: the panel closes, the chat is under it. */
    onClose?: () => void;
    /** The others of its kind aboard (the card's `arkCycleOf`): "‹ 2 of 5 ›" in the actions row. Absent: no chevrons. */
    cycle?: {index: number; count: number} | null;
    /** A chevron: -1 the previous, 1 the next of its kind; the panel flies to it. */
    onStep?: (step: 1 | -1) => void;
    initial?: ArkFocusDetent;
    className?: string;
}) {
    const words = useMatchWords();
    const locale = useShellLocale();
    const [detent, setDetent] = useState<ArkFocusDetent>(initial);
    const [opened, setOpened] = useState(initial !== "hidden" && initial !== "peek");
    // A different animal: the sheet opens at its first height again.
    useEffect(() => {
        setDetent(initial);
        setOpened(initial !== "hidden" && initial !== "peek");
    }, [subject.animalId, initial]);
    useEffect(() => {
        if (detent === "half" || detent === "full") setOpened(true);
    }, [detent]);
    const life = useFocusLife(subject.animalId);
    const activity = useArkActivityNow(subject.captureId, locale);
    const bundle = useArkBundle(locale);
    // IOS-PANEL: paging with the chevrons keeps the owner line and the activity word for any animal: someone else's has no card read, so its
    // word is the around read's "now" (the day track's), the same read the sections below draw from (kept 30 s, asked once).
    const {read: aroundRead} = useArkAround(subject.captureId ? arkAroundCard(subject.captureId) : arkAroundAnimal(subject.animalId), locale);
    const band = arkFocusBand(life?.thrive);
    const listening = useArkChatListening();
    const subtitle = arkFocusSubtitle({
        owner: arkFocusOwnerLine(subject.captureId !== null, life, words, bundle?.formerVoyager),
        name: subject.name,
        kind: subject.kind,
        activity: activity?.word ?? aroundRead?.day?.nowWord ?? null,
        band: band === "prime" ? words.focusPrime : band === "good" ? words.focusGood : null
    });

    if (detent === "hidden") {
        return (
            <button
                type="button"
                onClick={() => setDetent("half")}
                aria-label={subject.name}
                title={words.focusExpand}
                className={`absolute bottom-3 left-3 z-10 flex h-11 items-center gap-2 rounded-full border border-white/10 bg-canvas-950/90 pe-3.5 ps-1.5 text-[14px] font-extrabold text-white shadow-lg backdrop-blur-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-300 ${className}`}
                data-testid="ark-focus-pill"
            >
                <Avatar subject={subject} size={28} />
                <span className="max-w-[10rem] truncate">{subject.name}</span>
                <svg viewBox="0 0 24 24" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 15l6-6 6 6" /></svg>
            </button>
        );
    }

    const order = () => {
        if (!subject.captureId) return;
        if (emitArkChatRequest({kind: "order", captureId: subject.captureId}) && mobile) onClose?.();
    };
    const peek = detent === "peek";
    return (
        <section
            aria-label={subject.name}
            data-testid="ark-focus-sheet"
            data-detent={detent}
            className={`absolute inset-x-0 bottom-0 z-10 flex min-h-0 flex-col border border-b-0 border-white/10 bg-canvas-950/92 shadow-[0_-4px_24px_rgba(0,0,0,0.3)] backdrop-blur-xl motion-safe:transition-[height] motion-safe:duration-300 ${HEIGHT[detent]} ${className}`}
        >
            <div className="shrink-0 px-4 pb-2.5 pt-1">
                <button
                    type="button"
                    onClick={() => setDetent(arkFocusTap(detent))}
                    aria-label={peek ? words.focusExpand : words.focusCollapse}
                    aria-expanded={!peek}
                    className="mx-auto flex h-6 w-16 items-center justify-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-300"
                    data-testid="ark-focus-handle"
                >
                    <span className="h-[5px] w-[38px] rounded-full bg-white/35" />
                </button>
                <div className="mt-1 flex items-center gap-3">
                    <Avatar subject={subject} size={46} />
                    <div className="min-w-0 flex-1">
                        <h2 className="truncate font-display text-[17px] font-extrabold leading-6 text-white">{subject.name}</h2>
                        {subtitle ? <p className="truncate text-[13px] leading-[18px] text-white/65">{subtitle}</p> : null}
                    </div>
                    <button
                        type="button"
                        onClick={() => setDetent("hidden")}
                        aria-label={words.aroundClose}
                        title={words.aroundClose}
                        className="grid h-11 w-11 shrink-0 place-items-center rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-300"
                        data-testid="ark-focus-close"
                    >
                        <span className="grid h-[34px] w-[34px] place-items-center rounded-full bg-white/10 text-white">
                            <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
                        </span>
                    </button>
                </div>
                {onTalk || (subject.captureId && listening) || (cycle && onStep) ? (
                    <div className="mt-2.5 flex flex-wrap items-center gap-2.5">
                        {onTalk ? (
                            <button type="button" onClick={onTalk} className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-full bg-primary-400 px-4 text-[14px] font-extrabold text-canvas-950 transition-colors hover:bg-primary-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-300 motion-reduce:transition-none" data-testid="ark-focus-talk">
                                <svg viewBox="0 0 20 20" className="h-4 w-4 shrink-0" fill="currentColor" aria-hidden="true"><path d="M4 4.5h12a1.5 1.5 0 0 1 1.5 1.5v6.5A1.5 1.5 0 0 1 16 14H9l-4 3v-3H4a1.5 1.5 0 0 1-1.5-1.5V6A1.5 1.5 0 0 1 4 4.5z" /></svg>
                                {words.focusTalk}
                            </button>
                        ) : null}
                        {subject.captureId && listening ? (
                            <button type="button" onClick={order} className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-full bg-white/12 px-4 text-[14px] font-extrabold text-white transition-colors hover:bg-white/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-300 motion-reduce:transition-none" data-testid="ark-focus-order">
                                <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 21V4M5 4h11l-2 4 2 4H5" /></svg>
                                {words.focusGiveOrder}
                            </button>
                        ) : null}
                        {cycle && onStep ? <Cycler index={cycle.index} count={cycle.count} onStep={onStep} words={words} /> : null}
                    </div>
                ) : null}
            </div>
            {opened ? (
                <div className={`min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-6 pt-1.5 ${peek ? "hidden" : ""}`} data-testid="ark-focus-scroll">
                    <ArkFocusSections subject={subject} onLearn={subject.captureId ? onTalk : null} onTaken={() => { if (mobile) onClose?.(); }} />
                </div>
            ) : null}
        </section>
    );
}

export default ArkFocusSheet;

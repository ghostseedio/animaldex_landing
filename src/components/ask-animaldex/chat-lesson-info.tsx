"use client";

/**
 * The small "i" beside the lesson's name at the top of a chat (the owner, 2026-12-18, as iOS's ChatLessonInfoButton). It replaces
 * the "AI" tag that sat there: a tap opens the lesson's explanation in a compact sheet, and the sheet ends on the one-line AI
 * notice, so taking the visible tag away does not take the disclosure away. A modal dialog: focus moves in, Tab stays inside,
 * Escape or a tap past it closes, and focus goes back to the "i".
 */

import {useCallback, useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode} from "react";
import Link from "@/app/[locale]/_components/link";
import {AiNotice} from "@/components/ai-gate/ai-notices";
import LessonQualities, {type LessonQualityWords} from "@/components/animal-detail/animal-powers/lesson-qualities";

export type ChatLessonTopic = {
    /** The lesson's name as the card shows it ("Burrow Strategy"). */
    name: string;
    /** The animal's kind ("Gray Wolf"). */
    animalName: string | null;
    /** What it is an example of, when the server names it. */
    archetype: string | null;
    domains: string[];
    failureModes: string[];
    /** How it behaves over time, when the server says. */
    behavior: string | null;
    /** The lesson in full: the card's Learn tab (the owner's) or the species page. */
    fullHref: string | null;
    /** The kind, for the three qualities its lesson gives, and their two lines; left out, no line. */
    speciesProfileId?: string | null;
    qualityWords?: LessonQualityWords;
};

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

export default function ChatLessonInfo({topic, label, closeLabel, moreLabel, aiNotice, line = null}: {
    /** The lesson to explain; null (a call with no lesson to explain): the sheet is the AI notice alone. */
    topic: ChatLessonTopic | null;
    /** "About Burrow Strategy": the button's name for a screen reader. */
    label: string;
    closeLabel: string;
    /** "Read the full lesson": the link to where the lesson is told in full. */
    moreLabel: string;
    /** "Replies are AI-generated.": the notice the visible tag used to carry. */
    aiNotice: string;
    /** TALK-WEB: a line of the chat that opens the same sheet, in the place of the "i". */
    line?: {content: ReactNode; className: string} | null;
}) {
    const [open, setOpen] = useState(false);
    const buttonRef = useRef<HTMLButtonElement | null>(null);
    const panelRef = useRef<HTMLDivElement | null>(null);
    const close = useCallback(() => {
        setOpen(false);
        window.setTimeout(() => buttonRef.current?.focus(), 0);
    }, []);
    useEffect(() => {
        if (open) panelRef.current?.focus();
    }, [open]);
    const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
        if (event.key === "Escape") {
            event.stopPropagation();
            close();
            return;
        }
        if (event.key !== "Tab") return;
        const panel = panelRef.current;
        if (!panel) return;
        const focusable = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE));
        if (focusable.length === 0) {
            event.preventDefault();
            panel.focus();
            return;
        }
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        const active = document.activeElement;
        if (event.shiftKey && (active === first || active === panel)) {
            event.preventDefault();
            last.focus();
        } else if (!event.shiftKey && active === last) {
            event.preventDefault();
            first.focus();
        }
    };
    return (
        <>
                {line ? (
                    <button ref={buttonRef} type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" className={line.className} data-testid="talk-status-lesson">
                        {line.content}
                    </button>
                ) : <button
                    ref={buttonRef}
                    type="button"
                    onClick={() => setOpen(true)}
                    aria-label={label}
                    title={label}
                    aria-haspopup="dialog"
                    // 15 px to look at, a 44 px target that hangs over its neighbours.
                    className="relative -my-3 grid h-5 w-5 shrink-0 place-items-center rounded-full text-ink-300 transition-colors before:absolute before:-inset-3 before:content-[''] hover:text-white"
                    data-testid="chat-lesson-info"
                >
                    <svg viewBox="0 0 20 20" className="h-[15px] w-[15px]" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <circle cx="10" cy="10" r="7.6" />
                        <path d="M10 9v4.6" />
                        <path d="M10 6.4h.01" strokeWidth={2.2} />
                    </svg>
                </button>}
                {open ? (
                    <div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/65 sm:items-center" onClick={close} role="presentation">
                        <div
                            ref={panelRef}
                            role="dialog"
                            aria-modal="true"
                            aria-label={topic?.name ?? label}
                            tabIndex={-1}
                            onKeyDown={onKeyDown}
                            onClick={(event) => event.stopPropagation()}
                            className="max-h-[80svh] w-full max-w-md overflow-y-auto border-t border-white/12 bg-[#0b0b0b] px-5 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] pt-4 font-sans outline-none sm:border"
                            data-testid="chat-lesson-sheet"
                        >
                            {topic ? (
                                <>
                                <div className="flex items-start gap-3">
                                    <div className="min-w-0 flex-1">
                                        <h2 className="font-display text-[20px] font-bold leading-6 text-white">{topic.name}</h2>
                                        {topic.animalName || topic.archetype ? (
                                            <p className="mt-0.5 text-[13px] leading-5 text-white/60">{[topic.animalName, topic.archetype].filter(Boolean).join(" · ")}</p>
                                        ) : null}
                                    </div>
                                    <button type="button" onClick={close} aria-label={closeLabel} className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/15" data-testid="chat-lesson-close">
                                        <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15" /></svg>
                                    </button>
                                </div>
                                {topic.qualityWords ? <LessonQualities speciesProfileId={topic.speciesProfileId} words={topic.qualityWords} className="mt-3" /> : null}
                                {topic.behavior ? <p className="mt-3 text-[15px] leading-6 text-white/85">{topic.behavior}</p> : null}
                                {topic.domains.length > 0 ? (
                                    <ul className="mt-3 flex flex-wrap gap-1.5" aria-label={topic.name}>
                                        {topic.domains.map((domain) => (
                                            <li key={domain} className="rounded-full bg-white/[0.08] px-2.5 py-1 text-[12px] font-semibold leading-4 text-white/80">{domain}</li>
                                        ))}
                                    </ul>
                                ) : null}
                                {topic.failureModes.length > 0 ? (
                                    <ul className="mt-3 list-disc space-y-1 pl-5 text-[14px] leading-5 text-white/70">
                                        {topic.failureModes.map((mode) => <li key={mode}>{mode}</li>)}
                                    </ul>
                                ) : null}
                                {topic.fullHref ? (
                                    <Link href={topic.fullHref} className="mt-4 inline-flex min-h-11 items-center text-[15px] font-semibold text-primary-300 underline-offset-2 hover:text-primary-200 hover:underline" data-testid="chat-lesson-more">{moreLabel}</Link>
                                ) : null}
                            </>
                        ) : (
                            <div className="flex items-start gap-3" data-testid="chat-lesson-notice-only">
                                <div className="min-w-0 flex-1">
                                    <AiNotice text={aiNotice} className="!text-left !text-[13px] !leading-5 text-white/80" />
                                </div>
                                <button type="button" onClick={close} aria-label={closeLabel} className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/15" data-testid="chat-lesson-close">
                                    <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15" /></svg>
                                </button>
                            </div>
                        )}
                        {/* The disclosure the visible "AI" tag used to carry. */}
                        {topic ? <AiNotice text={aiNotice} className="mt-4 border-t border-white/10 pt-3" /> : null}
                    </div>
                </div>
            ) : null}
        </>
    );
}

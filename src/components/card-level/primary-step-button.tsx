"use client";

import {useEffect, useRef, useState} from "react";
import {useArkPhase2Words} from "@/app/[locale]/(authenticated)/app/_components/app-shell-chrome";
import type {CardNextStep} from "@/lib/card-level";

/**
 * The card's ONE primary button (CLIENT-SPEC 4): lime fill, black text, 52 high, 14 radius. It moves on as the steps are
 * done: "Learn its lesson" (book) -> "Check what you learned" (cap) -> "Do the Trial" (flag) -> "Talk to it" (bubble). Everything else on the card is quiet.
 * The caller gives its display class (`flex`, `hidden lg:flex`) and width.
 */
function StepIcon({step}: {step: CardNextStep}) {
    const common = {viewBox: "0 0 20 20", className: "h-5 w-5 shrink-0", fill: "none", stroke: "currentColor", strokeWidth: 1.9, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true};
    if (step === "lesson") return <svg {...common}><path d="M10 5.2C8.7 4.2 6.8 3.8 4 3.8v10.4c2.8 0 4.7.4 6 1.4 1.3-1 3.2-1.4 6-1.4V3.8c-2.8 0-4.7.4-6 1.4Z" /><path d="M10 5.2v10.4" /></svg>;
    if (step === "check") return <svg {...common}><path d="m2.5 8 7.5-3.6L17.5 8 10 11.6Z" /><path d="M5.6 9.6v3.4c0 1 2 2.1 4.4 2.1s4.4-1.1 4.4-2.1V9.6" /><path d="M17.5 8v4.4" /></svg>;
    if (step === "trial") return <svg {...common}><path d="M5 17V3.8" /><path d="M5 4.4h9.2l-1.7 3.1 1.7 3.1H5" /></svg>;
    return <svg {...common}><path d="M4 5.2c0-.9.7-1.6 1.6-1.6h8.8c.9 0 1.6.7 1.6 1.6v6.2c0 .9-.7 1.6-1.6 1.6H9l-3.6 3v-3h-.2c-.9 0-1.6-.7-1.6-1.6V5.2Z" /></svg>;
}

/**
 * The icon and the label on one line, never wrapped and never shrunk: `full` when it fits the room the button gives it, else
 * `short` (iOS `talkLabel`; the Ark card's Talk label does the same). A hidden copy of the full label is measured against the
 * room, again on every resize. With no `short` the label is cut with an ellipsis as before.
 */
function StepLabel({step, full, short}: {step: CardNextStep; full: string; short: string | null}) {
    const boxRef = useRef<HTMLSpanElement | null>(null);
    const fullRef = useRef<HTMLSpanElement | null>(null);
    const [fits, setFits] = useState(true);
    useEffect(() => {
        const box = boxRef.current;
        const measure = fullRef.current;
        if (!short || !box || !measure) return;
        const check = () => setFits(measure.scrollWidth <= box.clientWidth + 1);
        check();
        const observer = typeof ResizeObserver === "function" ? new ResizeObserver(check) : null;
        observer?.observe(box);
        return () => observer?.disconnect();
    }, [full, short]);
    return (
        <span ref={boxRef} className="relative flex min-w-0 flex-1 items-center justify-center gap-2 overflow-hidden">
            <span ref={fullRef} aria-hidden="true" className="invisible absolute start-0 top-0 flex items-center gap-2 whitespace-nowrap">
                <StepIcon step={step} />
                {full}
            </span>
            <StepIcon step={step} />
            <span className="min-w-0 truncate">{fits || !short ? full : short}</span>
        </span>
    );
}

export default function PrimaryStepButton({step, onClick, className = "flex", waits = false}: {step: CardNextStep; onClick: () => void; className?: string; /** Its animal waits in the zoo: only Talk can be tapped (its chat says how long), and the note under it says when. */ waits?: boolean}) {
    const words = useArkPhase2Words().levels;
    const label = step === "lesson" ? words.learnLesson : step === "check" ? words.checkLesson : step === "trial" ? words.tryTrial : words.talk;
    // Only Talk has a one-word fallback; the longer steps keep the ellipsis.
    const short = step === "talk" ? words.talkShort : null;
    return (
        <button
            type="button"
            onClick={onClick}
            disabled={waits && step !== "talk"}
            className={`min-h-[52px] items-center justify-center gap-2 rounded-control bg-primary-400 px-5 text-[15px] font-black leading-none text-black transition-colors hover:bg-primary-300 active:bg-primary-500 disabled:pointer-events-none disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-300 ${className}`}
            data-testid="card-primary-step"
            data-step={step}
        >
            <StepLabel step={step} full={label} short={short} />
        </button>
    );
}

/** The done state under "Talk to it" (the owner, 2026-12-18, as iOS): what the card has finished and how far its next level is. Nothing before. */
export function PrimaryStepNote({note, className = ""}: {note: string | null; className?: string}) {
    if (!note) return null;
    return <p className={`text-center text-[12px] font-semibold leading-4 text-white/60 ${className}`} data-testid="card-done-note">{note}</p>;
}

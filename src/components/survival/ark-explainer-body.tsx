"use client";

import React, {useEffect, useRef} from "react";
import {survivalWords} from "@/lib/survival-words";

/** Three pictures: the boat (all go aboard), the coins (wild ones earn), the broken heart (they can die). */
const PICTURES = {
    all: <><path d="M3 14h18l-2.2 4.2a2 2 0 0 1-1.8 1.1H7a2 2 0 0 1-1.8-1.1L3 14Z" /><path d="M7 14V9.5h10V14" /><path d="M12 9.5V5.5M10 5.5h4" /></>,
    earn: <><ellipse cx="9" cy="8" rx="5.5" ry="2.8" /><path d="M3.5 8v5c0 1.5 2.5 2.8 5.5 2.8s5.5-1.3 5.5-2.8V8" /><path d="M14.5 12.2c3 0 6 1.2 6 2.8s-2.5 2.8-5.5 2.8-5.5-1.3-5.5-2.8" /></>,
    die: <><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" /><path d="M12 7.4l-1.6 3.4 3 2-1.8 3.4" /></>
} as const;

export default function ArkExplainerBody({locale, onClose}: {locale: string; onClose: () => void}) {
    const words = survivalWords(locale).explainer;
    const button = useRef<HTMLButtonElement | null>(null);
    useEffect(() => {
        button.current?.focus({preventScroll: true});
        const onKey = (event: KeyboardEvent) => {
            if (event.key === "Escape") onClose();
        };
        document.addEventListener("keydown", onKey);
        return () => document.removeEventListener("keydown", onKey);
    }, [onClose]);
    return (
        <div role="dialog" aria-modal="true" aria-label={words.title} data-testid="ark-explainer" className="fixed inset-0 z-[90] flex flex-col overflow-y-auto bg-canvas-950 font-sans text-white">
            <div className="m-auto flex w-full max-w-4xl flex-col">
                <ul className="grid divide-y divide-white/[0.08] md:grid-cols-3 md:divide-x md:divide-y-0">
                    {(["all", "earn", "die"] as const).map((key) => (
                        <li key={key} className="flex items-center gap-4 px-6 py-6 md:flex-col md:py-10 md:text-center">
                            <svg viewBox="0 0 24 24" className={`h-20 w-20 shrink-0 md:h-28 md:w-28 ${key === "die" ? "text-[#ff8f8f]" : "text-primary-300"}`} fill="none" stroke="currentColor" strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{PICTURES[key]}</svg>
                            <p className="text-lg font-extrabold leading-snug">{words[key]}</p>
                        </li>
                    ))}
                </ul>
                <div className="px-6 py-6 text-center">
                    <button ref={button} type="button" onClick={onClose} className="inline-flex min-h-12 w-full max-w-xs items-center justify-center rounded-full bg-primary-400 px-6 text-base font-black text-black hover:bg-primary-300">{words.ok}</button>
                </div>
            </div>
        </div>
    );
}

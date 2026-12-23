"use client";

import React, {useEffect, useRef} from "react";
import {useSurvivalWords} from "@/components/survival/use-survival-words";
import {survivalWords} from "@/lib/survival-words";

/** The three pictures (the iOS lane's): all go aboard, wild ones earn, they can die. */
const PICTURES = {all: "/survival/survival-explain-ark.jpg", earn: "/survival/survival-explain-earn.jpg", die: "/survival/survival-explain-danger.jpg"} as const;

export default function ArkExplainerBody({locale, onClose}: {locale: string; onClose: () => void}) {
    useSurvivalWords(locale);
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
                <ul className="grid gap-px md:grid-cols-3">
                    {(["all", "earn", "die"] as const).map((key) => (
                        <li key={key} className="flex items-center gap-4 md:flex-col md:gap-0 md:text-center">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={PICTURES[key]} alt="" width={720} height={540} className="aspect-[4/3] w-2/5 shrink-0 object-cover md:w-full" />
                            <p className="pr-4 text-lg font-extrabold leading-snug md:px-4 md:py-4">{words[key]}</p>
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

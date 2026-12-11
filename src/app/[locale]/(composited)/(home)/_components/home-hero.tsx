"use client";

import {useEffect, useState, type ReactNode} from "react";

/**
 * The home page's hero (landing photos lane, owner 2026-12-11): a real animal first, the motto over it, the app as the
 * one button. It is the old hero's real-Komodo opening without the push into the live 3D Ark (the Ark has its own
 * section lower down): the owner's own frame of a wild Komodo dragon drifts once, and its capture card slides in.
 * Reduced motion, Save-Data or a 2G/3G connection: no drift, the card is simply there (`globals.css` reads
 * `data-hero-lite`, set before the first paint by `HERO_LITE_SCRIPT`).
 */
export type HomeHeroCard = {name: string; latin: string; catchLine: string; art: ReactNode};

/** A data saver or a 2G/3G connection drops the drift (an attribute on <html> that `globals.css` reads). */
export const HERO_LITE_SCRIPT = `try{var c=navigator.connection;if(c&&(c.saveData||/(^|-)(2g|3g)$/.test(c.effectiveType||"")))document.documentElement.setAttribute("data-hero-lite","")}catch(e){}`;

const CARD_AT = 900;

export default function HomeHero({caption, real, card, children}: {caption: string; real: ReactNode; card: HomeHeroCard; children: ReactNode}) {
    const [cardShown, setCardShown] = useState(false);
    useEffect(() => {
        const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        if (reduced) {
            setCardShown(true);
            return;
        }
        const id = window.setTimeout(() => setCardShown(true), CARD_AT);
        return () => window.clearTimeout(id);
    }, []);

    return (
        <section
            id="top"
            className="theme-dark relative isolate -mt-8 flex min-h-[34rem] w-full flex-col justify-end overflow-hidden bg-[#0b1d2e] text-white [height:calc(100svh-4rem)] max-h-[60rem] sm:min-h-[38rem]"
        >
            {/* The real animal: a frame of the owner's own footage, the page's largest paint. It drifts once. */}
            <div aria-hidden="true" className="absolute inset-0 -z-10 overflow-hidden bg-[#0b1d2e]">
                <div className="hero-real-drift h-full w-full">{real}</div>
            </div>
            {/* The scrim the words sit on: only along the foot and the start side, so the photograph stays the picture. */}
            <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 -z-10 bg-[linear-gradient(to_top,rgba(4,10,8,0.9)_0%,rgba(4,10,8,0.55)_32%,rgba(4,10,8,0)_62%),linear-gradient(to_right,rgba(4,10,8,0.55)_0%,rgba(4,10,8,0)_55%)]"
            />

            {/* Its capture card: the real capture of this dragon. (Decorative here: the steps below say it in words.) */}
            <div
                aria-hidden="true"
                className="pointer-events-none absolute right-4 top-[4.25rem] w-[8.75rem] sm:w-[11rem] md:right-8 md:top-1/2 md:w-[14rem] md:-translate-y-1/2 lg:right-[max(2rem,calc((100vw-86rem)/2+2rem))] lg:w-[16rem]"
            >
                <div className={`hero-motion overflow-hidden rounded-sm bg-[#f4f1e8] shadow-[0_18px_50px_rgba(0,0,0,0.45)] transition-[opacity,transform] duration-700 ease-out motion-reduce:translate-x-0 ${cardShown ? "opacity-100" : "translate-x-8 opacity-0"}`}>
                    <div className="relative aspect-[4/5] bg-surface-900">
                        <div className="absolute inset-0">{card.art}</div>
                    </div>
                    <div className="px-2.5 py-2 text-[#13221a] md:px-3 md:py-2.5">
                        <p className="font-display text-sm font-bold leading-none md:text-lg">{card.name}</p>
                        <p className="mt-1 text-[11px] italic leading-tight text-[#13221a]/75 md:text-[13px]">{card.latin}</p>
                        <p className="mt-1.5 border-t border-[#13221a]/15 pt-1 text-[9px] font-semibold uppercase leading-snug tracking-[0.1em] text-[#13221a]/70 md:mt-2 md:pt-1.5 md:text-[11px] md:tracking-[0.12em]">{card.catchLine}</p>
                    </div>
                </div>
            </div>

            <div className="relative mx-auto w-full max-w-[86rem] px-4 pb-10 md:px-8 md:pb-14 lg:pb-16">{children}</div>

            {/* The figure's caption: what the picture is. */}
            <div className="absolute inset-x-0 top-0 mx-auto flex w-full max-w-[86rem] items-start justify-between gap-3 px-4 pt-5 md:px-8 md:pt-6">
                <p className="flex min-h-8 min-w-0 items-center gap-2 overflow-hidden rounded-sm bg-black/35 px-2.5 py-1.5 text-[10px] font-bold uppercase leading-tight tracking-[0.14em] text-white/85 backdrop-blur-md sm:text-[11px] sm:tracking-[0.16em]">{caption}</p>
            </div>
        </section>
    );
}

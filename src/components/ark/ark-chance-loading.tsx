"use client";

/** The chance of reaching old age while the Ark works it out (1 to 5 seconds): its title over a bar, as large as the card that takes its place. */

import {useMatchWords} from "@/app/[locale]/(authenticated)/app/_components/app-shell-chrome";

export default function ArkChanceLoading() {
    const words = useMatchWords();
    return (
        <section aria-label={words.oldAgeTitle} aria-busy="true" className="flex flex-col gap-2.5 rounded-[18px] bg-white/[0.06] p-3.5 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.1)]" data-testid="ark-survival-loading">
            <h3 className="text-[10.5px] font-extrabold uppercase leading-4 tracking-[0.14em] text-white/55">{words.oldAgeTitle}</h3>
            <div role="status" aria-label={words.aroundLoading} className="h-7 w-2/3 rounded-lg bg-white/[0.12] motion-safe:animate-pulse" />
        </section>
    );
}

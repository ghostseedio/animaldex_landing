"use client";

import React, {useState} from "react";
import {arkPowerOf} from "@/ark-scene/power-table";
import type {ArkAnimal, ArkThrive} from "@/ark-scene/types";
import {ARK_POWER_ENGLISH, fillArkWords, type ArkPowerWords} from "@/lib/ark-words";

/**
 * The tapped card's Animal Power tile (lane ARK-SIMPLE, owner 2026-11-20: "add the animal's lesson / power"; POWERS IN THE
 * ARK 12-05: "Its lesson", and how it shows here where its kind is matched to a behaviour the Ark plays): its kind's
 * Animal Power, the catalog's name and one-line lesson (English only in the catalog today, so marked lang="en") (`/api/ark/species-card`, the row the apps and Talk read), linked
 * to its Talk page, where a Power is earned. Powers you can see (decision 420) ride on it as a sign, not a sentence: a
 * tick when its survival Power (`power-table.ts`) is working (prime) or partly (good), its words in the tooltip. Lazy
 * (the table loads with the first card that asks), so /ark's static JavaScript stays inside its budget.
 */
export default function ArkCardPower({animal, band, words, power, label = "Its lesson"}: {
    animal: ArkAnimal;
    band: ArkThrive | null | undefined;
    words?: Partial<ArkPowerWords> | null;
    /** The catalog's Power (name and lesson), or null until read or where it has none. */
    power?: {name: string; lesson: string | null; how?: string | null} | null;
    label?: string;
}) {
    const survival = arkPowerOf(animal);
    const w: ArkPowerWords = {...ARK_POWER_ENGLISH, ...(words ?? {})};
    const working = survival && (band === "prime" || band === "good");
    const [open, setOpen] = useState(false);
    const state = survival ? (band === "prime" ? fillArkWords(w.working, {power: w[survival.mechanism]}) : band === "good" ? fillArkWords(w.partly, {power: w[survival.mechanism]}) : w.earn) : null;
    if (!power) {
        // No catalog Power read (yet): the survival line alone, quietly, as before.
        return state ? <p data-testid="ark-card-power" data-power={survival?.mechanism} data-band={band ?? "ordinary"} className="self-start text-[12px] leading-snug text-ink-300">{state}</p> : <div aria-hidden="true" />;
    }
    // One line (the owner, 12-05: "MUCH more compact"): a bolt and the Power's name, no box, no label; a tap opens its one
    // sentence inline (how it shows here, else its lesson) and closes it again.
    const sentence = power.how ? power.how[0].toLocaleUpperCase() + power.how.slice(1) : power.lesson;
    const title = state && !working ? state : undefined;
    return (
        <div data-testid="ark-card-power" data-power={survival?.mechanism} data-band={band ?? "ordinary"} className="min-w-0 self-start">
            <button
                type="button"
                onClick={sentence ? () => setOpen((now) => !now) : undefined}
                aria-expanded={sentence ? open : undefined}
                title={title}
                className="relative flex min-h-8 max-w-full min-w-0 items-center after:absolute after:inset-x-0 after:-inset-y-2 after:content-[''] gap-1.5 text-start text-[14px] font-bold leading-snug text-white transition-colors hover:text-primary-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-400"
            >
                <svg viewBox="0 0 16 16" className="h-4 w-4 shrink-0 text-primary-300" fill="currentColor" role="img" aria-label={label}><path d="M9.2 1 3 9h4.2l-1 6L13 6.8H8.7z" /></svg>
                <span lang="en" dir="auto" className="min-w-0 truncate">{power.name}</span>
                {working ? (
                    <span role="img" aria-label={state ?? undefined} title={state ?? undefined} className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-primary-400 text-canvas-950">
                        <svg viewBox="0 0 16 16" className="h-2.5 w-2.5" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" /></svg>
                    </span>
                ) : null}
            </button>
            {/* POWERS IN THE ARK (12-05): how it shows here, where its kind is matched to a behaviour the Ark plays; else its lesson. */}
            {open && sentence ? <p lang="en" dir="auto" data-testid={power.how ? "ark-card-power-how" : undefined} className="mt-0.5 text-[12.5px] leading-snug text-ink-200">{sentence}</p> : null}
        </div>
    );
}

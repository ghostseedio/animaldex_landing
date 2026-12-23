"use client";

/**
 * The capture's setting on the Ark card (owner 12-04: "pull the 'wild / zoo / domestic etc.' chip onto the card
 * information"): the capture card's chip (`capture-card-chips.ts`, `animal-stats-panel.tsx` InfoChip's look: an outlined
 * capsule, upper case, Wild the only one in colour, a free-ranging pet or farm animal in a Wild scene "Free-ranging"),
 * for an animal that arrived with its capture (its photo's `setting`, shown with its photo only). Tapped: the capture
 * card's "Why it says {setting}" sheet. One born on the Ark: "Born on the Ark" in its place, not a setting. Lazy, as the
 * photo block is (the Ark page's weight).
 */

import {useState} from "react";
import type {ArkPhotoSetting} from "@/lib/ark-capture-photo";
import {isFreeRangingDomestic} from "@/lib/capture-card-chips";
import {fillArkWords, type ArkWords} from "@/lib/ark-words";

const NEON = "#A7F432";
const CHIP = "inline-flex h-[19px] shrink-0 items-center rounded-md border border-white/[0.12] bg-white/[0.04] px-2 text-[10.5px] font-extrabold uppercase leading-none tracking-[0.02em]";

export default function ArkCardSetting({setting, born, words}: {setting: ArkPhotoSetting | null; born: boolean; words: ArkWords["life"]}) {
    const [open, setOpen] = useState(false);
    const w = words.setting;
    if (born) return <span data-testid="ark-card-setting" data-setting="born" className={`${CHIP} text-ink-100`}>{words.bornAboard}</span>;
    if (!setting || !w) return null;
    const freeRanging = isFreeRangingDomestic(setting.tag, setting.context);
    const title = w[setting.tag];
    const value = freeRanging ? w.freeRanging : title;
    const intro = w[`${setting.tag}Intro` as const];
    const heading = fillArkWords(w.whyItSays, {setting: title});
    return (
        <>
            <button type="button" data-testid="ark-card-setting" data-setting={freeRanging ? "free_ranging" : setting.tag} onClick={() => setOpen(true)} title={heading} className={`${CHIP} transition hover:bg-white/[0.08] focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-300`} style={{color: setting.tag === "wild" && !freeRanging ? NEON : "#FFFFFF"}}>
                {value}
            </button>
            {open ? (
                <div className="fixed inset-0 z-50 grid place-items-center bg-[#090909]/75 p-4" role="dialog" aria-modal="true" aria-label={heading}>
                    <button type="button" aria-label={w.done} className="absolute inset-0" onClick={() => setOpen(false)} />
                    <div className="relative z-10 w-full max-w-sm border border-white/10 bg-[#1f1f1f] p-5">
                        <h3 className="text-[17px] font-semibold text-white">{heading}</h3>
                        <p className="mt-3 text-[15px] font-medium leading-6 text-white/[0.62]">{intro}</p>
                        <button type="button" onClick={() => setOpen(false)} className="mt-5 min-h-[52px] w-full rounded-lg bg-primary-400 px-4 py-3 text-xs font-bold text-black">{w.done}</button>
                    </div>
                </div>
            ) : null}
        </>
    );
}

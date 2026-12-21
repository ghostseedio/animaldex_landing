"use client";

import ArkItsDay from "@/app/[locale]/(composited)/ark/ark-its-day";
import type {ArkSceneHandle} from "@/ark-scene/types";
import {ArkFocusSyncSection} from "@/components/ark/ark-focus-live-rhythm";
import {arkAroundAnimal, useArkAround} from "@/components/ark/use-ark-around";
import {useArkMatchWords} from "@/components/ark/use-ark-match-words";
import type {ArkWords} from "@/lib/ark-words";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The card's "Its day" (PARITY-GAPS, owner 2026-12-21: web = iOS, where "Its day" is the rhythm chart's now): for a kind with a rhythm cycle the
 * focus panel's own "Its rhythm" block, from the server's read (`ark-around-me`): its kind's 1-9 cycle against its last 24 hours, "In sync N%" from
 * the engine's record (never a score for too little record), why, and the Trial tip for its owner. A kind with no cycle, or a server that does not
 * send one, keeps the card's own "Its day" (the scene's bands), as the panel keeps its own. Loaded only when opened.
 */
export default function ArkCardRhythm({animalId, isMine, scene, words, locale, onClose}: {animalId: string; isMine: boolean; scene: () => ArkSceneHandle | null; words: ArkWords; locale: string; onClose: () => void}) {
    const match = useArkMatchWords(locale);
    const {read, loading} = useArkAround(UUID.test(animalId) ? arkAroundAnimal(animalId) : null, locale);
    if (loading) return <p className="mt-2 h-24 text-[11.5px] italic text-ink-400 md:pl-[3.75rem]">{words.card.dayWorking}</p>;
    const live = read?.rhythm ?? null;
    const sync = live?.sync ?? null;
    if (!live || !sync) return <ArkItsDay id={animalId} scene={scene} words={words} locale={locale} onClose={onClose} />;
    return (
        <div data-testid="ark-card-rhythm" className="rows-in relative mt-2 border-t border-line-300 pt-2 md:pl-[3.75rem]">
            <ArkFocusSyncSection live={live} sync={sync} level={null} isMine={isMine} words={match} locale={locale} />
            <button type="button" onClick={onClose} aria-label={words.card.dayClose} title={words.card.dayClose} className="absolute right-0 top-1.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-ink-200 hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-300">
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
            </button>
        </div>
    );
}

"use client";

import React from "react";
import ArkSpeciesIcon from "@/app/[locale]/(composited)/ark/ark-species-icon";
import type {ArkAnimal} from "@/ark-scene/types";
import {arkNamedIconUrl} from "@/lib/ark-named-icon";
import type {ArkWords} from "@/lib/ark-words";

/** Faces shown before the rest are one "+n". */
const FACES = 4;

/** Chosen from the keyboard: these faces go as the card opens, so the keyboard goes on to the card (its first button) once it is there. */
function focusCard(tries = 30) {
    const first = document.querySelector<HTMLElement>("[data-testid=\"ark-animal-card\"] button");
    if (first) first.focus({preventScroll: true});
    else if (tries > 0) window.setTimeout(() => focusCard(tries - 1), 100);
}

/**
 * The reader's own animals, as faces under the toolbar (NIGHT-5): a tap goes to that animal. Before, the only way back to one
 * was the count's list, then its "My animals" switch. Newest aboard first, one of each kind before a second; past four, "+n" opens that list on theirs alone.
 * No words of its own: each face says its animal and "yours" to a screen reader. Its own chunk, for a reader who has some.
 */
export default function ArkMineFaces({className, animals, words, locale, onPick, onAll}: {
    className: string;
    /** Everyone aboard; the reader's own are picked out here. */
    animals: ArkAnimal[];
    words: ArkWords;
    locale: string;
    onPick: (id: string) => void;
    onAll: () => void;
}) {
    const newest = animals.filter((animal) => animal.mine).sort((a, b) => b.arrived_at.localeCompare(a.arrived_at));
    // (One of each kind first: two zebras' faces side by side say nothing.)
    const kinds = new Set<string>();
    const first = newest.filter((animal) => !kinds.has(animal.species_profile_id) && kinds.add(animal.species_profile_id));
    const mine = [...first, ...newest.filter((animal) => !first.includes(animal))];
    const shown = mine.slice(0, mine.length > FACES + 1 ? FACES : FACES + 1);
    const face = "flex h-11 w-11 items-center justify-center overflow-hidden rounded-full border-2 border-[#c8fa63] transition-transform duration-200 hover:scale-105 active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white motion-reduce:transition-none motion-reduce:hover:scale-100";
    return (
        <div role="group" aria-label={words.myAnimals} data-testid="ark-mine-faces" className={`rows-in pointer-events-auto gap-1.5 ${className}`}>
            {shown.map((animal) => (
                <button key={animal.id} type="button" onClick={(event) => {
                    onPick(animal.id);
                    if (event.detail === 0) focusCard();
                }} aria-label={`${animal.name}, ${words.hud.yours}`} title={animal.name} className={`${face} bg-[#f6f1e7]`}>
                    <ArkSpeciesIcon src={arkNamedIconUrl(animal.model_slug)} size={44} className="h-[80%] w-[80%] object-contain" />
                </button>
            ))}
            {mine.length > shown.length ? (
                <button type="button" onClick={onAll} aria-label={`${words.myAnimals}: ${mine.length.toLocaleString(locale)}`} title={words.myAnimals} className={`${face} bg-[#0e140e] text-[13px] font-bold tabular-nums text-[#e4ffb0]`}>
                    +{(mine.length - shown.length).toLocaleString(locale)}
                </button>
            ) : null}
        </div>
    );
}

"use client";

import {useEffect, useId, useMemo, useRef, useState, type KeyboardEvent} from "react";
import {fill, foldForSearch, searchRanked, type AnimalMapAnimal, type AnimalMapPlace} from "@/lib/animal-map";
import {englishAnimalWord, placeNames, searchableAnimals} from "@/lib/animal-map-other-names";
import type {AnimalMapWords} from "@/lib/animal-map-words";

const PLACES_SHOWN = 5;
const ANIMALS_SHOWN = 6;

export type AnimalMapSearchChoice = {kind: "location" | "animal"; slug: string};
type Suggestion = AnimalMapSearchChoice & {name: string; detail: string};

type AnimalMapSearchProps = {
    locale: string;
    places: AnimalMapPlace[];
    animals: AnimalMapAnimal[];
    placeName: (place: AnimalMapPlace) => string;
    placeDetail: (place: AnimalMapPlace) => string;
    animalDetail: (animal: AnimalMapAnimal) => string;
    words: AnimalMapWords;
    onChoose: (choice: AnimalMapSearchChoice) => void;
};

/** One box for places and animals, with suggestions: arrow keys move through them, Enter takes one, Escape closes. */
export default function AnimalMapSearch({locale, places, animals, placeName, placeDetail, animalDetail, words, onChoose}: AnimalMapSearchProps) {
    const id = useId();
    const input = useRef<HTMLInputElement | null>(null);
    const [query, setQuery] = useState("");
    const [open, setOpen] = useState(false);
    const [active, setActive] = useState(-1);

    // Every name leads to its place or animal: ours, the reader's ("Jerman" for Germany) and the well-known others ("Puma").
    const index = useMemo(() => ({
        places: places.flatMap((place, index) => Array.from(new Set([placeName(place), ...placeNames(place.slug, place.name)]))
            .map((name) => ({folded: foldForSearch(name), weight: place.animals, index}))),
        animals: searchableAnimals(animals)
    }), [animals, placeName, places]);

    const suggestions = useMemo((): Suggestion[] => {
        if (!foldForSearch(query)) return [];
        const inEnglish = englishAnimalWord(query, locale);
        const closestPlaces = searchRanked(index.places, query, "first");
        const closestAnimals = searchRanked(index.animals, query);
        const translated = inEnglish ? searchRanked(index.animals, inEnglish).slice(0, ANIMALS_SHOWN) : [];
        const foundPlaces = Array.from(new Set(closestPlaces.map(({item}) => places[item.index]))).slice(0, PLACES_SHOWN)
            .map((place): Suggestion => ({kind: "location", slug: place.slug, name: placeName(place), detail: placeDetail(place)}));
        const foundAnimals = Array.from(new Set([...translated, ...closestAnimals].map(({item}) => animals[item.index]))).slice(0, ANIMALS_SHOWN)
            .map((animal): Suggestion => ({kind: "animal", slug: animal[0], name: animal[1], detail: animalDetail(animal)}));
        // Whichever has the closer match stands first: "tig" is a tiger before it is Antigua.
        const animalRank = Math.min(closestAnimals[0]?.rank ?? Infinity, translated.length ? 1 : Infinity);
        return animalRank < (closestPlaces[0]?.rank ?? Infinity) ? [...foundAnimals, ...foundPlaces] : [...foundPlaces, ...foundAnimals];
    }, [animalDetail, animals, index, locale, placeDetail, placeName, places, query]);

    const showing = open && query.trim().length > 0;
    const optionId = (position: number) => `${id}-option-${position}`;

    // The list can be taller than its box: the option the arrow keys reach is always in sight.
    useEffect(() => {
        if (active >= 0) document.getElementById(`${id}-option-${active}`)?.scrollIntoView({block: "nearest"});
    }, [active, id]);

    function choose(suggestion: Suggestion) {
        setQuery("");
        setOpen(false);
        setActive(-1);
        onChoose({kind: suggestion.kind, slug: suggestion.slug});
    }

    function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
        if (event.key === "Escape") {
            if (open) event.preventDefault();
            setOpen(false);
            setActive(-1);
        } else if ((event.key === "ArrowDown" || event.key === "ArrowUp") && suggestions.length > 0) {
            event.preventDefault();
            setOpen(true);
            const step = event.key === "ArrowDown" ? 1 : -1;
            setActive((now) => now < 0 ? (step > 0 ? 0 : suggestions.length - 1) : (now + step + suggestions.length) % suggestions.length);
        } else if (event.key === "Enter" && suggestions.length > 0) {
            event.preventDefault();
            choose(suggestions[Math.max(active, 0)]);
        }
    }

    function group(kind: Suggestion["kind"], title: string) {
        const rows = suggestions.map((suggestion, position) => ({suggestion, position})).filter((row) => row.suggestion.kind === kind);
        if (rows.length === 0) return null;
        return (
            <ul role="group" aria-label={title} className="border-b border-line-300 last:border-b-0">
                <li role="presentation" className="px-4 pb-1 pt-3 text-xs font-semibold text-ink-400">{title}</li>
                {rows.map(({suggestion, position}) => (
                    <li
                        key={suggestion.slug}
                        id={optionId(position)}
                        role="option"
                        aria-selected={position === active}
                        className={`flex min-h-11 cursor-pointer items-baseline justify-between gap-3 px-4 py-2.5 text-sm ${position === active ? "bg-primary-400/15" : "hover:bg-primary-400/10"}`}
                        // Keep the focus in the box: a click must not close the list before it counts.
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() => choose(suggestion)}
                    >
                        <span className="min-w-0 break-words font-semibold text-white">{suggestion.name}</span>
                        <span className="shrink-0 text-xs text-ink-300">{suggestion.detail}</span>
                    </li>
                ))}
            </ul>
        );
    }

    return (
        <div className="relative min-w-0">
            <label htmlFor={`${id}-input`} className="sr-only">{words.searchLabel}</label>
            <input
                ref={input}
                id={`${id}-input`}
                type="search"
                role="combobox"
                aria-autocomplete="list"
                aria-expanded={showing}
                aria-controls={`${id}-list`}
                aria-activedescendant={showing && active >= 0 ? optionId(active) : undefined}
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="search"
                placeholder={words.searchLabel}
                value={query}
                onChange={(event) => {
                    setQuery(event.target.value);
                    setActive(-1);
                    setOpen(true);
                }}
                onFocus={() => setOpen(true)}
                onBlur={() => setOpen(false)}
                onKeyDown={onKeyDown}
                className="h-12 w-full appearance-none rounded-none border border-line-200 bg-canvas-900 px-4 text-base text-white outline-none placeholder:text-ink-400 focus:border-primary-400 [&::-webkit-search-cancel-button]:hidden"
            />
            {query ? (
                <button
                    type="button"
                    aria-label={words.searchClear}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => {
                        setQuery("");
                        setActive(-1);
                        input.current?.focus();
                    }}
                    className="absolute right-0 top-0 grid h-12 w-12 place-items-center text-xl leading-none text-ink-300 hover:text-white"
                >
                    <span aria-hidden="true">×</span>
                </button>
            ) : null}
            <div
                id={`${id}-list`}
                role="listbox"
                aria-label={words.searchLabel}
                hidden={!showing}
                className="absolute inset-x-0 top-[calc(100%+0.25rem)] z-30 max-h-[min(28rem,60vh)] overflow-y-auto border border-line-200 bg-canvas-900 shadow-2xl"
            >
                {suggestions[0]?.kind === "animal"
                    ? <>{group("animal", words.searchAnimals)}{group("location", words.searchPlaces)}</>
                    : <>{group("location", words.searchPlaces)}{group("animal", words.searchAnimals)}</>}
                {suggestions.length === 0 ? <p className="px-4 py-3 text-sm text-ink-300">{words.searchNone}</p> : null}
            </div>
            <p className="sr-only" aria-live="polite">
                {showing ? (suggestions.length ? fill(words.searchResults, {count: suggestions.length}) : words.searchNone) : ""}
            </p>
        </div>
    );
}

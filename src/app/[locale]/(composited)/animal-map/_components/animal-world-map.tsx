"use client";

import {useCallback, useEffect, useId, useMemo, useRef, useState} from "react";
import Link from "@/app/[locale]/_components/link";
import {AnimalPanel, KindMark, PlaceListPanel, PlacePanel} from "@/app/[locale]/(composited)/animal-map/_components/animal-map-panel";
import AnimalMapPins, {type AnimalMapPinsHandle} from "@/app/[locale]/(composited)/animal-map/_components/animal-map-pins";
import AnimalMapSearch, {type AnimalMapSearchChoice} from "@/app/[locale]/(composited)/animal-map/_components/animal-map-search";
import {loadAnimalMap, loadAnimalMapLists} from "@/app/[locale]/(composited)/animal-map/_components/animal-map-store";
import {
    ANIMAL_MAP_KINDS, ANIMAL_MAP_REGIONS, animalMapAddress, animalMapKind, countryName, fill, localPlaceName, nearestPlaces, placesWithAnimal,
    readAnimalMapSelection,
    type AnimalMapAnimal, type AnimalMapFile, type AnimalMapKind, type AnimalMapLists, type AnimalMapPlace, type AnimalMapSelection
} from "@/lib/animal-map";
import {animalMapWords} from "@/lib/animal-map-words";

const NEARBY = 5;
const NOTHING: AnimalMapSelection = {animal: null, location: null};
const animalsOf = (place: AnimalMapPlace) => place.animals;
const photographedOf = (place: AnimalMapPlace) => place.photographed ?? 0;

export type AnimalWorldMapProps = {
    locale: string;
    /** The short form inside another page: search, map and panel, without the filters, and the address bar is left alone. */
    compact?: boolean;
};

/** The world animal map with its search, filters and panel. Loaded by animal-world-map-loader when it comes into view. */
export default function AnimalWorldMap({locale, compact = false}: AnimalWorldMapProps) {
    const words = animalMapWords(locale);
    const helpId = useId();
    const pins = useRef<AnimalMapPinsHandle | null>(null);
    const panel = useRef<HTMLDivElement | null>(null);
    const heading = useRef<HTMLHeadingElement | null>(null);

    const [file, setFile] = useState<AnimalMapFile | null>(null);
    const [lists, setLists] = useState<AnimalMapLists | null>(null);
    const [failed, setFailed] = useState(false);
    const [listsFailed, setListsFailed] = useState(false);
    const [selection, setSelection] = useState<AnimalMapSelection>(NOTHING);
    const [kinds, setKinds] = useState<ReadonlySet<AnimalMapKind>>(new Set());
    const [region, setRegion] = useState("");
    const [photos, setPhotos] = useState(false);
    const [inView, setInView] = useState<ReadonlySet<string> | null>(null);

    const loadPlaces = useCallback(() => {
        setFailed(false);
        loadAnimalMap().then(setFile, () => setFailed(true));
    }, []);
    const loadLists = useCallback(() => {
        setListsFailed(false);
        loadAnimalMapLists().then((loaded) => {
            setFile(loaded.file);
            setLists(loaded.lists);
        }, () => setListsFailed(true));
    }, []);

    useEffect(loadPlaces, [loadPlaces]);

    // The lists are the bigger file: fetched when something is chosen, or a moment earlier, when somebody reaches for the map.
    const wantsLists = Boolean(selection.animal || selection.location);
    useEffect(() => {
        if (wantsLists && !lists) loadLists();
    }, [lists, loadLists, wantsLists]);

    const count = useMemo(() => {
        const format = new Intl.NumberFormat(locale);
        return (value: number) => format.format(value);
    }, [locale]);
    const placeName = useCallback((place: AnimalMapPlace) => localPlaceName(place, locale), [locale]);
    const placeDetail = useCallback((place: AnimalMapPlace) => {
        const type = words.types[place.type] ?? words.types.region;
        const country = place.type === "country" ? words.regions[place.region] : countryName(place.country, locale) ?? words.regions[place.region];
        return country ? `${type}, ${country}` : type;
    }, [locale, words]);
    const animalsLabel = useCallback((value: number) => value === 1 ? words.animalsOne : fill(words.animalsMany, {count: count(value)}), [count, words]);
    const animalDetail = useCallback((animal: AnimalMapAnimal) => animal[3] === 1 ? words.placesOne : fill(words.placesMany, {count: count(animal[3])}), [count, words]);
    const sizeOf = photos ? photographedOf : animalsOf;
    const value = useCallback((place: AnimalMapPlace) => {
        if (!photos) return place.animals ? animalsLabel(place.animals) : "";
        return place.photographed ? animalsLabel(place.photographed) : "";
    }, [animalsLabel, photos]);

    const bySlug = useMemo(() => new Map((file?.places ?? []).map((place) => [place.slug, place])), [file]);
    const animalAt = useMemo(() => new Map((file?.animals ?? []).map((animal, index) => [animal[0], index])), [file]);
    const nameOf = useCallback((slug: string | null | undefined) => slug ? file?.animals[animalAt.get(slug) ?? -1]?.[1] ?? null : null, [animalAt, file]);

    // An address may ask for a place or an animal: /animal-map?location=bali, /animal-map?animal=lion.
    const asked = useRef(false);
    useEffect(() => {
        if (compact || asked.current || !file) return;
        asked.current = true;
        const wanted = readAnimalMapSelection(window.location.search);
        const animal = wanted.animal && animalAt.has(wanted.animal) ? wanted.animal : null;
        const location = wanted.location && bySlug.has(wanted.location) ? wanted.location : null;
        if (animal || location) setSelection({animal, location});
    }, [animalAt, bySlug, compact, file]);

    const shown = useMemo(() => new Set((file?.places ?? [])
        .filter((place) => (kinds.size === 0 || kinds.has(animalMapKind(place.type))) && (!region || place.region === region))
        .map((place) => place.slug)), [file, kinds, region]);

    const animalIndex = selection.animal ? animalAt.get(selection.animal) : undefined;
    const animal = animalIndex === undefined ? null : file?.animals[animalIndex] ?? null;
    const place = selection.location ? bySlug.get(selection.location) ?? null : null;
    const animalPlaces = useMemo(() => lists && animalIndex !== undefined ? placesWithAnimal(lists, animalIndex) : null, [animalIndex, lists]);
    const lit = useMemo(() => animalPlaces ? new Set(animalPlaces) : null, [animalPlaces]);

    // Which animal may stand for which place. A chosen animal stands for every place where it lives, the most typical first.
    // The photo switch compares numbers, and those are the sizes of the dots.
    const mapAnimals = useMemo(() => {
        const chosen = selection.animal;
        if (photos) return [];
        if (chosen && animalPlaces) return animalPlaces.filter((slug) => shown.has(slug)).map((slug) => ({place: slug, animal: chosen}));
        return (file?.places ?? []).flatMap((entry) => entry.animal && shown.has(entry.slug) ? {place: entry.slug, animal: entry.animal} : []);
    }, [animalPlaces, file, photos, selection.animal, shown]);

    const standing = useMemo(() => {
        const slug = place ? mapAnimals.find((entry) => entry.place === place.slug)?.animal : undefined;
        const name = nameOf(slug);
        return slug && name ? {slug, name} : null;
    }, [mapAnimals, nameOf, place]);

    const listed = useMemo(() => {
        const size = photos ? photographedOf : animalsOf;
        return (file?.places ?? [])
            .filter((entry) => shown.has(entry.slug) && (!inView || inView.has(entry.slug)) && (!photos || size(entry) > 0))
            .sort((a, b) => size(b) - size(a) || a.name.localeCompare(b.name));
    }, [file, inView, photos, shown]);

    /**
     * What to do once the next choice is on screen. `focus`: it came from a button that is gone now, so the panel's
     * heading takes the focus. `fly`: it did not come from the map, so the map goes there.
     */
    const after = useRef<{focus: boolean; fly: boolean} | null>({focus: false, fly: true});
    const choose = useCallback((next: AnimalMapSelection, how: {focus: boolean; fly: boolean}) => {
        after.current = how;
        setSelection(next);
        if (!compact) {
            window.history.replaceState(window.history.state, "", animalMapAddress(window.location.pathname, window.location.search, next) + window.location.hash);
        }
    }, [compact]);

    const [mapReady, setMapReady] = useState(false);
    useEffect(() => {
        const how = after.current;
        if (!how || !file || !mapReady) return;
        const {location, animal: chosen} = selection;
        if (!location && !chosen) return;
        if (how.fly) {
            if (location) pins.current?.showPlace(location);
            else if (animalPlaces) {
                // Its places that the filters leave. If it lives in none of those, the filters go: they would leave an empty map.
                const left = animalPlaces.filter((slug) => shown.has(slug));
                if (left.length === 0) {
                    setRegion("");
                    setKinds(new Set());
                }
                pins.current?.showPlaces(left.length > 0 ? left : animalPlaces);
            } else return; // The lists are still loading: come back when they are here.
        }
        after.current = null;
        if (how.focus) heading.current?.focus({preventScroll: true});
        // On a phone the panel is below the map: make sure its top can be seen, and the map with it.
        const top = panel.current?.getBoundingClientRect().top ?? 0;
        const height = window.innerHeight;
        if (top > height * 0.7 || top < 0) {
            const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
            window.scrollBy({top: top < 0 ? top - 96 : top - height * 0.45, behavior: calm ? "auto" : "smooth"});
        }
    }, [animalPlaces, file, mapReady, selection, shown]);

    // A long list starts at its top again.
    useEffect(() => {
        panel.current?.scrollTo({top: 0});
    }, [selection]);

    const onView = useCallback((slugs: string[]) => {
        setMapReady(true);
        setInView(new Set(slugs));
    }, []);
    const pickFromMap = useCallback((slug: string) => choose({animal: selection.animal, location: slug}, {focus: false, fly: false}), [choose, selection.animal]);
    const pickFromList = useCallback((slug: string) => choose({animal: selection.animal, location: slug}, {focus: true, fly: true}), [choose, selection.animal]);
    const pickFromSearch = useCallback((choice: AnimalMapSearchChoice) => choose(
        choice.kind === "animal" ? {animal: choice.slug, location: null} : {animal: null, location: choice.slug},
        {focus: false, fly: true}
    ), [choose]);
    const goBack = useCallback(() => {
        const next = {animal: selection.location ? selection.animal : null, location: null};
        choose(next, {focus: true, fly: Boolean(next.animal)});
        // Back to the list of places: nothing to fly to, so the effect above does not run.
        if (!next.animal) window.requestAnimationFrame(() => heading.current?.focus({preventScroll: true}));
    }, [choose, selection]);

    const pickRegion = (next: string) => {
        setRegion(next);
        pins.current?.showPlaces(next ? (file?.places ?? []).filter((entry) => entry.region === next).map((entry) => entry.slug) : [], true);
    };
    const toggleKind = (kind: AnimalMapKind) => setKinds((now) => {
        const next = new Set(now);
        if (!next.delete(kind)) next.add(kind);
        return next.size === ANIMAL_MAP_KINDS.length ? new Set() : next;
    });

    if (failed) {
        return (
            <p role="alert" className="grid h-full place-content-center gap-2 border border-line-300 p-6 text-center text-ink-200">
                {words.failed}
                <button type="button" onClick={loadPlaces} className="min-h-11 font-semibold text-primary-200 underline underline-offset-4">{words.retry}</button>
            </p>
        );
    }
    if (!file) return <p className="grid h-full animate-pulse place-content-center border border-line-300 p-6 text-center text-ink-300">{words.loadingMap}</p>;

    const chip = "inline-flex min-h-11 shrink-0 items-center gap-2 border px-3 text-sm font-semibold transition-colors";
    const chipLook = (on: boolean) => on ? "border-primary-400 bg-primary-400/15 text-white" : "border-line-200 text-ink-200 hover:border-primary-400/60";
    const names = {placeName, placeDetail, count};
    const status = place
        ? `${placeName(place)}. ${!place.animals ? words.noList : place.animals === 1 ? words.onListOne : fill(words.onListMany, {count: count(place.animals)})}`
        : animal ? `${animal[1]}. ${animal[3] === 1 ? words.animalPlacesOne : fill(words.animalPlacesMany, {count: count(animal[3])})}` : "";

    return (
        <div onPointerEnter={lists ? undefined : loadAhead} onFocus={lists ? undefined : loadAhead} className="grid content-start gap-3">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 [@media(min-width:900px)]:grid-cols-[minmax(0,1fr)_auto_auto]">
                <div className={`min-w-0 col-span-2 ${compact ? "[@media(min-width:900px)]:col-span-3" : "[@media(min-width:900px)]:col-span-1"}`}>
                    <AnimalMapSearch
                        locale={locale}
                        places={file.places}
                        animals={file.animals}
                        placeName={placeName}
                        placeDetail={placeDetail}
                        animalDetail={animalDetail}
                        words={words}
                        onChoose={pickFromSearch}
                    />
                </div>
                {compact ? null : (
                    <>
                        <label className="grid min-w-0">
                            <span className="sr-only">{words.regionLabel}</span>
                            <select
                                value={region}
                                onChange={(event) => pickRegion(event.target.value)}
                                className="h-12 w-full min-w-0 rounded-none border border-line-200 bg-canvas-900 px-3 text-base text-white outline-none focus:border-primary-400"
                            >
                                <option value="">{words.allRegions}</option>
                                {ANIMAL_MAP_REGIONS.filter((entry) => file.places.some((each) => each.region === entry)).map((entry) => (
                                    <option key={entry} value={entry}>{words.regions[entry]}</option>
                                ))}
                            </select>
                        </label>
                        <button
                            type="button"
                            role="switch"
                            aria-checked={photos}
                            onClick={() => setPhotos(!photos)}
                            className={`${chip} min-h-12 text-left ${chipLook(photos)}`}
                        >
                            <span className="max-w-[7rem] text-xs leading-4 [@media(min-width:900px)]:max-w-none [@media(min-width:900px)]:text-sm">{words.photosSwitch}</span>
                            <span aria-hidden="true" className={`relative h-5 w-9 shrink-0 border ${photos ? "border-primary-400 bg-primary-400/40" : "border-line-100"}`}>
                                <span className={`absolute top-0.5 h-3.5 w-3.5 bg-ink-200 transition-all ${photos ? "left-[1.125rem]" : "left-0.5"}`} />
                            </span>
                        </button>
                    </>
                )}
            </div>
            {compact ? null : (
                <div role="group" aria-label={words.filtersLabel} className="-mx-4 -my-1 flex gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:mx-0 md:flex-wrap md:overflow-visible md:px-0">
                    <button type="button" aria-pressed={kinds.size === 0} onClick={() => setKinds(new Set())} className={`${chip} ${chipLook(kinds.size === 0)}`}>{words.allPlaces}</button>
                    {ANIMAL_MAP_KINDS.map((kind) => (
                        <button key={kind} type="button" aria-pressed={kinds.has(kind)} onClick={() => toggleKind(kind)} className={`${chip} ${chipLook(kinds.has(kind))}`}>
                            <KindMark kind={kind} />{words.kinds[kind]}
                        </button>
                    ))}
                </div>
            )}
            {photos ? <p className="text-sm text-ink-300">{words.photosOn}</p> : null}

            <div className={`grid gap-3 [@media(min-width:900px)]:grid-cols-[minmax(0,1fr)_24rem] ${compact ? "[@media(min-width:900px)]:h-[34rem]" : "[@media(min-width:900px)]:h-[42rem]"}`}>
                <div className={`min-w-0 ${compact ? "h-[20rem]" : "h-[24rem]"} [@media(min-width:900px)]:h-full`}>
                    <p id={helpId} className="sr-only">{words.mapHelp}</p>
                    <AnimalMapPins
                        key={file.version}
                        ref={pins}
                        places={file.places}
                        shown={shown}
                        lit={lit}
                        selected={place?.slug ?? null}
                        sizeOf={sizeOf}
                        animals={mapAnimals}
                        describe={(entry, standing) => ({name: placeName(entry), detail: [nameOf(standing), value(entry) || placeDetail(entry)].filter(Boolean).join(", ")})}
                        onPick={pickFromMap}
                        onView={onView}
                        label={words.mapLabel}
                        helpId={helpId}
                        zoomInLabel={words.zoomIn}
                        zoomOutLabel={words.zoomOut}
                    />
                </div>
                <div ref={panel} className="min-w-0 border border-line-300 bg-surface-900 [@media(min-width:900px)]:overflow-y-auto">
                    {place ? (
                        <PlacePanel
                            key={place.slug}
                            ref={heading}
                            {...names}
                            locale={locale}
                            place={place}
                            indexes={lists ? lists[place.slug] ?? null : null}
                            animals={file.animals}
                            failed={listsFailed}
                            onRetry={loadLists}
                            standing={standing}
                            cameFrom={animal && (!lit || lit.has(place.slug)) ? animal[1] : null}
                            nearby={nearestPlaces(file.places, place, NEARBY)}
                            words={words}
                            onBack={goBack}
                            onPick={pickFromList}
                        />
                    ) : animal ? (
                        <AnimalPanel
                            ref={heading}
                            {...names}
                            animal={animal}
                            places={animalPlaces?.flatMap((slug) => shown.has(slug) ? bySlug.get(slug) ?? [] : []) ?? null}
                            failed={listsFailed}
                            onRetry={loadLists}
                            value={value}
                            words={words}
                            onBack={goBack}
                            onPick={pickFromList}
                        />
                    ) : (
                        <PlaceListPanel ref={heading} {...names} places={listed} photos={photos} value={value} words={words} onPick={pickFromList} />
                    )}
                </div>
            </div>
            {compact ? (
                <Link href="/animal-map" className="inline-flex min-h-11 w-fit items-center text-sm font-semibold text-primary-200 underline underline-offset-4">{words.openFullMap}</Link>
            ) : null}
            <p className="sr-only" aria-live="polite">{status}</p>
        </div>
    );
}

/** Somebody reaches for the map: fetch the lists now, so that the first pin opens at once. A failure shows only when a list is needed. */
function loadAhead() {
    loadAnimalMapLists().catch(() => undefined);
}

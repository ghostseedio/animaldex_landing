"use client";

import {useCallback, useEffect, useId, useMemo, useRef, useState} from "react";
import {AnimalPanel, KindMark, PlaceListPanel, PlacePanel} from "@/app/[locale]/(composited)/animal-map/_components/animal-map-panel";
import AnimalMapPins, {type AnimalMapPinsHandle} from "@/app/[locale]/(composited)/animal-map/_components/animal-map-pins";
import AnimalMapSearch, {type AnimalMapSearchChoice} from "@/app/[locale]/(composited)/animal-map/_components/animal-map-search";
import {loadAnimalMap, loadAnimalMapLists} from "@/app/[locale]/(composited)/animal-map/_components/animal-map-store";
import {
    ANIMAL_MAP_KINDS, ANIMAL_MAP_REGIONS, animalMapAddress, animalMapKind, countryName, fill, localPlaceName, nearestPlaces, placesWithAnimal,
    readAnimalMapSelection,
    type AnimalMapAnimal, type AnimalMapFile, type AnimalMapKind, type AnimalMapLists, type AnimalMapPlace, type AnimalMapSelection
} from "@/lib/animal-map";
import {animalSpots} from "@/lib/animal-map-room";
import {animalMapWords} from "@/lib/animal-map-words";

const NEARBY = 5;
const NOTHING: AnimalMapSelection = {animal: null, location: null};
/** The box while the map is on its way, or not coming. */
const WAITING = "grid h-full place-content-center justify-items-center gap-2 rounded-control bg-white/[0.06] p-6 text-center";
const animalsOf = (place: AnimalMapPlace) => place.animals;
const photographedOf = (place: AnimalMapPlace) => place.photographed ?? 0;

/** The world animal map with its search, filters and panel. Loaded by animal-world-map-loader when it comes into view. */
export default function AnimalWorldMap({locale}: {locale: string}) {
    const words = animalMapWords(locale);
    const id = useId();
    const helpId = `${id}-help`;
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
        if (asked.current || !file) return;
        asked.current = true;
        const wanted = readAnimalMapSelection(window.location.search);
        const animal = wanted.animal && animalAt.has(wanted.animal) ? wanted.animal : null;
        const location = wanted.location && bySlug.has(wanted.location) ? wanted.location : null;
        if (animal || location) setSelection({animal, location});
    }, [animalAt, bySlug, file]);

    const shown = useMemo(() => new Set((file?.places ?? [])
        .filter((place) => (kinds.size === 0 || kinds.has(animalMapKind(place.type))) && (!region || place.region === region))
        .map((place) => place.slug)), [file, kinds, region]);

    const animalIndex = selection.animal ? animalAt.get(selection.animal) : undefined;
    const animal = animalIndex === undefined ? null : file?.animals[animalIndex] ?? null;
    const place = selection.location ? bySlug.get(selection.location) ?? null : null;
    const animalPlaces = useMemo(() => lists && animalIndex !== undefined ? placesWithAnimal(lists, animalIndex) : null, [animalIndex, lists]);
    const lit = useMemo(() => animalPlaces ? new Set(animalPlaces) : null, [animalPlaces]);

    // The animals that may stand on the map. A chosen animal stands for every place where it lives, the most typical first.
    // The photo switch compares numbers, and those are the sizes of the dots.
    const mapAnimals = useMemo(() => {
        const chosen = selection.animal;
        if (photos) return [];
        const places: AnimalMapPlace[] = chosen && animalPlaces
            ? animalPlaces.flatMap((slug) => bySlug.get(slug) ?? []).map((entry) => ({...entry, animal: chosen, more: []}))
            : file?.places ?? [];
        return animalSpots(places.filter(({slug}) => shown.has(slug)));
    }, [animalPlaces, bySlug, file, photos, selection.animal, shown]);

    const standing = useMemo(() => mapAnimals.filter((spot) => spot.place === place?.slug).flatMap(({animal: slug}) => {
        const name = nameOf(slug);
        return name ? {slug, name} : [];
    }), [mapAnimals, nameOf, place]);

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
        window.history.replaceState(window.history.state, "", animalMapAddress(window.location.pathname, window.location.search, next) + window.location.hash);
    }, []);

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
            <p role="alert" className={`${WAITING} text-ink-200`}>
                {words.failed}
                <button type="button" onClick={loadPlaces} className="link min-h-11">{words.retry}</button>
            </p>
        );
    }
    if (!file) return <p className={`${WAITING} text-ink-300`}>{words.loadingMap}</p>;

    const names = {placeName, placeDetail, count};
    const status = place
        ? `${placeName(place)}. ${!place.animals ? words.noList : place.animals === 1 ? words.onListOne : fill(words.onListMany, {count: count(place.animals)})}`
        : animal ? `${animal[1]}. ${animal[3] === 1 ? words.animalPlacesOne : fill(words.animalPlacesMany, {count: count(animal[3])})}` : "";

    return (
        <div onPointerEnter={lists ? undefined : loadAhead} onFocus={lists ? undefined : loadAhead} className="grid content-start gap-5">
            <div className="grid gap-4 [@media(min-width:900px)]:grid-cols-[minmax(0,1fr)_24rem] [@media(min-width:900px)]:gap-6">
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
                <div>
                    <label htmlFor={`${id}-region`} className="label block">{words.regionLabel}</label>
                    <select id={`${id}-region`} value={region} onChange={(event) => pickRegion(event.target.value)} className="field mt-2">
                        <option value="">{words.allRegions}</option>
                        {ANIMAL_MAP_REGIONS.filter((entry) => file.places.some((each) => each.region === entry)).map((entry) => (
                            <option key={entry} value={entry}>{words.regions[entry]}</option>
                        ))}
                    </select>
                </div>
            </div>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
                <div role="group" aria-label={words.filtersLabel} className="flex flex-wrap gap-2">
                    <button type="button" aria-pressed={kinds.size === 0} onClick={() => setKinds(new Set())} className="chip chip-link">{words.allPlaces}</button>
                    {ANIMAL_MAP_KINDS.map((kind) => (
                        <button key={kind} type="button" aria-pressed={kinds.has(kind)} onClick={() => toggleKind(kind)} className="chip chip-link">
                            <KindMark kind={kind} />{words.kinds[kind]}
                        </button>
                    ))}
                </div>
                <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-[0.9375rem] font-semibold text-ink-200">
                    <input type="checkbox" checked={photos} onChange={(event) => setPhotos(event.target.checked)} className="h-5 w-5" />
                    {words.photosSwitch}
                </label>
            </div>
            {photos ? <p className="text-[0.9375rem] text-ink-300">{words.photosOn}</p> : null}

            <div className="grid gap-6 [@media(min-width:900px)]:h-[42rem] [@media(min-width:900px)]:grid-cols-[minmax(0,1fr)_24rem]">
                <div className="h-[24rem] min-w-0 [@media(min-width:640px)_and_(max-width:899px)_and_(min-height:700px)]:h-[32rem] [@media(min-width:900px)]:h-full">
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
                <div ref={panel} className="min-w-0 [@media(min-width:900px)]:overflow-y-auto [@media(min-width:900px)]:pr-3">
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
            <p className="sr-only" aria-live="polite">{status}</p>
        </div>
    );
}

/** Somebody reaches for the map: fetch the lists now, so that the first pin opens at once. A failure shows only when a list is needed. */
function loadAhead() {
    loadAnimalMapLists().catch(() => undefined);
}

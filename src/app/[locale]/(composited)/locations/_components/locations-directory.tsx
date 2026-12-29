"use client";

import Image from "next/image";
import {useEffect, useMemo, useState, type ReactNode} from "react";
import {loadAnimalMapLists} from "@/app/[locale]/(composited)/animal-map/_components/animal-map-store";
import {usePlainLinks} from "@/app/[locale]/(composited)/locations/_components/use-plain-links";
import type {LocationHubRegion} from "@/data/location-types";
import {placesWithAnimal, WHOLE_WORDS} from "@/lib/animal-map";
import {animalsCalled} from "@/lib/animal-map-other-names";
import {
    allNames, closestName, countPlaces, filterPlaces, hasType, HUB_TYPES, isCalled, nameMatches, unpackPlaces,
    type DirectoryPlace, type HubType, type PlaceTest
} from "@/lib/location-directory";
import {fillLocationsWords} from "@/lib/page-locations-words";

/** A guide shown with its photo. */
export type DirectoryPhoto = [slug: string, name: string, src: string, alt: string, englishOnly?: 1];

export type DirectoryRegion = {
    region: LocationHubRegion;
    /** Animals many of its guides name, ready to read. */
    animals: string;
    /** `packPlaces`: countries with the places inside them. */
    places: string;
    /** `packPlaces`: regions that belong to no one country. */
    acrossBorders: string;
    photos: DirectoryPhoto[];
};

export type DirectoryLabels = {
    title: string;
    description: string;
    numbers: string;
    photoCredit: string;
    searchPlaceholder: string;
    allRegions: string;
    regions: Record<LocationHubRegion, string>;
    typeTitle: string;
    typeDescription: string;
    types: Record<HubType, string>;
    animals: string;
    /** "{count} guides", "{count} of {total} guides", "places where {animal} lives", "places where {animals} live", "{count} more". */
    guides: string;
    matches: string;
    withAnimal: string;
    withAnimals: string;
    moreAnimals: string;
    looking: string;
    failed: string;
    retry: string;
    acrossBorders: string;
    noneTitle: string;
    noneDescription: string;
    showAll: string;
};

type LocationsDirectoryProps = {locale: string; regions: DirectoryRegion[]; labels: DirectoryLabels};

/** The animals called what was typed: how close the name is (`searchRank`), their names, the best known first, and their places. */
type AnimalsFound = {rank: number; names: string[]; places: ReadonlySet<string>};
/** null: no animal is called that. "failed": the lists could not be loaded. */
type AnimalAnswer = {query: string; found: AnimalsFound | null | "failed"};

/**
 * The list follows once typing pauses, in milliseconds. A timer and not useDeferredValue: that one waits for as long as
 * the router has a page under way.
 */
const TYPING_PAUSE = 150;
/** Shorter words are looked for among the places only. */
const ANIMAL_SEARCH_LENGTH = 3;
/** Of many animals by one name, so many are named. */
const NAMED = 3;

/** The animals by that name and the places that have one of them on their list, from the world map's own files. */
async function findAnimals(query: string, locale: string): Promise<AnimalsFound | null> {
    const {file, lists} = await loadAnimalMapLists();
    const called = animalsCalled(file.animals, query, locale);
    return called && {
        rank: called.rank,
        names: called.indexes.map((index) => file.animals[index][1]),
        places: new Set(called.indexes.flatMap((index) => placesWithAnimal(lists, index)))
    };
}

/** "places where Lion lives", "places where African Bush Elephant, Asian Elephant, and 2 more live". */
function whereTheyLive({names}: AnimalsFound, labels: DirectoryLabels, locale: string): string {
    if (names.length === 1) return fillLocationsWords(labels.withAnimal, {animal: names[0]});
    const more = names.length - NAMED;
    const listed = more > 1 ? [...names.slice(0, NAMED), fillLocationsWords(labels.moreAnimals, {count: more})] : names;
    return fillLocationsWords(labels.withAnimals, {animals: new Intl.ListFormat(locale).format(listed)});
}

const LINK_BUTTON = "min-h-11 text-left text-primary-200 underline underline-offset-4 hover:text-primary-100";
const CHIP = "min-h-11 shrink-0 rounded-full px-4 text-sm font-semibold transition";
const CHIP_OFF = "bg-white/[0.06] text-ink-100 hover:bg-white/10";

function Chips({label, children}: {label: string; children: ReactNode}) {
    return <div role="group" aria-label={label} className="mt-4 flex gap-2 overflow-x-auto pb-2">{children}</div>;
}

/** The look of a list of places, said once on the block around them: 640 places carry no class of their own. */
const PLACES = [
    "text-sm leading-7 text-ink-400 [&_a:hover]:text-primary-200 [&_h4]:mt-8 [&_h4]:font-display [&_h4]:text-xl [&_h4]:font-bold [&_h4]:text-white",
    "[&>ul]:columns-2 [&>ul]:gap-6 md:[&>ul]:columns-3 xl:[&>ul]:columns-4 [&>ul>li]:mb-1 [&>ul>li>a]:text-[15px] [&>ul>li>a]:font-semibold [&>ul>li>a]:text-ink-100",
    "[&_ul_ul]:mb-2 [&_ul_ul]:border-l [&_ul_ul]:border-line-300 [&_ul_ul]:pl-3 [&_ul_ul_a]:text-ink-200 [&_li]:break-inside-avoid-column [&_li:has(ul)]:break-inside-auto [&_a]:break-words"
].join(" ");

/** An English-only guide keeps its English address on the other language's page. */
const guidePath = (slug: string, locale: string, englishOnly: boolean) => `${locale === "en" || englishOnly ? "" : `/${locale}`}/locations/${slug}`;

function Places({places, locale}: {places: DirectoryPlace[]; locale: string}) {
    return (
        <ul>
            {places.map((place) => (
                <li key={place.slug}>
                    <a href={guidePath(place.slug, locale, place.englishOnly)} hrefLang={locale !== "en" && place.englishOnly ? "en" : undefined}>{place.name}</a>
                    {place.animals ? `\u00a0${place.animals}` : null}
                    {place.inside.length ? <Places places={place.inside} locale={locale} /> : null}
                </li>
            ))}
        </ul>
    );
}

/**
 * Every guide as a plain link, by part of the world and country, with a search and two filters over it. The server
 * writes all of it into the HTML; the browser only hides what does not match.
 */
export default function LocationsDirectory({locale, regions, labels}: LocationsDirectoryProps) {
    const [region, setRegion] = useState<LocationHubRegion | null>(null);
    const [type, setType] = useState<HubType | null>(null);
    const [typed, setTyped] = useState("");
    const [query, setQuery] = useState("");
    const [answer, setAnswer] = useState<AnimalAnswer | null>(null);
    /** The word that names a place too, but that the reader wants as an animal: "kangaroo" on Kangaroo Island. */
    const [animalWanted, setAnimalWanted] = useState<string | null>(null);
    const [attempt, setAttempt] = useState(0);
    const openPlainLink = usePlainLinks();

    const world = useMemo(() => regions.map((row) => ({
        ...row,
        places: unpackPlaces(row.places),
        acrossBorders: unpackPlaces(row.acrossBorders)
    })), [regions]);
    const total = useMemo(() => world.reduce((sum, row) => sum + countPlaces(row.places) + countPlaces(row.acrossBorders), 0), [world]);

    useEffect(() => {
        const pause = window.setTimeout(() => setQuery(typed.trim()), TYPING_PAUSE);
        return () => window.clearTimeout(pause);
    }, [typed]);

    // The closer name wins, a place's before an animal's: "elephant" is every elephant before it is Addo Elephant National
    // Park, and "turkey" is the country. The very name of a place needs no look at the animals.
    const names = useMemo(() => world.flatMap((row) => [labels.regions[row.region], ...allNames(row.places), ...allNames(row.acrossBorders)]), [world, labels.regions]);
    const placeRank = useMemo(() => query ? closestName(names, query) : 0, [names, query]);
    const asksForAnimal = query.length >= ANIMAL_SEARCH_LENGTH && placeRank > 0;

    useEffect(() => {
        if (!asksForAnimal) return;
        let left = false;
        const tell = (found: AnimalAnswer["found"]) => { if (!left) setAnswer({query, found}); };
        findAnimals(query, locale).then(tell, () => tell("failed"));
        return () => { left = true; };
    }, [asksForAnimal, query, locale, attempt]);

    const answered = asksForAnimal && answer?.query === query ? answer.found : undefined;
    const failed = answered === "failed" && placeRank === Infinity;
    const found = answered && answered !== "failed" ? answered : null;
    const animals = found && (found.rank < placeRank || animalWanted === query) ? found : null;
    const shown = useMemo(() => world.map((row) => {
        const wholeRegion = !query || (!animals && nameMatches(labels.regions[row.region], query));
        const wanted: PlaceTest = animals ? (place) => animals.places.has(place.slug) : isCalled(query);
        const passes: PlaceTest = (place, around) => (!type || hasType(place, type)) && (wholeRegion || wanted(place, around));
        const hidden = region !== null && region !== row.region;
        const places = filterPlaces(hidden ? [] : row.places, passes);
        const acrossBorders = filterPlaces(hidden ? [] : row.acrossBorders, passes);
        return {...row, places: places.places, acrossBorders: acrossBorders.places, count: places.count + acrossBorders.count};
    }).filter((row) => row.count > 0), [world, labels.regions, query, type, region, animals]);
    const count = shown.reduce((sum, row) => sum + row.count, 0);
    const looking = asksForAnimal && answered === undefined && placeRank === Infinity;
    const picky = Boolean(query || type);

    const showAll = () => {
        setRegion(null);
        setType(null);
        setTyped("");
    };

    return (
        <section id="location-guides" className="scroll-mt-28">
            <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
                <div className="max-w-2xl">
                    <h2 className="font-display text-4xl font-bold text-white md:text-5xl">{labels.title}</h2>
                    <p className="mt-3 text-lg text-ink-200">{labels.description}</p>
                </div>
                <label className="block w-full md:max-w-sm">
                    <span className="sr-only">{labels.searchPlaceholder}</span>
                    <input
                        type="search"
                        value={typed}
                        onChange={(event) => setTyped(event.target.value)}
                        placeholder={labels.searchPlaceholder}
                        className="min-h-12 w-full border border-white/10 bg-surface-900/70 px-4 text-white outline-none placeholder:text-ink-300 focus:border-primary-400/60"
                    />
                </label>
            </div>

            <Chips label={labels.allRegions}>
                <button type="button" aria-pressed={!region} onClick={() => setRegion(null)} className={`${CHIP} ${region ? CHIP_OFF : "bg-primary-400 text-canvas-950"}`}>{labels.allRegions}</button>
                {world.map((row) => (
                    <button key={row.region} type="button" aria-pressed={region === row.region} onClick={() => setRegion(row.region)} className={`${CHIP} ${region === row.region ? "bg-primary-400 text-canvas-950" : CHIP_OFF}`}>{labels.regions[row.region]}</button>
                ))}
            </Chips>

            <h3 className="mt-8 font-display text-2xl font-bold text-white">{labels.typeTitle}</h3>
            <p className="mt-2 max-w-2xl text-base text-ink-200">{labels.typeDescription}</p>
            <Chips label={labels.typeTitle}>
                {HUB_TYPES.map((entry) => (
                    <button key={entry} type="button" aria-pressed={type === entry} onClick={() => setType(type === entry ? null : entry)} className={`${CHIP} ${type === entry ? "bg-amber-200 text-canvas-950" : CHIP_OFF}`}>{labels.types[entry]}</button>
                ))}
            </Chips>

            <p className="mt-6 max-w-3xl text-sm leading-6 text-ink-300">{labels.numbers} {labels.photoCredit}</p>
            <p aria-live="polite" className="mt-2 text-sm font-semibold text-ink-200">
                {looking ? labels.looking : failed ? labels.failed : fillLocationsWords(count === total ? labels.guides : labels.matches, {count, total})}
                {animals ? ` · ${whereTheyLive(animals, labels, locale)}` : null}
                {failed ? <>{" "}<button type="button" onClick={() => { setAnswer(null); setAttempt(attempt + 1); }} className={LINK_BUTTON}>{labels.retry}</button></> : null}
                {found && !animals && found.rank <= WHOLE_WORDS ? <>{" · "}<button type="button" onClick={() => setAnimalWanted(query)} className={LINK_BUTTON}>{whereTheyLive(found, labels, locale)}</button></> : null}
            </p>

            {count === 0 && !looking && !failed ? (
                <div className="mt-8 bg-surface-900/60 px-6 py-14 text-center">
                    <h3 className="font-display text-3xl font-bold text-white">{labels.noneTitle}</h3>
                    <p className="mx-auto mt-3 max-w-xl text-lg text-ink-200">{labels.noneDescription}</p>
                    <button type="button" onClick={showAll} className="mt-6 min-h-12 rounded-full bg-primary-400 px-6 font-bold text-canvas-950">{labels.showAll}</button>
                </div>
            ) : null}

            <div onClick={openPlainLink}>
                {shown.map((row) => (
                    <section key={row.region} id={row.region} aria-labelledby={`${row.region}-title`} className="mt-10 grid scroll-mt-28 gap-6 border-t border-line-300 pt-6 lg:grid-cols-[17rem_minmax(0,1fr)] lg:gap-10">
                        <div>
                            <h3 id={`${row.region}-title`} className="font-display text-3xl font-bold text-white md:text-4xl">{labels.regions[row.region]}</h3>
                            <p className="mt-1 text-sm text-ink-300">{fillLocationsWords(labels.guides, {count: row.count})}</p>
                            {row.animals && !picky ? <p className="mt-3 text-sm leading-6 text-ink-200"><b className="font-semibold text-white">{labels.animals}:</b> {row.animals}</p> : null}
                            {row.photos.length && !picky ? (
                                <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-1 [&>a]:relative [&>a]:overflow-hidden [&>a]:border [&>a]:border-line-300 [&>a:hover]:border-primary-500/50 [&_img]:aspect-[3/2] [&_img]:w-full [&_img]:object-cover [&_span]:block [&_span]:bg-surface-900/75 [&_span]:px-3 [&_span]:py-2 [&_span]:text-sm [&_span]:font-semibold [&_span]:text-white">
                                    {row.photos.map(([slug, name, src, alt, englishOnly]) => (
                                        <a key={slug} href={guidePath(slug, locale, Boolean(englishOnly))}>
                                            <Image src={src} alt={alt} width={300} height={200} />
                                            <span>{name}</span>
                                        </a>
                                    ))}
                                </div>
                            ) : null}
                        </div>
                        <div className={PLACES}>
                            {row.places.length ? <Places places={row.places} locale={locale} /> : null}
                            {row.acrossBorders.length ? (
                                <>
                                    <h4>{labels.acrossBorders}</h4>
                                    <Places places={row.acrossBorders} locale={locale} />
                                </>
                            ) : null}
                        </div>
                    </section>
                ))}
            </div>
        </section>
    );
}

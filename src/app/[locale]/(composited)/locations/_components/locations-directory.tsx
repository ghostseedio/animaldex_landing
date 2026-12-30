"use client";

import Image from "next/image";
import {useEffect, useId, useMemo, useState} from "react";
import {keptInAddress, useBeforePaint, useKept} from "@/app/[locale]/(composited)/_components/use-kept";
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
    /** What the number beside a place means, and where a photo's credit is. */
    numbers: string;
    search: string;
    region: string;
    allRegions: string;
    regions: Record<LocationHubRegion, string>;
    type: string;
    allTypes: string;
    types: Record<HubType, string>;
    animals: string;
    /** "1 guide", "{count} guides", "{count} of {total} guides", "places where {animal} lives", "places where {animals} live", "{count} more". */
    guide: string;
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

/** The last animal looked for in this visit. Back shows its places at once, so that the reader lands where they were. */
const last: {answer: AnimalAnswer | null; animalWanted: string | null} = {answer: null, animalWanted: null};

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

const LINK_BUTTON = "link min-h-6 [text-align:start]";

/** The look of a list of places, said once on the block around them: 640 places carry no class of their own. */
const PLACES = [
    "text-[0.9375rem] leading-7 text-ink-300 [&_a:hover]:text-primary-200 [&_h4]:mt-6 [&_h4]:font-sans [&_h4]:text-[1.0625rem] [&_h4]:font-semibold [&_h4]:text-white",
    "[&>ul]:columns-2 [&>ul]:gap-6 md:[&>ul]:columns-3 xl:[&>ul]:columns-5 [&>ul>li]:mb-1 [&>ul>li>a]:font-semibold [&>ul>li>a]:text-ink-100",
    "[&_ul_ul]:mb-2 [&_ul_ul]:border-l [&_ul_ul]:border-white/10 [&_ul_ul]:pl-3 [&_ul_ul_a]:text-ink-200 [&_li]:break-inside-avoid-column [&_li:has(ul)]:break-inside-auto [&_a]:break-words"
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
 * Every guide as a plain link, in a fold-out for each part of the world, with a search and two pickers over them. The
 * server writes all of it into the HTML; the browser only hides what does not match, and opens what does.
 */
export default function LocationsDirectory({locale, regions, labels}: LocationsDirectoryProps) {
    const [pickedRegion, setRegion] = useKept("region");
    const [pickedType, setType] = useKept("type");
    const [typed, setTyped] = useKept("q");
    const region = regions.find((row) => row.region === pickedRegion)?.region ?? null;
    const type = HUB_TYPES.find((entry) => entry === pickedType) ?? null;
    const [query, setQuery] = useState("");
    const [answer, setAnswer] = useState(() => last.answer);
    /** The word that names a place too, but that the reader wants as an animal: "kangaroo" on Kangaroo Island. */
    const [animalWanted, setAnimalWanted] = useState(() => last.animalWanted);
    const [attempt, setAttempt] = useState(0);
    const openPlainLink = usePlainLinks();
    const id = useId();

    const world = useMemo(() => regions.map((row) => ({
        ...row,
        places: unpackPlaces(row.places),
        acrossBorders: unpackPlaces(row.acrossBorders)
    })), [regions]);
    const total = useMemo(() => world.reduce((sum, row) => sum + countPlaces(row.places) + countPlaces(row.acrossBorders), 0), [world]);

    // The word the address came with is looked for at once: nobody is typing it.
    useBeforePaint(() => setQuery(keptInAddress("q")?.trim() ?? ""), []);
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
        const tell = (found: AnimalAnswer["found"]) => {
            if (left) return;
            if (found !== "failed") last.answer = {query, found};
            setAnswer({query, found});
        };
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
        setRegion("");
        setType("");
        setTyped("");
    };

    return (
        <section id="location-guides" className="scroll-mt-24">
            <h2 className="part-title">{labels.title}</h2>
            <p className="part-intro">{labels.description}</p>
            <form
                role="search"
                aria-label={labels.search}
                toolname="search_location_guides"
                tooldescription="Find AnimalDex guides to countries, regions, islands, cities and parks, by the name of the place or by an animal that lives there"
                onSubmit={(event) => event.preventDefault()}
                className="mt-5 grid max-w-5xl gap-x-4 gap-y-4 md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1.2fr)]"
            >
                <div>
                    <label htmlFor={`${id}-search`} className="label block">{labels.search}</label>
                    <input
                        id={`${id}-search`}
                        name="q"
                        type="search"
                        value={typed}
                        onChange={(event) => setTyped(event.target.value)}
                        autoComplete="off"
                        enterKeyHint="search"
                        toolparamdescription="A place or an animal, such as Kenya or elephant"
                        className="field mt-2"
                    />
                </div>
                <div>
                    <label htmlFor={`${id}-region`} className="label block">{labels.region}</label>
                    <select id={`${id}-region`} name="region" value={region ?? ""} onChange={(event) => setRegion(event.target.value)} className="field mt-2">
                        <option value="">{labels.allRegions}</option>
                        {world.map((row) => <option key={row.region} value={row.region}>{labels.regions[row.region]}</option>)}
                    </select>
                </div>
                <div>
                    <h3 className="label"><label htmlFor={`${id}-type`}>{labels.type}</label></h3>
                    <select id={`${id}-type`} name="type" value={type ?? ""} onChange={(event) => setType(event.target.value)} className="field mt-2">
                        <option value="">{labels.allTypes}</option>
                        {HUB_TYPES.map((entry) => <option key={entry} value={entry}>{labels.types[entry]}</option>)}
                    </select>
                </div>
            </form>

            <p aria-live="polite" className="label mt-6">
                {looking ? labels.looking : failed ? labels.failed : fillLocationsWords(count === total ? labels.guides : labels.matches, {count, total})}
                {animals ? ` · ${whereTheyLive(animals, labels, locale)}` : null}
                {failed ? <>{" "}<button type="button" onClick={() => { setAnswer(null); setAttempt(attempt + 1); }} className={LINK_BUTTON}>{labels.retry}</button></> : null}
                {found && !animals && found.rank <= WHOLE_WORDS ? <>{" · "}<button type="button" onClick={() => { last.animalWanted = query; setAnimalWanted(query); }} className={LINK_BUTTON}>{whereTheyLive(found, labels, locale)}</button></> : null}
            </p>

            {count === 0 && !looking && !failed ? (
                <div className="mt-6">
                    <h3 className="part-title-sm">{labels.noneTitle}</h3>
                    <p className="part-intro">{labels.noneDescription}</p>
                    <button type="button" onClick={showAll} className="btn btn-second mt-4">{labels.showAll}</button>
                </div>
            ) : null}

            <div onClick={openPlainLink} className="mt-3 border-t border-white/10">
                {shown.map((row) => (
                    <details key={row.region} id={row.region} open={picky || region !== null} className="fold scroll-mt-24">
                        <summary>
                            {row.photos[0] ? <Image src={row.photos[0][2]} alt="" width={64} height={64} className="h-[56px] w-[56px] rounded-control bg-white/[0.06] object-cover" /> : null}
                            <h3>{labels.regions[row.region]}</h3>
                            <span className="min-w-0 flex-1 text-[0.9375rem] font-medium text-ink-300">{fillLocationsWords(row.count === 1 ? labels.guide : labels.guides, {count: row.count})}</span>
                        </summary>
                        <div className="!max-w-none">
                            {row.photos.length && !picky ? (
                                <ul className="tiles tiles-photo mb-5 mt-1 max-w-md [&_h4]:mt-2">
                                    {row.photos.map(([slug, name, src, alt, englishOnly]) => (
                                        <li key={slug}>
                                            <a href={guidePath(slug, locale, Boolean(englishOnly))}>
                                                <Image src={src} alt={alt} width={300} height={225} />
                                                <h4>{name}</h4>
                                            </a>
                                        </li>
                                    ))}
                                </ul>
                            ) : null}
                            {row.animals && !picky ? <p className="mb-5 max-w-[44rem]"><b className="font-semibold text-white">{labels.animals}:</b> {row.animals}</p> : null}
                            <div className={PLACES}>
                                {row.places.length ? <Places places={row.places} locale={locale} /> : null}
                                {row.acrossBorders.length ? (
                                    <>
                                        <h4>{labels.acrossBorders}</h4>
                                        <Places places={row.acrossBorders} locale={locale} />
                                    </>
                                ) : null}
                            </div>
                        </div>
                    </details>
                ))}
            </div>
            <p className="label-sm mt-4 max-w-[44rem]">{labels.numbers}</p>
        </section>
    );
}

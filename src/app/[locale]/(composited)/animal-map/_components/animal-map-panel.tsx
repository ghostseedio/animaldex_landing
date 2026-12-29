"use client";

import Image from "next/image";
import {forwardRef, useMemo, useState, type ReactNode} from "react";
import Link from "@/app/[locale]/_components/link";
import {PIN_COLOR} from "@/app/[locale]/(composited)/animal-map/_components/animal-map-pins";
import {animalMapKind, fill, groupPlaceAnimals, type AnimalMapAnimal, type AnimalMapKind, type AnimalMapPlace} from "@/lib/animal-map";
import {englishAnimalWord} from "@/lib/animal-map-other-names";
import {mapAnimalPicture} from "@/lib/animal-map-paths";
import type {AnimalMapWords} from "@/lib/animal-map-words";

/** Places shown before "Show more". Beside the map the list scrolls in its own box; on a phone it is part of the page, so it stays short. */
const ROWS = 40;
const PHONE_ROWS = 8;

type Names = {
    placeName: (place: AnimalMapPlace) => string;
    placeDetail: (place: AnimalMapPlace) => string;
    count: (value: number) => string;
};

const quietButton = "min-h-11 text-left text-sm font-semibold text-primary-200 underline-offset-4 hover:underline focus-visible:underline";

/** The colour of a kind of place, as on the map: a filled dot, or a ring for countries. */
export function KindMark({kind}: {kind: AnimalMapKind}) {
    // Purple and green are drawn for the dark map; the edge keeps the pale ring visible on a white page.
    return (
        <span
            aria-hidden="true"
            className={`inline-block h-3 w-3 shrink-0 rounded-full border-2 ${kind === "country" ? "border-ink-300" : "border-transparent"}`}
            style={kind === "country" ? undefined : {backgroundColor: PIN_COLOR[kind]}}
        />
    );
}

/** The animal as it stands on the map. Nothing for the few that nobody has drawn yet: on the map they are dots. */
function MapAnimalPicture({slug}: {slug: string}) {
    const [missing, setMissing] = useState<string | null>(null);
    if (missing === slug) return null;
    return <Image src={mapAnimalPicture(slug)} alt="" width={64} height={48} unoptimized onError={() => setMissing(slug)} className="h-12 w-16 shrink-0 object-contain" />;
}

/** One heading for whatever the panel shows. It takes the focus when a button opened it, so nobody is left on a button that is gone. */
const PanelHeading = forwardRef<HTMLHeadingElement, {children: ReactNode}>(function PanelHeading({children}, ref) {
    return <h2 ref={ref} tabIndex={-1} className="break-words font-display text-2xl font-bold leading-tight text-white outline-none">{children}</h2>;
});

function PlaceRows({places, value, names, onPick, words}: {
    places: AnimalMapPlace[];
    value: (place: AnimalMapPlace) => string;
    names: Names;
    onPick: (slug: string) => void;
    words: AnimalMapWords;
}) {
    const [rows, setRows] = useState(() => window.matchMedia("(min-width: 900px)").matches ? ROWS : PHONE_ROWS);
    return (
        <>
            <ul className="border-t border-line-300">
                {places.slice(0, rows).map((place) => (
                    <li key={place.slug} className="border-b border-line-300">
                        <button
                            type="button"
                            onClick={() => onPick(place.slug)}
                            className="flex min-h-12 w-full items-center gap-3 px-1 py-2 text-left hover:bg-primary-400/10 focus-visible:bg-primary-400/10"
                        >
                            <KindMark kind={animalMapKind(place.type)} />
                            <span className="min-w-0 flex-1">
                                <span className="block break-words text-sm font-semibold text-white">{names.placeName(place)}</span>
                                <span className="block text-xs text-ink-300">{names.placeDetail(place)}</span>
                            </span>
                            <span className="shrink-0 text-xs tabular-nums text-ink-200">{value(place)}</span>
                        </button>
                    </li>
                ))}
            </ul>
            {places.length > rows ? (
                <button type="button" onClick={() => setRows(rows + ROWS)} className={quietButton}>{words.showMore}</button>
            ) : null}
        </>
    );
}

type ListPanelProps = Names & {
    places: AnimalMapPlace[];
    /** The numbers are of animals photographed by players. */
    photos: boolean;
    value: (place: AnimalMapPlace) => string;
    words: AnimalMapWords;
    onPick: (slug: string) => void;
};

/** Nothing chosen: the places in view, which is also the way to every pin for people who do not use the map itself. */
export const PlaceListPanel = forwardRef<HTMLHeadingElement, ListPanelProps>(function PlaceListPanel({places, photos, value, words, onPick, ...names}, heading) {
    const line = photos ? words.listPhotos : words.listInView;
    return (
        <div className="grid gap-3 p-4">
            <div>
                <PanelHeading ref={heading}>{words.listTitle}</PanelHeading>
                <p className="mt-1 text-sm leading-6 text-ink-300">{photos ? words.listHintDots : words.listHint}</p>
            </div>
            <p className="text-xs text-ink-300">{places.length ? fill(line, {count: names.count(places.length)}) : words.listNone}</p>
            <PlaceRows places={places} value={value} names={names} onPick={onPick} words={words} />
        </div>
    );
});

type PlacePanelProps = Names & {
    locale: string;
    place: AnimalMapPlace;
    /** Null while the lists are on their way. */
    indexes: readonly number[] | null;
    animals: readonly AnimalMapAnimal[];
    failed: boolean;
    onRetry: () => void;
    /** The animal that stands for this place on the map. */
    standing: {slug: string; name: string} | null;
    /** The animal somebody came from, when it is on this place's list. */
    cameFrom: string | null;
    nearby: AnimalMapPlace[];
    words: AnimalMapWords;
    onBack: () => void;
    onPick: (slug: string) => void;
};

/** One place: every animal on its list, by group, each a link to its page. */
export const PlacePanel = forwardRef<HTMLHeadingElement, PlacePanelProps>(function PlacePanel(props, heading) {
    const {locale, place, indexes, animals, failed, onRetry, standing, cameFrom, nearby, words, onBack, onPick, placeName, placeDetail, count} = props;
    const [filter, setFilter] = useState("");
    const groups = useMemo(() => groupPlaceAnimals(indexes ?? [], animals, filter, englishAnimalWord(filter, locale)), [animals, filter, indexes, locale]);
    const name = placeName(place);

    return (
        <article className="grid gap-4 p-4">
            <button type="button" onClick={onBack} className={`${quietButton} -mb-2 -mt-2`}>
                <span aria-hidden="true">← </span>{cameFrom ? fill(words.backToAnimal, {animal: cameFrom}) : words.backToPlaces}
            </button>
            {place.picture ? (
                <div>
                    <div className="relative aspect-[2/1] w-full overflow-hidden bg-canvas-850">
                        <Image src={place.picture} alt="" fill sizes="(min-width: 900px) 24rem, 100vw" className="object-cover" />
                    </div>
                    {/* Most photos are CC BY: every guide names the photographer and the licence under its picture. */}
                    <Link
                        href={`/locations/${place.slug}`}
                        locale={place.englishOnly ? "en" : undefined}
                        className="inline-block py-1 text-xs text-ink-300 underline underline-offset-4 hover:text-white"
                    >
                        {words.photoCredit}
                    </Link>
                </div>
            ) : null}
            <div>
                <PanelHeading ref={heading}>{name}</PanelHeading>
                <p className="mt-1 flex items-center gap-2 text-sm text-ink-300"><KindMark kind={animalMapKind(place.type)} />{placeDetail(place)}</p>
                {place.animals > 0 ? (
                    <p className="mt-3 font-semibold text-white">{place.animals === 1 ? words.onListOne : fill(words.onListMany, {count: count(place.animals)})}</p>
                ) : <p className="mt-3 text-sm leading-6 text-ink-200">{words.noList}</p>}
                {place.photographed ? (
                    <p className="mt-1 text-sm text-ink-300">{place.photographed === 1 ? words.photographedOne : fill(words.photographedMany, {count: count(place.photographed)})}</p>
                ) : null}
                {cameFrom ? <p className="mt-1 text-sm text-ink-300">{fill(words.alsoHere, {animal: cameFrom})}</p> : null}
                {standing ? (
                    <Link href={`/animals/${standing.slug}`} className="mt-3 flex w-fit items-center gap-3 text-sm font-semibold text-primary-200 underline-offset-4 hover:underline">
                        <MapAnimalPicture slug={standing.slug} />{fill(words.onTheMap, {animal: standing.name})}
                    </Link>
                ) : null}
            </div>
            <Link
                href={`/locations/${place.slug}`}
                locale={place.englishOnly ? "en" : undefined}
                className="inline-flex min-h-11 w-fit items-center border border-primary-400/50 px-4 text-sm font-semibold text-primary-200 hover:bg-primary-400/10"
            >
                {words.openGuide}
            </Link>

            {place.animals > 0 && !indexes ? (
                failed ? (
                    <p role="alert" className="text-sm text-ink-200">
                        {words.failedAnimals}{" "}
                        <button type="button" onClick={onRetry} className={quietButton}>{words.retry}</button>
                    </p>
                ) : <p className="animate-pulse text-sm text-ink-300">{words.loadingAnimals}</p>
            ) : null}

            {indexes ? (
                <div className="grid gap-4">
                    <label className="grid gap-1">
                        <span className="text-xs text-ink-300">{words.filterAnimals}</span>
                        <input
                            type="search"
                            value={filter}
                            onChange={(event) => setFilter(event.target.value)}
                            autoComplete="off"
                            className="h-11 w-full appearance-none rounded-none border border-line-200 bg-canvas-900 px-3 text-base text-white outline-none focus:border-primary-400"
                        />
                    </label>
                    {groups.length === 0 ? <p className="text-sm text-ink-300">{words.filterNone}</p> : null}
                    {groups.map((entry) => (
                        // A new filter starts with short lists again.
                        <AnimalGroup key={`${entry.group}-${filter ? "filtered" : "all"}`} title={words.groups[entry.group]} animals={entry.animals} open={Boolean(filter)} words={words} count={count} />
                    ))}
                </div>
            ) : null}

            {nearby.length > 0 ? (
                <div>
                    <h3 className="text-sm font-semibold text-ink-200">{words.nearby}</h3>
                    <ul className="mt-1 flex flex-wrap gap-x-4">
                        {nearby.map((other) => (
                            <li key={other.slug}><button type="button" onClick={() => onPick(other.slug)} className={quietButton}>{placeName(other)}</button></li>
                        ))}
                    </ul>
                </div>
            ) : null}
        </article>
    );
});

/** On a phone a long group shows its first dozen until asked; beside the map, where the panel scrolls, all of it shows at once. */
const SHORT_LIST = "[&>li:nth-child(n+13)]:hidden [@media(min-width:900px)]:[&>li:nth-child(n+13)]:list-item";

function AnimalGroup({title, animals, open, words, count}: {
    title: string;
    animals: AnimalMapAnimal[];
    open: boolean;
    words: AnimalMapWords;
    count: (value: number) => string;
}) {
    const [all, setAll] = useState(false);
    const cut = !open && !all && animals.length > 12;
    return (
        <section>
            <h3 className="border-b border-line-300 pb-1 text-sm font-semibold text-white">
                {title} <span className="font-normal text-ink-300">{count(animals.length)}</span>
            </h3>
            <ul className={`mt-1 grid grid-cols-2 gap-x-4 text-sm ${cut ? SHORT_LIST : ""}`}>
                {animals.map(([slug, name]) => (
                    <li key={slug} className="min-w-0 break-words">
                        <Link href={`/animals/${slug}`} className="inline-block py-1.5 text-ink-200 underline-offset-4 hover:text-primary-200 hover:underline">{name}</Link>
                    </li>
                ))}
            </ul>
            {cut ? (
                <button type="button" onClick={() => setAll(true)} className={`${quietButton} [@media(min-width:900px)]:hidden`}>
                    {fill(words.showAll, {count: count(animals.length)})}
                </button>
            ) : null}
        </section>
    );
}

type AnimalPanelProps = Names & {
    animal: AnimalMapAnimal;
    /** Null while the lists are on their way. */
    places: AnimalMapPlace[] | null;
    failed: boolean;
    onRetry: () => void;
    value: (place: AnimalMapPlace) => string;
    words: AnimalMapWords;
    onBack: () => void;
    onPick: (slug: string) => void;
};

/** One animal: every place it lives in, the most typical first. */
export const AnimalPanel = forwardRef<HTMLHeadingElement, AnimalPanelProps>(function AnimalPanel(props, heading) {
    const {animal: [slug, name, group, total], places, failed, onRetry, value, words, onBack, onPick, ...names} = props;
    return (
        <article className="grid gap-4 p-4">
            <button type="button" onClick={onBack} className={`${quietButton} -mb-2 -mt-2`}><span aria-hidden="true">← </span>{words.backToPlaces}</button>
            <div>
                <div className="flex items-end justify-between gap-3">
                    <PanelHeading ref={heading}>{name}</PanelHeading>
                    <MapAnimalPicture slug={slug} />
                </div>
                <p className="mt-1 text-sm text-ink-300">{words.groups[group]}</p>
                <p className="mt-3 font-semibold text-white">{total === 1 ? words.animalPlacesOne : fill(words.animalPlacesMany, {count: names.count(total)})}</p>
                {places && places.length < total ? <p className="mt-1 text-sm text-ink-300">{places.length === 1 ? words.animalFilteredOne : fill(words.animalFilteredMany, {count: names.count(places.length)})}</p> : null}
            </div>
            <Link href={`/animals/${slug}`} className="inline-flex min-h-11 w-fit items-center border border-primary-400/50 px-4 text-sm font-semibold text-primary-200 hover:bg-primary-400/10">
                {fill(words.animalPage, {animal: name})}
            </Link>
            {places ? (
                <div className="grid gap-2">
                    {places.length > 1 ? <p className="text-xs text-ink-300">{words.animalPlacesHint}</p> : null}
                    <PlaceRows key={slug} places={places} value={value} names={names} onPick={onPick} words={words} />
                </div>
            ) : failed ? (
                <p role="alert" className="text-sm text-ink-200">
                    {words.failedAnimals}{" "}
                    <button type="button" onClick={onRetry} className={quietButton}>{words.retry}</button>
                </p>
            ) : <p className="animate-pulse text-sm text-ink-300">{words.loadingAnimals}</p>}
        </article>
    );
});

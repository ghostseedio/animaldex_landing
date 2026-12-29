import {Fragment} from "react";
import Link from "@/app/[locale]/_components/link";
import {unpackPlaces, type SpeciesPlace} from "@/lib/species-places";
import {fillPlacesWords, speciesPlacesWords} from "@/lib/species-places-words";

type SpeciesPlacesProps = {
    locale: string;
    slug: string;
    /** The animal as a sentence says it: "lion", "African elephant". */
    animal: string;
    /** The recorded places to name, packed by `packPlaces`; empty when there are none. */
    places: string;
    shown: number;
    /** How many places there are in all. */
    total: number;
    /** How many of these have no record: it lives there, and we added it by hand. */
    byHand: number;
    /** Who the records come from: this animal's own page there, when we know it. */
    source: {name: string; url: string; licence: string};
    /** Places whose guide shows the animal although it has no records there (zoos above all), packed the same way. */
    guides: string;
};

/**
 * "Where it has been recorded": real places, by continent, each with a link to its guide. Open sighting records say so
 * (GBIF), not we; the credit stands under the list.
 *
 * Drawn through species-islands from one packed line: the links are in the HTML once and not again in React's copy.
 */
export default function SpeciesPlaces({locale, slug, animal, places, shown, total, byHand, source, guides}: SpeciesPlacesProps) {
    const words = speciesPlacesWords(locale);
    const recorded = total - byHand;
    const fill = (text: string) => fillPlacesWords(text, {animal, shown, total, recorded, byHand});
    const guidePlaces = unpackPlaces(guides).flatMap((group) => group.places);
    const linked = (list: SpeciesPlace[]) => list.map((place, index) => (
        <Fragment key={place.slug}>{index > 0 ? ", " : null}<Link href={`/locations/${place.slug}`}>{place.name}</Link></Fragment>
    ));

    return (
        // The line height keeps a finger's width between two links on a phone.
        <div className="mt-5 max-w-4xl text-base leading-8 text-ink-200 [&_a]:font-semibold [&_a]:text-primary-200 [&_a]:underline-offset-4 [&_a:hover]:underline [&_b]:text-white">
            {total > 0 ? (
                <>
                    <h3 className="font-display text-xl font-bold text-white">{fill(recorded > 0 ? words.title : words.titleByHand)}</h3>
                    <p className="mt-1">
                        {fill(recorded === 0 ? words.introByHand : recorded === 1 ? words.introOne : words.intro)}
                        {recorded > 0 && byHand > 0 ? ` ${fill(byHand === 1 ? words.byHandOne : words.byHand)}` : null}
                    </p>
                    <ul className="mt-3 flex flex-col gap-2">
                        {unpackPlaces(places).map((group) => (
                            <li key={group.region}><b>{words.regions[group.region] ?? words.regions.other}:</b> {linked(group.places)}</li>
                        ))}
                    </ul>
                    <p className="mt-3">
                        {shown < total ? `${fill(words.some)} ` : null}
                        {/* A reader of links needs the map once, not once per animal. */}
                        <Link href={`/animal-map?animal=${slug}`} rel="nofollow">{fill(total === 1 ? words.mapOne : words.mapAll)}</Link>
                    </p>
                    {recorded > 0 ? (
                        <p className="text-sm leading-6 text-ink-300">
                            {words.source} <a href={source.url} rel="noopener">{source.name}</a>. {source.licence}.
                        </p>
                    ) : null}
                </>
            ) : null}
            {guidePlaces.length > 0 ? (
                <p className={total > 0 ? "mt-3" : undefined}><b>{total > 0 ? words.guidesToo : words.guides}:</b> {linked(guidePlaces)}</p>
            ) : null}
        </div>
    );
}

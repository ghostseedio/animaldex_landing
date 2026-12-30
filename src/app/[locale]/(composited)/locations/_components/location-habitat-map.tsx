import HabitatMapDrawing, {
    type HabitatPin,
    type HabitatZone
} from "@/app/[locale]/(composited)/locations/_components/habitat-map-drawing";
import type {LocationMap} from "@/data/location-maps";
import {getSpeciesPictureName} from "@/data/species-artwork-index";
import {habitatAreaPath} from "@/lib/habitat-map-geometry";
import {fillLocationsWords, type PageLocationsWords} from "@/lib/page-locations-words";
import {originalAnimalSlug} from "@/lib/same-animal-pages";
import {speciesImagePath} from "@/lib/species-image-path";

export type HabitatMapSpecies = {
    slug: string;
    name: string;
    /** Battle tier, only while the site shows it (battle-visibility.ts). */
    tier?: string;
    /** Catalog icon shown on the pin and beside the name, when the species has none of its own. */
    art?: string;
};

type LocationHabitatMapProps = {
    map: LocationMap;
    /** Resolved species keyed by slug. Animals with an unresolved slug are left out. */
    species: Map<string, HabitatMapSpecies>;
    zoneLabel: string;
    speciesCountLabel: (count: number) => string;
    words: PageLocationsWords;
};

/**
 * Puts the drawn map and the animals together on the server and hands them over as short rows: a map has up to seventy
 * pins, and as finished markup they were a hundred kilobytes of page data.
 */
export default function LocationHabitatMap({map, species, zoneLabel, speciesCountLabel, words}: LocationHabitatMapProps) {
    const zones = map.zones.map(({name, habitat, area, label, number, line, animals}): HabitatZone => {
        const pins = animals.flatMap(({speciesSlug, at}): HabitatPin[] => {
            const entry = species.get(speciesSlug);
            if (!entry) return [];
            const slug = originalAnimalSlug(speciesSlug);
            const picture = getSpeciesPictureName(speciesSlug);
            // The browser makes the picture's address from the slug, and the picture stays that of the name on the map.
            const art = entry.art ?? (slug === speciesSlug ? undefined : speciesImagePath(speciesSlug));
            return [{
                slug,
                name: entry.name,
                // The pins are pictures: an animal that nobody has drawn yet stands only in the list.
                ...(at && picture ? {at, ...(picture === slug ? {} : {picture})} : {}),
                ...(art ? {art} : {}),
                ...(entry.tier ? {tier: entry.tier} : {})
            }];
        });
        return {name, habitat, count: speciesCountLabel(pins.length), area: habitatAreaPath(area), label, number, ...(line ? {line} : {}), pins};
    });

    return (
        <HabitatMapDrawing
            title={map.title}
            description={map.description}
            footnote={map.footnote}
            summary={`${map.title}. ${zones.map((zone) => fillLocationsWords(words.habitatZoneSummary, {zone: zone.name, count: zone.pins.length})).join(". ")}`}
            zoneLabel={zoneLabel}
            tierTitle={words.habitatPinTitle}
            width={map.width}
            pinSizes={map.pins}
            land={map.land}
            inset={map.inset}
            zones={zones}
        />
    );
}

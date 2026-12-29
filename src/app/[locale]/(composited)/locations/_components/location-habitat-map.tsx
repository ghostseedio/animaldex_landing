import HabitatMapDrawing, {
    type HabitatPin,
    type HabitatZone
} from "@/app/[locale]/(composited)/locations/_components/habitat-map-drawing";
import type {LocationMap} from "@/data/location-maps";
import {buildProjection, habitatLabelWidth, separateLabels, toBlobPath, toPath} from "@/lib/habitat-map-geometry";
import {fillLocationsWords, type PageLocationsWords} from "@/lib/page-locations-words";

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
    /** Resolved species keyed by slug. Pins for unresolved slugs are skipped. */
    species: Map<string, HabitatMapSpecies>;
    zoneLabel: string;
    speciesCountLabel: (count: number) => string;
    words: PageLocationsWords;
};

/**
 * Works the map out on the server (projection, coastlines, label places) and hands the drawing over as short rows: a
 * map has up to seventy pins, and as finished markup they were a hundred kilobytes of page data.
 */
export default function LocationHabitatMap({map, species, zoneLabel, speciesCountLabel, words}: LocationHabitatMapProps) {
    const project = buildProjection(map);
    const labels = separateLabels(map.zones.map((zone) => ({
        ...project(zone.label),
        width: habitatLabelWidth(zone.name)
    })));
    const zones = map.zones.map((zone, index): HabitatZone => {
        const pins = zone.pins.flatMap((pin): HabitatPin[] => {
            const entry = species.get(pin.speciesSlug);
            if (!entry) return [];
            const {x, y} = project(pin.at);
            return [{
                slug: pin.speciesSlug,
                name: entry.name,
                x: Math.round(x),
                y: Math.round(y),
                ...(entry.art ? {art: entry.art} : {}),
                ...(entry.tier ? {tier: entry.tier} : {})
            }];
        });
        const {x, y, width} = labels[index];
        return {
            name: zone.name,
            habitat: zone.habitat,
            count: speciesCountLabel(pins.length),
            area: toBlobPath(zone.area, project),
            label: [Math.round(x), Math.round(y), Math.round(width)],
            pins
        };
    });

    return (
        <HabitatMapDrawing
            title={map.title}
            description={map.description}
            footnote={map.footnote}
            summary={`${map.title}. ${map.zones.map((zone) => fillLocationsWords(words.habitatZoneSummary, {zone: zone.name, count: zone.pins.length})).join(". ")}`}
            zoneLabel={zoneLabel}
            tierTitle={words.habitatPinTitle}
            land={[map.outline, ...(map.islands ?? []).map((island) => island.outline)].map((outline) => toPath(outline, project))}
            zones={zones}
        />
    );
}

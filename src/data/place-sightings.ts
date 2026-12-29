/**
 * Where on the map an animal has really been recorded: up to eighteen animals for each location guide, one position
 * each. The positions are research-grade iNaturalist observations of wild animals, shared under CC0 or CC BY, of species
 * that stand in the place's own list (place-animals.json). Observations whose position iNaturalist hides are left out,
 * and so are animals that people steal from the wild. Positions are rounded to about a kilometre, ten in big places.
 *
 * Server only by weight: a guide passes its own eighteen to the map, never this file.
 */
import placeSightingsJson from "@/data/place-sightings.json";

export type PlaceSighting = {slug: string; lat: number; lng: number};

type PlaceSightingsFile = {
    generatedAt: string;
    source: string;
    places: Record<string, [slug: string, lat: number, lng: number][]>;
};

const file = placeSightingsJson as unknown as PlaceSightingsFile;

/** Every guide with recorded sightings, by location slug. */
export const placesWithSightings: readonly string[] = Object.keys(file.places);

/** The recorded sightings of a place, one per animal; an empty list for a place without any. */
export function getPlaceSightings(locationSlug: string): PlaceSighting[] {
    const seen = new Set<string>();
    return (file.places[locationSlug] ?? []).flatMap(([slug, lat, lng]) => {
        const usable = Boolean(slug) && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
        if (!usable || seen.has(slug)) return [];
        seen.add(slug);
        return [{slug, lat, lng}];
    });
}

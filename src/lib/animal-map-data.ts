/**
 * What the world animal map (/animal-map) is made of: its two data files and the written directory under the map.
 *
 * Built from the location pages (locations.ts), the list of animals of each of them (place-animals.ts: open GBIF sighting
 * records, and a few animals added by hand) and the number of animals players have photographed there
 * (location-captures.ts). From the captures only that number is read: no name, handle, photo or position of anybody's
 * capture gets into a file.
 *
 * Server only by weight: the browser gets the two data files (/data/animal-map.json and /data/animal-map-lists.json).
 */
import {createHash} from "crypto";
import {getMapAnimal, getMoreMapAnimals, inMapOrder} from "@/data/animal-map-animals";
import {getLocationCaptureProof} from "@/data/location-captures";
import {getLocationCoordinate} from "@/data/location-coordinates";
import {getLocationAncestors, getLocationCountry, getLocationCountryCode} from "@/data/location-family";
import type {LocationPage} from "@/data/location-types";
import {locationPages} from "@/data/locations";
import {countPlaceAnimals, getPlaceAnimals, type PlaceAnimal} from "@/data/place-animals";
import {
    ANIMAL_MAP_REGIONS, localPlaceName, placeLabel,
    type AnimalMapAnimal, type AnimalMapFile, type AnimalMapLists, type AnimalMapListsFile, type AnimalMapPlace
} from "@/lib/animal-map";
import {isEnglishOnlyLocation} from "@/lib/english-only-locations";
import {isAddedByHand} from "@/lib/species-places-server";

/** The country a place lies in, as a two-letter code. Undefined for places that cross borders. */
export function locationCountryCode(page: Pick<LocationPage, "slug" | "countryCode">): string | undefined {
    return (page.countryCode ?? getLocationCountryCode(page.slug))?.toLowerCase();
}

const round = (value: number) => Math.round(value * 1000) / 1000;

type AnimalMap = {file: AnimalMapFile; lists: AnimalMapListsFile};
let built: AnimalMap | null = null;

/** Both data files, made once per process: they only change with the site itself. */
export function buildAnimalMap(): AnimalMap {
    if (built) return built;

    const listed = locationPages.flatMap((page) => {
        const spot = getLocationCoordinate(page.slug);
        return spot ? [{page, spot, animals: getPlaceAnimals(page.slug)?.animals ?? []}] : [];
    });

    // The animals of most places come first: they are named most often, so they get the shortest numbers.
    const seen = new Map<string, {animal: PlaceAnimal; places: number}>();
    for (const {animals} of listed) {
        for (const animal of animals) {
            const entry = seen.get(animal.slug);
            if (entry) entry.places++;
            else seen.set(animal.slug, {animal, places: 1});
        }
    }
    const table = Array.from(seen.values()).sort((a, b) => b.places - a.places || a.animal.slug.localeCompare(b.animal.slug));
    const position = new Map(table.map((entry, index) => [entry.animal.slug, index]));

    const places = inMapOrder(listed.map(({page, spot, animals}): AnimalMapPlace => {
        const country = locationCountryCode(page);
        const animal = getMapAnimal(page);
        const more = getMoreMapAnimals(page.slug);
        const photographed = getLocationCaptureProof(page.slug)?.speciesCount ?? 0;
        return {
            slug: page.slug,
            name: placeLabel(page.name),
            type: page.regionType,
            region: page.hubRegion as string,
            ...(country ? {country} : {}),
            lat: round(spot.lat),
            lng: round(spot.lng),
            ...(page.featuredImage?.src ? {picture: page.featuredImage.src} : {}),
            ...(animal ? {animal} : {}),
            ...(more.length > 0 ? {more} : {}),
            animals: animals.length,
            ...(photographed > 0 ? {photographed} : {}),
            ...(isEnglishOnlyLocation(page.slug) ? {englishOnly: true as const} : {})
        };
    }));
    const numbered = (pick: (animal: PlaceAnimal, place: string) => boolean): AnimalMapLists => Object.fromEntries(listed
        .map(({page, animals}): [string, number[]] => [page.slug, animals.filter((animal) => pick(animal, page.slug)).map((animal) => position.get(animal.slug) as number)])
        .filter(([, indexes]) => indexes.length > 0));
    const lists = numbered(() => true);
    const addedByHand = numbered((animal, place) => isAddedByHand(animal.slug, place));
    const animals = table.map(({animal, places: count}): AnimalMapAnimal => [animal.slug, animal.name, animal.group, count]);

    const version = createHash("sha256").update(JSON.stringify([places, animals, lists, addedByHand])).digest("hex").slice(0, 12);
    built = {file: {version, places, animals}, lists: {version, lists, addedByHand}};
    return built;
}

/** A few animals to name for a place: the ones its guide sends you to look for, when they are really on its list. */
export function typicalAnimals(page: Pick<LocationPage, "slug" | "animalsToSpot">, limit = 6): string[] {
    const list = getPlaceAnimals(page.slug)?.animals ?? [];
    const names = new Map(list.map((animal) => [animal.slug, animal.name]));
    const picked = page.animalsToSpot.flatMap((spot) => names.get(spot.speciesSlug) ?? []).slice(0, limit);
    // A guide with fewer: the animals recorded there most often.
    for (const animal of list) {
        if (picked.length >= limit) break;
        if (!picked.includes(animal.name)) picked.push(animal.name);
    }
    return picked;
}

export type DirectoryPlace = {slug: string; name: string; animals: number; typical: string[]; inside: DirectoryPlace[]};
export type DirectoryRegion = {
    region: string;
    /** All places of this part of the world, the ones inside others too. */
    count: number;
    /** Countries, and islands and territories with a guide of their own; the places inside each stand under it. */
    places: DirectoryPlace[];
    /** The Alps, the Red Sea: regions that belong to no one country. */
    acrossBorders: DirectoryPlace[];
};

/** The guide a place stands under in the directory: its country, or where that has no guide the largest place around it. */
function headOf(page: LocationPage): LocationPage | null {
    if (page.regionType === "country") return null;
    return getLocationCountry(page.slug) ?? getLocationAncestors(page.slug).at(-1) ?? null;
}

/**
 * Every place in words, by part of the world and country, for readers without the map: search engines, AI assistants,
 * people with JavaScript off. A place inside a country stands under that country, also when it lies on another continent.
 */
export function buildAnimalMapDirectory(locale: string): DirectoryRegion[] {
    const collator = new Intl.Collator(locale);
    const onMap = new Set(buildAnimalMap().file.places.map((place) => place.slug));
    const pages = locationPages.filter((page) => onMap.has(page.slug));
    const under = new Map<string | null, LocationPage[]>();
    for (const page of pages) {
        const head = headOf(page);
        const key = head && onMap.has(head.slug) ? head.slug : null;
        under.set(key, [...(under.get(key) ?? []), page]);
    }

    const describe = (page: LocationPage): DirectoryPlace => ({
        slug: page.slug,
        name: localPlaceName({name: page.name, type: page.regionType, country: locationCountryCode(page)}, locale),
        animals: countPlaceAnimals(page.slug),
        typical: typicalAnimals(page),
        inside: sorted(under.get(page.slug) ?? [])
    });
    const sorted = (list: LocationPage[]): DirectoryPlace[] => list.map(describe).sort((a, b) => collator.compare(a.name, b.name));

    const heads = under.get(null) ?? [];
    return ANIMAL_MAP_REGIONS.map((region): DirectoryRegion => {
        const here = heads.filter((page) => page.hubRegion === region);
        const places = sorted(here.filter((page) => locationCountryCode(page)));
        const acrossBorders = sorted(here.filter((page) => !locationCountryCode(page)));
        const count = [...places, ...acrossBorders].reduce((sum, place) => sum + 1 + place.inside.length, 0);
        return {region, count, places, acrossBorders};
    }).filter(({count}) => count > 0);
}

/** The answer for one data file. It changes only with a deploy, so browsers may keep it for an hour and the CDN for a day. */
export function animalMapFileResponse(value: unknown): Response {
    return new Response(JSON.stringify(value), {
        headers: {
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": "public, max-age=3600, stale-while-revalidate=604800",
            "CDN-Cache-Control": "max-age=86400, stale-while-revalidate=604800"
        }
    });
}

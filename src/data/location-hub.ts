/**
 * What the hub of the location guides (/locations) shows: the directory by part of the world, the guides with a photo
 * beside it, the zoo and reserve pages, and the animals named first. Read from the pages once per build; the browser gets
 * short rows (location-directory.ts), never whole guides.
 */
import {getLocationAncestors, getLocationCountry, getLocationCountryCode} from "@/data/location-family";
import {isPlaceCollectionIndexable, type WildlifePlace} from "@/data/location-places";
import {LOCATION_HUB_REGIONS, type LocationHubRegion, type LocationPage} from "@/data/location-types";
import {locationPages} from "@/data/locations";
import {countPlaceAnimals} from "@/data/place-animals";
import {getSpeciesBySlug} from "@/data/species";
import {foldForSearch, placeLabel} from "@/lib/animal-map";
import {typeBits, type DirectoryPlace, type HubType} from "@/lib/location-directory";

/** What a guide's kind of place says by itself. */
const OWN_TYPES: Partial<Record<LocationPage["regionType"], HubType[]>> = {
    zoo: ["zoo"], park: ["park"], island: ["island"], city: ["city", "backyard"], safari: ["safari"]
};

/** The rest is in its words: whole words only, or "capacity" is a city and "reserved" a park. */
const TYPE_WORDS: [HubType, RegExp][] = [
    ["zoo", /\bzoos?\b/],
    ["park", /\b(?:national|protected) parks?\b|\breserves?\b/],
    ["wetland", /\b(?:wetlands?|mangroves?|marsh(?:es)?|swamps?|lagoons?|rivers?|waterways?)\b/],
    ["forest", /forests?\b|\b(?:woodlands?|jungles?|canopy)\b/],
    ["beach", /\b(?:beach(?:es)?|coasts?|coastal|reefs?|marine|shores?|snorkel\w*)\b/],
    ["island", /\bislands?\b/],
    ["city", /\b(?:city|cities|urban)\b/],
    ["safari", /\b(?:safaris?|savann?ahs?|savannas?|big five)\b/],
    ["backyard", /\b(?:backyards?|gardens?|everyday wildlife|neighbou?rhoods?)\b/],
    ["farm", /\b(?:farms?|farmland|rice fields?|agricultur\w*)\b/]
];

export function locationTypes(page: Pick<LocationPage, "name" | "regionType" | "description" | "quickAnswer" | "bestFor">): HubType[] {
    const words = [page.name, page.description, page.quickAnswer, ...page.bestFor].join(" ").toLowerCase();
    const types = new Set(OWN_TYPES[page.regionType] ?? []);
    for (const [type, pattern] of TYPE_WORDS) {
        if (pattern.test(words)) types.add(type);
    }
    return Array.from(types);
}

/** The guide a place stands under: its country, or where the country has no guide the largest place around it. */
function headOf(page: LocationPage): LocationPage | null {
    if (page.regionType === "country") return null;
    const ancestors = getLocationAncestors(page.slug);
    return getLocationCountry(page.slug) ?? ancestors[ancestors.length - 1] ?? null;
}

export type HubRegion = {
    region: LocationHubRegion;
    /** Countries, and islands with a guide of their own, each with the places inside it. */
    places: DirectoryPlace[];
    /** The Alps, the Sahara: regions that belong to no one country. */
    acrossBorders: DirectoryPlace[];
    /** Every guide of the region, in no order. */
    pages: LocationPage[];
};

/** Every guide once, by part of the world. A place stands under its country, also where it lies on another continent. */
export function buildLocationDirectory(): HubRegion[] {
    const order = new Intl.Collator("en");
    const under = new Map<string, LocationPage[]>();
    const heads: LocationPage[] = [];
    for (const page of locationPages) {
        const head = headOf(page);
        if (head) under.set(head.slug, [...(under.get(head.slug) ?? []), page]);
        else heads.push(page);
    }
    const listed = (pages: LocationPage[]): DirectoryPlace[] => pages
        .map((page) => ({
            slug: page.slug,
            name: placeLabel(page.name),
            types: typeBits(locationTypes(page)),
            animals: countPlaceAnimals(page.slug),
            englishOnly: Boolean(page.englishOnly),
            inside: listed(under.get(page.slug) ?? [])
        }))
        .sort((a, b) => order.compare(a.name, b.name));

    return LOCATION_HUB_REGIONS.map((region): HubRegion => {
        const here = heads.filter((page) => page.hubRegion === region);
        // Oceans and the poles are all across borders: there the split says nothing.
        const crosses = (page: LocationPage) => region !== "polar-and-oceans" && !getLocationCountryCode(page.slug);
        return {
            region,
            places: listed(here.filter((page) => !crosses(page))),
            acrossBorders: listed(here.filter(crosses)),
            pages: here.flatMap((page) => [page, ...(under.get(page.slug) ?? [])])
        };
    }).filter(({pages}) => pages.length > 0);
}

/** The animals most of these guides send you to look for. */
export function animalsNamedMost(pages: LocationPage[], limit: number): string[] {
    const guides = new Map<string, number>();
    for (const page of pages) {
        for (const slug of Array.from(new Set(page.animalsToSpot.map((animal) => animal.speciesSlug)))) {
            const name = getSpeciesBySlug(slug)?.name;
            if (name) guides.set(name, (guides.get(name) ?? 0) + 1);
        }
    }
    return Array.from(guides).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "en")).slice(0, limit).map(([name]) => name);
}

const hasPhoto = (page: LocationPage) => !page.featuredImage.src.includes("/placeholders/");

/** The guides that stand for a part of the world with their photo: its best recorded country and best recorded other place. */
export function regionPhotos(pages: LocationPage[], taken: ReadonlySet<string>): LocationPage[] {
    const shown = pages
        .filter((page) => hasPhoto(page) && !taken.has(page.slug))
        .sort((a, b) => countPlaceAnimals(b.slug) - countPlaceAnimals(a.slug));
    const country = shown.find((page) => page.regionType === "country");
    const other = shown.find((page) => page.regionType !== "country");
    return [country, other, ...shown.filter((page) => page !== country && page !== other)]
        .filter((page): page is LocationPage => Boolean(page))
        .slice(0, 2);
}

export type PlaceGuide = {
    page: LocationPage;
    kind: "zoos" | "wildlife-reserves";
    places: number;
    animals: string[];
    country?: string;
    /** Every word the page can be found by, each once. */
    words: string;
};

/** The pages about the zoos and about the reserves of one place. */
export function placeGuides(): PlaceGuide[] {
    return locationPages.flatMap((page) => ([["zoos", page.zoosAndParks], ["wildlife-reserves", page.wildlifeReserves]] as const)
        .flatMap(([kind, collection]): PlaceGuide[] => {
            const places: WildlifePlace[] = collection ?? [];
            if (!isPlaceCollectionIndexable(places)) return [];
            const related = places.flatMap((place) => place.relatedSpeciesSlugs).flatMap((slug) => getSpeciesBySlug(slug)?.name ?? []);
            const spotted = places.flatMap((place) => place.animalsToSpot);
            const text = [
                page.title, page.description, page.name,
                ...places.flatMap((place) => [place.name, place.type.replace(/_/g, " "), place.region, place.country ?? "", ...place.bestFor]),
                ...spotted, ...related
            ].join(" ");
            return [{
                page,
                kind,
                places: places.length,
                animals: Array.from(new Set(related.length ? related : spotted)),
                country: places[0]?.country,
                words: Array.from(new Set(foldForSearch(text).split(" ").filter((word) => word.length > 2))).join(" ")
            }];
        }));
}

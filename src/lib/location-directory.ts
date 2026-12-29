/**
 * The complete directory on the hub (/locations): every guide by part of the world and country, as the browser gets it.
 *
 * 640 guides as objects would be a hundred kilobytes of page data beside the links themselves, so a list of places
 * travels as one string, about 25 bytes a place, and the browser writes the links from it:
 *
 *   "Kenya;1f;214|>Amboseli National Park;c1;143;e"
 *
 * Name, kinds of place (bits in base 36), animals recorded there, "e" for a guide in English only, and the slug where the
 * name does not spell it. ">" marks a place inside the one before it.
 */
import {foldForSearch, matchRank, searchRank} from "@/lib/animal-map";
import {placeNames} from "@/lib/animal-map-other-names";

export const HUB_TYPES = ["zoo", "park", "wetland", "forest", "beach", "island", "city", "safari", "backyard", "farm"] as const;
export type HubType = (typeof HUB_TYPES)[number];

export type DirectoryPlace = {
    slug: string;
    name: string;
    /** Kinds of place as bits, see `typeBits`. */
    types: number;
    /** AnimalDex species on the place's list; 0 for zoos, which have no such list. */
    animals: number;
    englishOnly: boolean;
    /** Its regions, islands, cities and parks. */
    inside: DirectoryPlace[];
};

const bit = (type: HubType) => 1 << HUB_TYPES.indexOf(type);
export const typeBits = (types: Iterable<HubType>) => Array.from(types).reduce((bits, type) => bits | bit(type), 0);
export const hasType = (place: DirectoryPlace, type: HubType) => (place.types & bit(type)) !== 0;

/** "Côte d'Ivoire" as an address spells it: "cote-divoire". */
const spelledSlug = (name: string) => foldForSearch(name).replace(/ /g, "-");

function packPlace({slug, name, types, animals, englishOnly}: DirectoryPlace): string {
    const label = name.replace(/[|;>]/g, " ");
    const fields = [label, types.toString(36), String(animals), englishOnly ? "e" : "", spelledSlug(label) === slug ? "" : slug];
    return fields.join(";").replace(/;+$/, "");
}

export function packPlaces(places: DirectoryPlace[]): string {
    return places.flatMap((place) => [packPlace(place), ...place.inside.map((inner) => `>${packPlace(inner)}`)]).join("|");
}

export function unpackPlaces(packed: string): DirectoryPlace[] {
    const places: DirectoryPlace[] = [];
    for (const entry of packed ? packed.split("|") : []) {
        const inner = entry.startsWith(">");
        const [name, types, animals, flag, slug] = (inner ? entry.slice(1) : entry).split(";");
        const place: DirectoryPlace = {
            slug: slug || spelledSlug(name),
            name,
            types: parseInt(types, 36),
            animals: Number(animals),
            englishOnly: flag === "e",
            inside: []
        };
        if (inner) places[places.length - 1].inside.push(place);
        else places.push(place);
    }
    return places;
}

/** Whether a place answers the reader's question. `around` is the country it stands under. */
export type PlaceTest = (place: DirectoryPlace, around: DirectoryPlace | null) => boolean;

/**
 * The places that pass, still under their countries: Kenya stays above the Masai Mara when only the Masai Mara passes.
 * `count` is the number that passed, without such headings.
 */
export function filterPlaces(places: DirectoryPlace[], passes: PlaceTest): {places: DirectoryPlace[]; count: number} {
    let count = 0;
    const kept = places.flatMap((place) => {
        const self = passes(place, null);
        const inside = place.inside.filter((inner) => passes(inner, place));
        count += inside.length + (self ? 1 : 0);
        return self || inside.length ? [{...place, inside}] : [];
    });
    return {places: kept, count};
}

/** All of them, the ones inside others too. */
export const countPlaces = (places: DirectoryPlace[]) => places.reduce((sum, place) => sum + 1 + place.inside.length, 0);

/** "mara" finds the Masai Mara, "ara" does not: a word of the name starts with what was typed. */
export function nameMatches(name: string, query: string): boolean {
    const rank = matchRank(foldForSearch(name), foldForSearch(query));
    return rank !== null && rank < 3;
}

/** The place is called what was typed, or the country it stands under is: "kenya" keeps Kenya's parks, "uae" the ones of the Emirates. */
export function isCalled(query: string): PlaceTest {
    const named = ({slug, name}: DirectoryPlace) => placeNames(slug, name).some((each) => nameMatches(each, query));
    return (place, around) => named(place) || (around !== null && named(around));
}

/** How close what was typed comes to a name (`searchRank`): 0 the very name of a place, Infinity when no place is called that. */
export function closestName(names: Iterable<string>, query: string): number {
    const typed = foldForSearch(query);
    let closest = Infinity;
    for (const name of Array.from(names)) {
        const rank = searchRank(foldForSearch(name), typed, "first");
        if (rank !== null && rank < 3) closest = Math.min(closest, rank);
    }
    return closest;
}

/** Every name of every place, those inside others too. */
export const allNames = (places: DirectoryPlace[]): string[] => places.flatMap((place) => [...placeNames(place.slug, place.name), ...allNames(place.inside)]);

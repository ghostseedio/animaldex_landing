/**
 * The world animal map (/animal-map): the shape of its two data files and the small sums the map does with them.
 *
 * Shared by the server that writes the files (animal-map-data.ts) and the browser that draws them
 * (animal-map/_components). Nothing heavy may be imported here: the animal lists reach the browser as data files only.
 */
import {LOCATION_HUB_REGIONS} from "@/data/location-types";
import type {AnimalGroup} from "@/data/place-animals";

export {ANIMAL_MAP_DATA_PATH, ANIMAL_MAP_LISTS_PATH} from "@/lib/animal-map-paths";

/** The order animals are listed in, the same as in place-animals.ts (a test keeps the two together). */
export const ANIMAL_MAP_GROUPS: readonly AnimalGroup[] = ["mammals", "birds", "reptiles", "amphibians", "fish", "insects", "sealife"];

/** The five kinds of place the map colours. Safari areas and zoos are few, so they share a colour with the parks. */
export const ANIMAL_MAP_KINDS = ["country", "region", "island", "city", "park"] as const;
export type AnimalMapKind = (typeof ANIMAL_MAP_KINDS)[number];

/** The parts of the world, in the order the locations hub lists them. */
export const ANIMAL_MAP_REGIONS: readonly string[] = LOCATION_HUB_REGIONS;

export type AnimalMapPlace = {
    slug: string;
    name: string;
    /** country, region, island, city, park, zoo or safari. */
    type: string;
    region: string;
    /** Two-letter country code, when the place lies in one country. */
    country?: string;
    lat: number;
    lng: number;
    picture?: string;
    /** The animal that stands for it on the map, one of its list (chosen by hand: data/animal-map-animals.ts). */
    animal?: string;
    /** More animals of its list, for a very big place: each stands where it lives, and leads to this place. */
    more?: {animal: string; lat: number; lng: number}[];
    /** How many animals are on its list. 0: there is no list (a zoo). */
    animals: number;
    /** How many different animals AnimalDex players have photographed there. Left out when none. */
    photographed?: number;
    /** The guide has no Indonesian page. */
    englishOnly?: true;
};

/** Slug, name, group, and the number of places whose list the animal is on. */
export type AnimalMapAnimal = [slug: string, name: string, group: AnimalGroup, places: number];

export type AnimalMapFile = {
    /** The same in both files when they belong together: the lists point into `animals` by position. */
    version: string;
    /** The best known first: in this order their animals get room on the map. */
    places: AnimalMapPlace[];
    animals: AnimalMapAnimal[];
};

/** For every place, positions in the `animals` table of AnimalMapFile, most often recorded first. */
export type AnimalMapLists = Record<string, number[]>;
export type AnimalMapListsFile = {
    version: string;
    lists: AnimalMapLists;
    /** The animals on these lists that have no sighting record there: they were added by hand, because they live there. */
    addedByHand: AnimalMapLists;
};

/** What is open on the map. Both at once: a place reached from the list of an animal's places. */
export type AnimalMapSelection = {animal: string | null; location: string | null};

export function animalMapKind(type: string): AnimalMapKind {
    if (type === "zoo" || type === "safari") return "park";
    return (ANIMAL_MAP_KINDS as readonly string[]).includes(type) ? type as AnimalMapKind : "region";
}

/** "the Sahara Desert" in a sentence is "Sahara Desert" in a list. */
export function placeLabel(name: string): string {
    return name.replace(/^the\s+/i, "");
}

/** Lower case, no accents, no punctuation: "Kirk's Dik-dik" and "kirks dik dik" are the same thing to look for, and so are "grey" and "gray". */
export function foldForSearch(value: string): string {
    return value.normalize("NFD").replace(/[\u0300-\u036f'\u2019]/g, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/\bgrey\b/g, "gray");
}

/** How a plural ends, and one of them: "butterflies", "wolves", "foxes", "lions". After them the names that people cut short or make longer. */
const PLURALS: readonly (readonly [RegExp, string])[] = [
    [/ies\b/g, "y"], [/ves\b/g, "f"], [/(s|x|z|ch|sh|o)es\b/g, "$1"], [/(\w\w[^\Ws])s\b/g, "$1"], [/\bgeese\b/g, "goose"], [/\bmice\b/g, "mouse"],
    [/\brhinos?\b/g, "rhinoceros"], [/\bhippos?\b/g, "hippopotamus"], [/\bchimps?\b/g, "chimpanzee"], [/\bcrocs?\b/g, "crocodile"], [/\bgators?\b/g, "alligator"],
    [/\bmonitor lizards?\b/g, "monitor"], [/\bpraying mantis(es)?\b/g, "mantis"]
];

/** What was typed, first as it stands, then as what it may be the plural of: "birds of paradise" is "bird of paradise" too, "rhinos" is "rhinoceros". */
export function searchForms(query: string): string[] {
    const typed = foldForSearch(query);
    return Array.from(new Set([typed, ...PLURALS.map(([ending, one]) => typed.replace(ending, one))])).filter(Boolean);
}

/** 0 the very name, 1 starts with it, 2 a word in it starts with it, 3 it is somewhere inside, null not at all. */
export function matchRank(foldedName: string, foldedQuery: string): number | null {
    if (!foldedQuery) return null;
    if (foldedName === foldedQuery) return 0;
    if (foldedName.startsWith(foldedQuery)) return 1;
    if (foldedName.includes(` ${foldedQuery}`)) return 2;
    return foldedName.includes(foldedQuery) ? 3 : null;
}

/** Which word of a name says what it is: an elephant hawk-moth is a moth, the Amazon Rainforest is the Amazon. */
export type MainWord = "first" | "last";

/**
 * The same, for the order of suggestions: whole words before the start of one, and the main word before the others, so
 * "elephant" is the African Bush Elephant before the Elephant Hawk-moth, and "bear" the Brown Bear before the Bearded Vulture.
 */
export function searchRank(foldedName: string, foldedQuery: string, mainWord: MainWord = "last"): number | null {
    const rank = matchRank(foldedName, foldedQuery);
    if (!rank || rank === 3) return rank;
    const name = ` ${foldedName}`, query = ` ${foldedQuery}`;
    const at = mainWord === "first" ? name.indexOf(query) : name.lastIndexOf(query);
    const rest = name.slice(at + query.length);
    const isMain = mainWord === "first" ? at === 0 : !rest.includes(" ");
    if (!rest || rest.startsWith(" ")) return isMain ? 0.2 : 0.4;
    if (!foldedName.includes(" ")) return 0.6; // "lio": the Lion before every sea lion.
    return isMain ? 1 : Math.max(rank, 1.5); // "eleph": the African Bush Elephant before the Elephant Hawk-moth.
}

/** Up to here a match is one of whole words: "elephant" in Asian Elephant, not in Elephantfish. */
export const WHOLE_WORDS = 0.45;

export type Searchable = {folded: string; weight: number};
export type Ranked<Item> = {item: Item; rank: number};

/** All that match what was typed: the closer the match the higher, then the one with more records behind it. */
export function searchRanked<Item extends Searchable>(items: readonly Item[], query: string, mainWord: MainWord = "last"): Ranked<Item>[] {
    const [typed, ...others] = searchForms(query);
    const found: Ranked<Item>[] = [];
    for (const item of items) {
        // The other forms are whole words, so "cows" is no cowfish; and what was typed itself stands before them.
        const ranks = others.map((form) => (searchRank(item.folded, form, mainWord) ?? Infinity) + 0.05).filter((rank) => rank <= WHOLE_WORDS);
        const rank = Math.min(searchRank(item.folded, typed ?? "", mainWord) ?? Infinity, ...ranks);
        if (rank < Infinity) found.push({item, rank});
    }
    return found.sort((a, b) => a.rank - b.rank || b.item.weight - a.item.weight || a.item.folded.localeCompare(b.item.folded));
}

/** The best of them. */
export function searchBest<Item extends Searchable>(items: readonly Item[], query: string, limit: number, mainWord: MainWord = "last"): Item[] {
    return searchRanked(items, query, mainWord).slice(0, limit).map((entry) => entry.item);
}

/** The places whose list an animal is on. Places where it stands near the top come first: it is typical there. */
export function placesWithAnimal(lists: AnimalMapLists, animal: number): string[] {
    const found: {slug: string; rank: number}[] = [];
    for (const [slug, indexes] of Object.entries(lists)) {
        const position = indexes.indexOf(animal);
        if (position >= 0) found.push({slug, rank: position / indexes.length});
    }
    return found.sort((a, b) => a.rank - b.rank || a.slug.localeCompare(b.slug)).map((entry) => entry.slug);
}

export type AnimalMapGroupList = {group: AnimalGroup; animals: AnimalMapAnimal[]};

/** The animals of one place by group, most often recorded first; with a filter, only the names that contain one of these words. */
export function groupPlaceAnimals(indexes: readonly number[], animals: readonly AnimalMapAnimal[], ...filters: (string | null)[]): AnimalMapGroupList[] {
    const wanted = filters.flatMap((filter) => searchForms(filter ?? ""));
    const list = indexes.map((index) => animals[index])
        .filter((animal) => animal && (wanted.length === 0 || wanted.some((word) => matchRank(foldForSearch(animal[1]), word) !== null)));
    return ANIMAL_MAP_GROUPS
        .map((group) => ({group, animals: list.filter((animal) => animal[2] === group)}))
        .filter((entry) => entry.animals.length > 0);
}

/**
 * How big a pin is, in pixels: the area grows with the number of animals. With the whole world in view 640 pins share a
 * small map, so all of them start small and grow as you zoom in.
 */
export function pinRadius(count: number, most: number, zoom: number): number {
    const share = most > 0 ? Math.sqrt(Math.min(count, most) / most) : 0;
    const scale = Math.min(1.9, 0.6 + Math.max(0, zoom - 1) * 0.2);
    return (2.4 + share * 5.6) * scale;
}

export type MapPoint = {x: number; y: number; radius: number};

/**
 * The pin somebody meant. Pins overlap at a world view, so it is the one whose centre is nearest, counted from pins that
 * are touched or missed by no more than `reach` pixels (a finger needs more than a mouse).
 */
export function nearestPin(points: readonly MapPoint[], x: number, y: number, reach: number): number {
    let best = -1;
    let bestDistance = Infinity;
    points.forEach((point, index) => {
        const distance = Math.hypot(point.x - x, point.y - y);
        if (distance <= point.radius + reach && distance < bestDistance) {
            best = index;
            bestDistance = distance;
        }
    });
    return best;
}

/** How many pins have their centre within `reach` pixels of a spot: more than a few, and a finger cannot tell them apart. */
export function pinsAround(points: readonly MapPoint[], x: number, y: number, reach: number): number {
    return points.filter((point) => Math.hypot(point.x - x, point.y - y) <= reach).length;
}

/**
 * The spots on one side of the date line, if nearly all of them are there. The map ends at that line: Tonga lies next to Fiji,
 * but here at the other end of the world, and a view of both is a view of everything.
 */
function besideTheDateLine(spots: readonly [number, number][]): readonly [number, number][] {
    const lngs = spots.map(([, lng]) => lng).sort((a, b) => a - b);
    // The widest gap between them is where they do not go around the world. If that is not at the date line, they go across it.
    let widest = 360 - (lngs[lngs.length - 1] - lngs[0]);
    let gapEnd: number | null = null;
    for (let index = 1; index < lngs.length; index++) {
        if (lngs[index] - lngs[index - 1] <= widest) continue;
        widest = lngs[index] - lngs[index - 1];
        gapEnd = lngs[index];
    }
    if (gapEnd === null) return spots;
    const line = gapEnd;
    const [west, east] = [spots.filter(([, lng]) => lng < line), spots.filter(([, lng]) => lng >= line)];
    const more = west.length > east.length ? west : east;
    return more.length >= spots.length * 0.8 ? more : spots;
}

/**
 * The corners of a box around most of these spots (latitude, longitude): without a few beyond the date line, and without the
 * outermost fiftieth on each side. Europe has Svalbard, Siberia and the Canary Islands, and a map that shows all of them is
 * mostly sea.
 */
export function boxAroundMost(spots: readonly [number, number][]): [number, number][] {
    const near = besideTheDateLine(spots);
    const cut = Math.floor(near.length / 50);
    const [lats, lngs] = [0, 1].map((axis) => near.map((spot) => spot[axis]).sort((a, b) => a - b).slice(cut, near.length - cut));
    return near.length > 0 ? [[lats[0], lngs[0]], [lats[lats.length - 1], lngs[lngs.length - 1]]] : [];
}

/**
 * Of these spots as many as fit together into a box of this size: all of them, if they do. A phone cannot show both sides of
 * the Pacific at once, and the middle between them is Africa.
 */
export function mostInOneBox<Spot extends {x: number; y: number}>(spots: readonly Spot[], width: number, height: number): Spot[] {
    let most: Spot[] = [];
    for (const {x: left} of spots) {
        const column = spots.filter(({x}) => x >= left && x <= left + width);
        if (column.length <= most.length) continue;
        column.sort((a, b) => a.y - b.y);
        let first = 0;
        column.forEach(({y}, last) => {
            while (y - column[first].y > height) first++;
            if (last - first >= most.length) most = column.slice(first, last + 1);
        });
    }
    return most;
}

/** Straight-line distance over the globe, in kilometres. */
export function distanceKm(a: {lat: number; lng: number}, b: {lat: number; lng: number}): number {
    const radians = Math.PI / 180;
    const half = (from: number, to: number) => Math.sin(((to - from) * radians) / 2) ** 2;
    const h = half(a.lat, b.lat) + Math.cos(a.lat * radians) * Math.cos(b.lat * radians) * half(a.lng, b.lng);
    return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** The places nearest to one place, nearest first. */
export function nearestPlaces(places: readonly AnimalMapPlace[], from: AnimalMapPlace, limit: number): AnimalMapPlace[] {
    return places
        .filter((place) => place.slug !== from.slug)
        .map((place) => ({place, distance: distanceKm(from, place)}))
        .sort((a, b) => a.distance - b.distance || a.place.slug.localeCompare(b.place.slug))
        .slice(0, limit)
        .map((entry) => entry.place);
}

const SLUG = /^[a-z0-9-]{1,80}$/;

/** What an address asks for: /animal-map?location=bali opens Bali, /animal-map?animal=lion shows where lions live. */
export function readAnimalMapSelection(search: string): AnimalMapSelection {
    const query = new URLSearchParams(search);
    const read = (name: string) => {
        const value = (query.get(name) ?? "").trim().toLowerCase();
        return SLUG.test(value) ? value : null;
    };
    return {animal: read("animal"), location: read("location")};
}

/** The same address with this selection in it; whatever else it carried stays. */
export function animalMapAddress(path: string, search: string, selection: AnimalMapSelection): string {
    const query = new URLSearchParams(search);
    for (const name of ["animal", "location"] as const) {
        const value = selection[name];
        if (value) query.set(name, value);
        else query.delete(name);
    }
    const text = query.toString();
    return text ? `${path}?${text}` : path;
}

/** A country's own name in the reader's language ("Jerman" for Germany). Null when the browser or server does not know it. */
export function countryName(code: string | undefined, locale: string): string | null {
    if (!code || !/^[a-z]{2}$/i.test(code)) return null;
    try {
        const name = new Intl.DisplayNames([locale], {type: "region", fallback: "none"}).of(code.toUpperCase());
        return name || null;
    } catch {
        return null;
    }
}

/**
 * A place's name for a list. Only whole countries have a name in another language: the code's English name must be the
 * page's name, so that Scotland (code gb) is not called the United Kingdom.
 */
export function localPlaceName(place: Pick<AnimalMapPlace, "name" | "type" | "country">, locale: string): string {
    const label = placeLabel(place.name);
    if (locale === "en" || place.type !== "country") return label;
    const english = countryName(place.country, "en");
    return english && foldForSearch(placeLabel(english)) === foldForSearch(label) ? countryName(place.country, locale) ?? label : label;
}

/** Puts values into a sentence: fill("{count} animals", {count: 3}) is "3 animals". */
export function fill(text: string, values: Record<string, string | number>): string {
    return text.replace(/\{(\w+)\}/g, (whole, name: string) => name in values ? String(values[name]) : whole);
}

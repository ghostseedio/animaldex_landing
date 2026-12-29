/**
 * "Where it has been recorded" on a species page: which of our places it names, in which order, and the short form the
 * list travels to the browser in.
 *
 * The section stands on about 2,700 pages, and whatever a server component writes is in the page twice (as HTML and as
 * React's own copy). So the list is cut to the most typical places, and the copy is one line of slugs: a place's name is
 * only added where the slug does not already say it.
 *
 * No data is imported here, because the browser runs `unpackPlaces`: species-places-server.ts reads the big files.
 */
export type SpeciesPlace = {slug: string; name: string};
export type SpeciesPlaceGroup = {region: string; places: SpeciesPlace[]};
export type SpeciesPlaces = {
    groups: SpeciesPlaceGroup[];
    /** The most typical few it has been recorded in, as a sentence says them ("the Okavango Delta"). */
    first: string[];
    /** How many are named. */
    shown: number;
    /** How many there are, counting only places that have a page. */
    total: number;
    /** How many of these stand on the list without a sighting record: it lives there, and somebody added it by hand. */
    byHand: number;
};

/** The place page as far as this list needs it. */
export type SpeciesPlacePage = {name: string; hubRegion?: string};

/** Places named when there are more than `ALL_UP_TO`. */
export const SPECIES_PLACES_SHOWN = 36;
/** Up to this many are all named, so a page never says "36 of 38". */
const ALL_UP_TO = 40;
/** Places a sentence names. */
const IN_A_SENTENCE = 5;
/** Places that belong to no continent we know. */
export const OTHER_REGION = "other";

const SMALL_WORDS = new Set(["and", "of", "the", "de", "del", "do", "da", "du", "la"]);

/** "addo-elephant-national-park" says "Addo Elephant National Park". */
export function nameFromSlug(slug: string): string {
    return slug.split("-")
        .map((word, index) => (index > 0 && SMALL_WORDS.has(word) ? word : word.charAt(0).toUpperCase() + word.slice(1)))
        .join(" ");
}

/**
 * The places to name, most typical first as they come in, under the continent they lie in. A continent stands where its
 * first place stands. A place without a page is left out until it has one. Null when nothing is left.
 */
export function pickSpeciesPlaces(
    placeSlugs: readonly string[],
    pageOf: (slug: string) => SpeciesPlacePage | null | undefined,
    isByHand: (slug: string) => boolean = () => false
): SpeciesPlaces | null {
    const known = placeSlugs.flatMap((slug) => {
        const page = pageOf(slug);
        return page ? [{slug, fullName: page.name, region: page.hubRegion ?? OTHER_REGION}] : [];
    });
    if (known.length === 0) return null;
    const named = known.length <= ALL_UP_TO ? known : known.slice(0, SPECIES_PLACES_SHOWN);
    const groups = new Map<string, SpeciesPlace[]>();
    for (const {slug, fullName, region} of named) {
        // "the Sahara Desert" in a sentence is "Sahara Desert" in a list.
        groups.set(region, [...(groups.get(region) ?? []), {slug, name: fullName.replace(/^the\s+/i, "")}]);
    }
    const recorded = known.filter(({slug}) => !isByHand(slug));
    return {
        groups: Array.from(groups, ([region, places]) => ({region, places})),
        first: recorded.slice(0, IN_A_SENTENCE).map(({fullName}) => fullName),
        shown: named.length,
        total: known.length,
        byHand: known.length - recorded.length
    };
}

/** "africa|kenya|dar-es-salaam~Dar es Salaam;asia|india" */
export function packPlaces(groups: readonly SpeciesPlaceGroup[]): string {
    return groups.map(({region, places}) => [
        region,
        ...places.map(({slug, name}) => (name === nameFromSlug(slug) ? slug : `${slug}~${name.replace(/[|;~]/g, " ")}`))
    ].join("|")).join(";");
}

export function unpackPlaces(packed: string): SpeciesPlaceGroup[] {
    if (!packed) return [];
    return packed.split(";").map((group) => {
        const [region, ...places] = group.split("|");
        return {
            region,
            places: places.map((place) => {
                const [slug, name] = place.split("~");
                return {slug, name: name ?? nameFromSlug(slug)};
            })
        };
    });
}

/**
 * How the location guides hang together: which place lies in which, which country a place belongs to, and which guides
 * are next door. Pure functions over a short description of each page; location-family.ts feeds them the real pages.
 */

export type TreePlace = {
    slug: string;
    regionType: string;
    /** The guide of the place around it. May name a guide that does not exist (yet); that counts as none. */
    parentSlug?: string;
    /** Two letters, for a place in one country. */
    countryCode?: string;
    lat?: number;
    lng?: number;
};

export type LocationTree<Place extends TreePlace> = {
    /** The places around a place, the nearest first. */
    ancestors: (slug: string) => Place[];
    /** The guides that name this one as the place around them, in the order of the pages. */
    children: (slug: string) => Place[];
    /** The guide of the country a place lies in. Null for countries, for regions across borders, and where that country has no guide. */
    country: (slug: string) => Place | null;
    /** The country a place lies in, as a two-letter code. Undefined for regions across borders. */
    countryCode: (slug: string) => string | undefined;
    /** Guides next door, nearest first; never the places around it or inside it. */
    neighbours: (slug: string) => Place[];
};

/** So many next-door guides every page names. */
const NEAREST = 4;
/** Two places name each other when one is this near the front of the other's list: so every guide is linked from two others. */
const NAMED_BACK = 2;
const DEEPEST = 6;

/** Straight-line distance over the globe. Only good for comparing. */
function angle(a: TreePlace, b: TreePlace): number {
    const radians = Math.PI / 180;
    const half = (from: number, to: number) => Math.sin(((to - from) * radians) / 2) ** 2;
    const [latA, lngA, latB, lngB] = [a.lat as number, a.lng as number, b.lat as number, b.lng as number];
    return half(latA, latB) + Math.cos(latA * radians) * Math.cos(latB * radians) * half(lngA, lngB);
}

export function buildLocationTree<Place extends TreePlace>(places: readonly Place[]): LocationTree<Place> {
    const bySlug = new Map(places.map((place) => [place.slug, place]));
    const inside = new Map<string, Place[]>();
    for (const place of places) {
        if (!place.parentSlug || !bySlug.has(place.parentSlug)) continue;
        inside.set(place.parentSlug, [...(inside.get(place.parentSlug) ?? []), place]);
    }
    const countryGuides = new Map(places
        .filter((place) => place.regionType === "country" && place.countryCode)
        .map((place) => [(place.countryCode as string).toUpperCase(), place]));

    const ancestors = (slug: string): Place[] => {
        const chain: Place[] = [];
        let above = bySlug.get(slug)?.parentSlug;
        while (above && chain.length < DEEPEST) {
            const place = bySlug.get(above);
            if (!place || place.slug === slug || chain.includes(place)) break;
            chain.push(place);
            above = place.parentSlug;
        }
        return chain;
    };

    /**
     * "the Alps" stand under no other place although Switzerland has a guide: such a region crosses borders, whatever
     * country its middle lies in.
     */
    const crossesBorders = (place: Place) => place.regionType !== "country" && !ancestors(place.slug).length
        && (!place.countryCode || countryGuides.has(place.countryCode.toUpperCase()));

    const country = (slug: string): Place | null => {
        const place = bySlug.get(slug);
        if (!place || place.regionType === "country" || crossesBorders(place)) return null;
        // A place's own code comes first: Torres del Paine lies in Patagonia, and Patagonia's guide in Argentina's.
        if (place.countryCode) return countryGuides.get(place.countryCode.toUpperCase()) ?? null;
        for (const above of ancestors(slug)) {
            if (above.regionType === "country") return above;
            if (above.countryCode && !crossesBorders(above)) return countryGuides.get(above.countryCode.toUpperCase()) ?? null;
        }
        return null;
    };

    const countryCode = (slug: string): string | undefined => {
        const place = bySlug.get(slug);
        if (!place || crossesBorders(place)) return undefined;
        return (place.countryCode ?? country(slug)?.countryCode)?.toUpperCase();
    };

    /** Countries, and the places that stand beside them for want of a country's guide: islands of their own, the Alps, an ocean. */
    const standsAlone = (place: Place) => place.regionType === "country" || !country(place.slug);
    const placed = places.filter((place) => Number.isFinite(place.lat) && Number.isFinite(place.lng));
    const alone = placed.filter(standsAlone);
    const nearest = new Map<string, Place[]>();
    for (const place of placed) {
        const family = new Set([place, ...ancestors(place.slug), ...(inside.get(place.slug) ?? [])]);
        // Next to a country stand countries; next to a town or a park whatever is near.
        nearest.set(place.slug, (standsAlone(place) ? alone : placed)
            .filter((other) => !family.has(other))
            .map((other) => ({other, distance: angle(place, other)}))
            .sort((a, b) => a.distance - b.distance || a.other.slug.localeCompare(b.other.slug))
            .slice(0, NEAREST)
            .map(({other}) => other));
    }
    const namedBack = new Map<string, Place[]>();
    nearest.forEach((others, slug) => {
        for (const other of others.slice(0, NAMED_BACK)) {
            namedBack.set(other.slug, [...(namedBack.get(other.slug) ?? []), bySlug.get(slug) as Place]);
        }
    });

    return {
        ancestors,
        children: (slug) => inside.get(slug) ?? [],
        country,
        countryCode,
        neighbours: (slug) => Array.from(new Set([...(nearest.get(slug) ?? []), ...(namedBack.get(slug) ?? [])]))
    };
}

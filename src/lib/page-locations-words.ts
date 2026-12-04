/**
 * The locations pages' own words in the reader's language (Translations 48 web, batch 3): what the
 * hub, a location's guide and its zoo / wildlife-reserve pages still wrote in code. Most of their
 * text already reads the `locations`, `nearbyWildlife` and `locationPlaces` namespaces; this file
 * holds the rest. English here, the locale's `pageLocations` over it, key by key. Place names and
 * the location bodies from `src/data/locations.ts` stay as they are (`{place}` is the name).
 */

export const PAGE_LOCATIONS_WORDS_EN = {
    /** The nav landmark of a location's guide (location-breadcrumbs.tsx) and of its zoo / reserve pages (location-places-page.tsx). */
    breadcrumbLabel: "Breadcrumb",

    /** The hub (locations-hub-client.tsx): the region pin's screen-reader word after its name, and the place-guides eyebrow. */
    regionSelected: "selected",
    placeGuidesEyebrow: "AnimalDex place guides",

    /** The wildlife map's pin popup (location-wildlife-map.tsx); an arrow follows it. */
    mapOpenGuide: "Open guide",

    /** The habitat map's picture description and each pin's tooltip (location-habitat-map.tsx). */
    habitatZoneSummary: "{zone}: {count} species",
    habitatPinTitle: "{name} — tier {tier} — {zone}",

    /** The zoo / wildlife-reserve pages (location-places-page.tsx): the link to the blog. */
    animalStories: "Animal stories",

    /** Their search-result title, description and keywords (location-places-route.tsx). */
    zoosMetaTitle: "Zoos in {place} | AnimalDex Wildlife Travel Guide",
    zoosMetaDescription: "Explore zoos, wildlife parks, aquariums, safari parks, and animal places in {place}. Find animals to spot, related species guides, and AnimalDex capture ideas.",
    zoosMetaKeyword: "zoos in {place}",
    reservesMetaTitle: "Wildlife Reserves in {place} | AnimalDex Location Guide",
    reservesMetaDescription: "Explore wildlife reserves, national parks, wetlands, forests, and conservation areas in {place}. Discover animals to spot and related AnimalDex species guides.",
    reservesMetaKeyword: "wildlife reserves in {place}"
};

export type PageLocationsWords = typeof PAGE_LOCATIONS_WORDS_EN;

export function pageLocationsWords(raw: unknown): PageLocationsWords {
    const given = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
    return Object.fromEntries(Object.entries(PAGE_LOCATIONS_WORDS_EN).map(([key, value]) => {
        const candidate = given[key];
        return [key, typeof candidate === "string" && candidate.trim() ? candidate : value];
    })) as PageLocationsWords;
}

/** "{zone}: {count} species": fills `{name}` tokens from `values`; an unknown token stays as written. */
export function fillLocationsWords(text: string, values: Record<string, string | number>): string {
    return text.replace(/\{(\w+)\}/g, (match, name: string) => (name in values ? String(values[name]) : match));
}

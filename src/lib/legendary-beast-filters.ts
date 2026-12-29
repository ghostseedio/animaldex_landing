/**
 * The filter chips of the Legendary Earth Beasts hub, and what a card there needs. The hub's grid runs in the
 * browser, so this file must not import the beasts' data: that would send every story and FAQ along.
 */
import type {LegendaryEarthBeast} from "@/data/legendary-earth-beasts";

export type LegendaryEarthBeastHubFilterId =
    | "all"
    | "mythic"
    | "geo"
    | "cultural"
    | "sacred"
    | "dragon-serpent"
    | "mammal-titans"
    | "ocean-beasts";

export type LegendaryBeastCard = Pick<
    LegendaryEarthBeast,
    "slug" | "legendaryFormName" | "displayName" | "scientificName" | "legendaryType" | "tier" | "power" | "featuredImage"
> & {
    place: string;
    respectful: boolean;
};

export const legendaryEarthBeastHubFilters: Array<{id: LegendaryEarthBeastHubFilterId; label: string}> = [
    {id: "all", label: "All beasts"},
    {id: "mythic", label: "Mythic Legendary"},
    {id: "geo", label: "Geo-Legendary"},
    {id: "cultural", label: "Cultural Legendary"},
    {id: "sacred", label: "Sacred / Respectful Capture"},
    {id: "dragon-serpent", label: "Dragon & Serpent"},
    {id: "mammal-titans", label: "Mammal Titans"},
    {id: "ocean-beasts", label: "Ocean Beasts"}
];

const dragonSerpentSlugs = new Set([
    "sinai-dragon",
    "naga-snake",
    "jeju-dragon-head",
    "stone-dragon",
    "dragons-back-ridge-serpent"
]);

const mammalTitanSlugs = new Set([
    "great-bear-claw-guardian",
    "royal-lion-rock",
    "sky-tigress",
    "troll-rhino-beast",
    "alula-sand-elephant",
    "fairy-tomb-elephant",
    "monkey-pillar",
    "desert-camel-sentinel"
]);

const oceanBeastSlugs = new Set([
    "stone-whale-pod",
    "sleeping-sea-lion",
    "stone-shark-fin",
    "coastal-seal-stone",
    "troll-rhino-beast"
]);

export function toLegendaryBeastCard(beast: LegendaryEarthBeast): LegendaryBeastCard {
    const {slug, legendaryFormName, displayName, scientificName, legendaryType, tier, power, featuredImage} = beast;

    return {
        slug, legendaryFormName, displayName, scientificName, legendaryType, tier, power, featuredImage,
        place: beast.captureSite.split(",")[0],
        respectful: Boolean(beast.respectfulCaptureNote)
    };
}

export function beastMatchesHubFilter(beast: LegendaryBeastCard, filterId: LegendaryEarthBeastHubFilterId) {
    switch (filterId) {
        case "mythic":
            return beast.legendaryType.includes("Mythic");
        case "geo":
            return beast.legendaryType.includes("Geo-Legendary");
        case "cultural":
            return beast.legendaryType.includes("Cultural");
        case "sacred":
            return beast.respectful;
        case "dragon-serpent":
            return dragonSerpentSlugs.has(beast.slug);
        case "mammal-titans":
            return mammalTitanSlugs.has(beast.slug);
        case "ocean-beasts":
            return oceanBeastSlugs.has(beast.slug);
        default:
            return true;
    }
}

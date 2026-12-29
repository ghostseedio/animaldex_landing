import type {LocationHubRegion, LocationRegionType} from "@/data/location-types";

/** The parts of the world the location guides are filed under, in words. */
export const REGION_LABELS: Record<LocationHubRegion, string> = {
    "africa": "Africa",
    "asia": "Asia",
    "europe": "Europe",
    "north-america": "North America",
    "south-america": "South America",
    "oceania": "Oceania",
    "polar-and-oceans": "Polar regions and oceans"
};

export const PLACE_TYPE_LABELS: Record<LocationRegionType, string> = {
    country: "Country",
    city: "City",
    island: "Island",
    park: "Park or reserve",
    zoo: "Zoo",
    region: "Region",
    safari: "Safari area"
};

/** A place in a list: "the Sahara Desert" is "Sahara Desert" there. */
export function listedPlaceName(name: string): string {
    return name.replace(/^the\s+/i, "");
}

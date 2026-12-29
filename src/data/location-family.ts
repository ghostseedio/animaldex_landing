/**
 * The family of a location guide: the places around it, inside it and next to it, and its country. Read once from the
 * pages (location-tree.ts has the rules); 640 guides take a few milliseconds.
 */
import {legacyLocationCaptureAreas} from "@/data/location-capture-areas";
import {getLocationCoordinate} from "@/data/location-coordinates";
import type {LocationPage} from "@/data/location-types";
import {locationPages} from "@/data/locations";
import {buildLocationTree, type LocationTree, type TreePlace} from "@/lib/location-tree";

type FamilyPlace = TreePlace & {page: LocationPage};

/** The first forty guides carry no country code; a country among them has it in its capture area. */
function ownCountryCode(page: LocationPage): string | undefined {
    if (page.countryCode) return page.countryCode;
    const codes = page.regionType === "country" ? legacyLocationCaptureAreas[page.slug]?.countryCodes : undefined;
    return codes?.length === 1 ? codes[0] : undefined;
}

let tree: LocationTree<FamilyPlace> | null = null;

function family(): LocationTree<FamilyPlace> {
    tree ??= buildLocationTree(locationPages.map((page) => {
        const spot = getLocationCoordinate(page.slug);
        return {
            page,
            slug: page.slug,
            regionType: page.regionType,
            parentSlug: page.parentSlug,
            countryCode: ownCountryCode(page),
            lat: spot?.lat,
            lng: spot?.lng
        };
    }));
    return tree;
}

const pages = (places: FamilyPlace[]) => places.map((place) => place.page);

/** The places around it, the nearest first: a park's island, then its country. */
export const getLocationAncestors = (slug: string): LocationPage[] => pages(family().ancestors(slug));
/** The guides to places inside it. */
export const getLocationChildren = (slug: string): LocationPage[] => pages(family().children(slug));
/** The guides next door, nearest first. */
export const getLocationNeighbours = (slug: string): LocationPage[] => pages(family().neighbours(slug));
/** The guide of its country; null for a country and for a region across borders. */
export const getLocationCountry = (slug: string): LocationPage | null => family().country(slug)?.page ?? null;
/** Its country as a two-letter code; undefined for a region across borders. */
export const getLocationCountryCode = (slug: string): string | undefined => family().countryCode(slug);

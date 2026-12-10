/**
 * The smart link `animaldex.app/get` (and `/get/<source>`, `/get/<source>/<medium>`)
 * for social posts, descriptions and bios (Dec 2026). One address for every
 * platform: an iPhone or iPad goes to the App Store, an Android phone to Google
 * Play, anything else to the home page's app section. The visit is counted
 * (web_funnel_events `store_click` on `/get/<source>/<medium>`), the campaign
 * rides on the store link (App Store `ct`, Play install referrer) and on the
 * home page URL (`utm_*`, so GA4 names the source of a desktop visit).
 *
 * - `/get/tiktok`      a post or description: source tiktok, medium `social`
 * - `/get/tiktok/bio`  a profile bio: source tiktok, medium `bio`
 * - `?utm_source`, `?utm_medium`, `?utm_campaign` override what the path says.
 *
 * Pure, so the rules are tested; the route is app/get/[[...link]]/route.ts.
 */

import {buildStoreUrl, type AppStoreName} from "@/lib/store-links";

export type GetLink = {source: string; medium: string; campaign: string};

export const GET_LINK_DEFAULT_SOURCE = "link";
export const GET_LINK_DEFAULT_MEDIUM = "social";
export const GET_LINK_DEFAULT_CAMPAIGN = "get";

/** A source, medium or campaign as Apple and Play accept it: lower-case letters, digits, `_` and `-`. */
function token(value: string | null | undefined, max = 40): string {
    return (value ?? "").trim().toLowerCase().replace(/[^a-z0-9_-]+/g, "_").replace(/^_+|_+$/g, "").slice(0, max);
}

export function parseGetLink(segments: string[] | undefined, search: URLSearchParams): GetLink {
    const [pathSource, pathMedium] = segments ?? [];
    return {
        source: token(search.get("utm_source")) || token(pathSource) || GET_LINK_DEFAULT_SOURCE,
        medium: token(search.get("utm_medium")) || token(pathMedium) || GET_LINK_DEFAULT_MEDIUM,
        campaign: token(search.get("utm_campaign"), 60) || GET_LINK_DEFAULT_CAMPAIGN
    };
}

/** Where the visit goes: the device's own store, or the home page's download section with the campaign in the URL. */
export function getLinkDestination(input: {link: GetLink; store: AppStoreName | null; siteUrl: string; providerToken: string}): string {
    const {link, store} = input;
    if (store) {
        return buildStoreUrl({store, source: link.source, surface: link.medium, page: link.campaign, button: "get_link", providerToken: input.providerToken});
    }
    const url = new URL("/", input.siteUrl);
    url.searchParams.set("utm_source", link.source);
    url.searchParams.set("utm_medium", link.medium);
    url.searchParams.set("utm_campaign", link.campaign);
    url.hash = "download";
    return url.toString();
}

/** The path stored with a recorded visit: `/get/<source>/<medium>`, plus the campaign when it is not the default. */
export function getLinkRecordedPath(link: GetLink): string {
    const base = `/get/${link.source}/${link.medium}`;
    return link.campaign === GET_LINK_DEFAULT_CAMPAIGN ? base : `${base}?c=${link.campaign}`;
}

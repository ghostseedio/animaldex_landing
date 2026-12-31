/**
 * Which public pages have a plain-text (Markdown) copy, and at which address. No data in here: the middleware and every
 * page's metadata read this file, so it stays a few hundred bytes. The text itself is made in families.ts.
 *
 * The copies are English, like the text they come from: an "/id/..." page has none.
 */

import {arkWeekIsOn} from "@/lib/ark-week/on";

/** Guide families with a copy of every guide: "/animals/red-fox" is also "/animals/red-fox.md". */
export const COPY_FAMILIES = [
    "animals",
    "locations",
    "animal-powers",
    "comparisons",
    "animal-hybrids",
    "pokemon-animals",
    "tier-list",
    "qualities",
    "blog"
] as const;

export type CopyFamily = typeof COPY_FAMILIES[number];

/** Single pages with a copy: the list of every family ("/animals.md" for "/animals"), and the pages that say what AnimalDex is. */
export const COPY_PAGES = [
    ...COPY_FAMILIES,
    "legendary-earth-beasts",
    "index",
    "how-it-works",
    "ark",
    "ark/how-it-works",
    "about",
    "support",
    "advice-fatigue"
] as const;

export type CopyPage = typeof COPY_PAGES[number];

/** What a copy is of: one guide of a family, or a single page. */
export type CopyTarget = {family: CopyFamily; slug: string} | {page: CopyPage};

/** Where the route handlers live. Reached through the rewrites in next.config.js, never by a visitor. */
export const COPY_ROUTE_ROOT = "/md";

/** The same text for a request that asked for Markdown at the page's own address: other caching headers, so another route. */
export const NEGOTIATED_COPY_ROUTE_ROOT = `${COPY_ROUTE_ROOT}/negotiated`;

// Shaped like a guide's address, but: a tool, the A to Z lists (of the animals "/animals.md" is the copy), and an article
// that next.config.js sends to a page of its own.
const NOT_GUIDES: ReadonlySet<string> = new Set([
    "/animals/search",
    "/animals/a-z",
    "/animal-powers/a-z",
    "/blog/capture-animals-app"
]);
/** Two rankings that are counted live in the Ark. Since the weekly Ark they are made like the other lists, and have a copy too (ark-lists.ts). */
const LIVE_LISTS: ReadonlySet<string> = new Set(["/tier-list/ark-survival", "/tier-list/ark-fastest-breeders"]);

const GUIDE_RE = new RegExp(`^/(${COPY_FAMILIES.join("|")})/([a-z0-9]+(?:-[a-z0-9]+)*)/?$`);
const PAGE_RE = new RegExp(`^/(${COPY_PAGES.join("|")})/?$`);

/**
 * The guide or page an address belongs to when it has a copy; null for everything else (nested pages, "/id/...", tools).
 * The home page has no name in its address: its copy is "/index.md".
 */
export function copyTargetFor(pathname: string): CopyTarget | null {
    if (pathname === "/") return {page: "index"};
    const page = pathname.match(PAGE_RE);
    if (page) return {page: page[1] as CopyPage};
    const guide = pathname.match(GUIDE_RE), name = guide && `/${guide[1]}/${guide[2]}`;
    if (!guide || !name || NOT_GUIDES.has(name) || (LIVE_LISTS.has(name) && !arkWeekIsOn())) return null;
    return {family: guide[1] as CopyFamily, slug: guide[2]};
}

/** "/animals/red-fox" for a target: the page's own address. */
export function pagePathOf(target: CopyTarget): string {
    return "page" in target && target.page === "index" ? "/" : copyNameOf(target);
}

/** The address of a copy, without its ending: "/index" for the home page (no page stands there itself), else the page's own. */
function copyNameOf(target: CopyTarget): string {
    return "page" in target ? `/${target.page}` : `/${target.family}/${target.slug}`;
}

/** What the page at a visitor's address has a copy of. */
const targetOfPage = (pathname: string) => pathname === "/index" ? null : copyTargetFor(pathname);

/** "/animals/red-fox" → "/animals/red-fox.md"; null when the page has no copy. */
export function markdownPathFor(pathname: string): string | null {
    const target = targetOfPage(pathname);
    return target ? `${copyNameOf(target)}.md` : null;
}

/** The route handler that answers a request for Markdown at the page's own address; null when the page has no copy. */
export function negotiatedCopyRoute(pathname: string): string | null {
    const target = targetOfPage(pathname);
    return target ? `${NEGOTIATED_COPY_ROUTE_ROOT}${copyNameOf(target)}` : null;
}

/** "/md/animals/red-fox" is a route, not an address: the public one is "/animals/red-fox.md". Null for any other path. */
export function publicPathOfCopyRoute(pathname: string): string | null {
    if (!pathname.startsWith(`${COPY_ROUTE_ROOT}/`)) return null;
    const inner = pathname.startsWith(`${NEGOTIATED_COPY_ROUTE_ROOT}/`)
        ? pathname.slice(NEGOTIATED_COPY_ROUTE_ROOT.length)
        : pathname.slice(COPY_ROUTE_ROOT.length);
    const target = copyTargetFor(inner);
    return target && `${copyNameOf(target)}.md`;
}

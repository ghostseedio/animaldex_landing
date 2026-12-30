import storedSlugs from "@/data/stored-page-slugs.json";
import {splitLocalePath} from "@/lib/request-routing";
import {isGuideCategory} from "@/lib/virtual-wildlife-guides";

/**
 * Pages that Next draws when somebody first asks for them and then keeps as files (`revalidate` with an empty
 * `generateStaticParams`): the help articles, the wildlife guides of a place, the older pages of the blog. It keeps a
 * "not found" just the same, so every made-up address would leave a file on the disk of a small server for good. The
 * middleware asks here before a page is drawn, and sends an address that can be no page to the page above it.
 */
const HELP_ARTICLES = new Set(storedSlugs.support);
const LOCATIONS = new Set(storedSlugs.locations);
/** How many pages the blog has is in the database, which the middleware does not ask. No blog has a thousand. */
const BLOG_PAGE = /^[1-9]\d{0,2}$/;

/** The page above an address of these families that can be no page; null for every other address. */
export function pageAboveMadeUpAddress(pathname: string): string | null {
    const {locale, appPath} = splitLocalePath(pathname);
    const parts = appPath.split("/").filter(Boolean);
    const above = nearestPage(parts);
    return above && (pathname.startsWith(`/${locale}/`) ? `/${locale}${above}` : above);
}

/** A place's address that names no place. (The names of the articles and of the tier lists the middleware does not know.) */
export function isUnknownPlace(pathname: string): boolean {
    const [family, place, ...deeper] = splitLocalePath(pathname).appPath.split("/").filter(Boolean);
    return family === "locations" && Boolean(place) && deeper.length === 0 && !LOCATIONS.has(place);
}

function nearestPage([family, first, second, ...deeper]: string[]): string | null {
    if (!first || deeper.length > 0) return null;
    if (family === "support") return second && !HELP_ARTICLES.has(`${first}/${second}`) ? "/support" : null;
    if (family === "blog") return first === "page" && second && !BLOG_PAGE.test(second) ? "/blog" : null;
    if (family !== "wildlife-guides") return null;
    if (!LOCATIONS.has(first)) return "/wildlife-guides";
    return second && !isGuideCategory(second) ? `/wildlife-guides/${first}` : null;
}

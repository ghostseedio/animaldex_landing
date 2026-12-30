import {NextRequest, NextResponse} from "next/server";
import closedSeoNamespaceSlugs from "@/data/closed-seo-namespace-slugs.json";
import {animalHybridsPagination, comparisonsPagination, parsePageParam} from "@/data/hub-pagination";
import {
    CLOSED_SEO_NAMESPACE_FAMILIES,
    isCollapsedEnglishDetailPath
} from "@/lib/english-detail-routes";
import {
    isPublishedAnimalSlug,
    isPublishedLessonSlug,
    normalizePublishedSeoSlug
} from "@/lib/published-seo-slugs";
import {currentAnimalAddress} from "@/lib/old-animal-names";
import {splitLocalePath} from "@/lib/request-routing";

// Keep aligned with getSiteUrl() in site.ts, but do not import that module
// here: site.ts pulls next-intl via i18n and breaks node:test loading.
function publicSiteOrigin() {
    const configured =
        process.env.CANONICAL_URL
        || process.env.NEXT_PUBLIC_SITE_URL
        || process.env.SITE_URL
        || process.env.NEXT_PUBLIC_APP_URL
        || "https://animaldex.app";
    return configured.replace(/\/$/, "");
}

type ClosedSeoFamily = typeof CLOSED_SEO_NAMESPACE_FAMILIES[number];

const CLOSED_FAMILIES = new Set<string>(CLOSED_SEO_NAMESPACE_FAMILIES);
const POKEMON_SLUGS = new Set(closedSeoNamespaceSlugs.pokemon);
const HYBRID_SLUGS = new Set(closedSeoNamespaceSlugs.hybrids);
const POWER_SLUGS = new Set(closedSeoNamespaceSlugs.powers ?? []);
const COMPARISON_SLUGS = new Set(closedSeoNamespaceSlugs.comparisons ?? []);
const RESERVED_SLUGS: Partial<Record<ClosedSeoFamily, ReadonlySet<string>>> = {
    // /animals/a-z: the plain index of every published species page.
    animals: new Set(["search", "a-z"]),
    // /animal-powers/a-z: the same for the lessons.
    "animal-powers": new Set(["a-z"])
};

/**
 * Hubs that page their grid at /<family>/page/<n> (src/data/hub-pagination.ts), and how many pages each has. Only a
 * number a page has passes: Next keeps what it draws for any other as a file.
 */
const PAGED_HUBS: Partial<Record<ClosedSeoFamily, number>> = {
    "animal-hybrids": animalHybridsPagination.pageCount(HYBRID_SLUGS.size),
    comparisons: comparisonsPagination.pageCount(COMPARISON_SLUGS.size)
};

export const CLOSED_SEO_NAMESPACE_HEADER = "x-animaldex-closed-seo-namespace";

/** Sent without starting the site, so it carries its few styles itself: what happened, and two ways on. */
const CLOSED_SEO_404_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Not found | AnimalDex</title>
<style>
body{box-sizing:border-box;min-height:100vh;margin:0;padding:1rem;display:grid;place-content:center;background:#07100b;color:#c8d3cc;font:1.0625rem/1.6 system-ui,sans-serif}
h1{margin:0;color:#fff;font-size:2.25rem;line-height:1.1}
p{margin:.75rem 0 1.5rem}
a{display:inline-block;padding:.8rem 1rem;border-radius:8px;background:#a7f432;color:#07100b;font-weight:600;text-decoration:none}
a+a{margin-left:.5rem;background:none;color:#a7f432}
</style>
</head>
<body>
<main>
<h1>Not found</h1>
<p>This page has moved, or it was never here.</p>
<a href="/animals">Browse animals</a>
<a href="/">Home</a>
</main>
</body>
</html>
`;

export function isClosedSeoNamespaceFamily(segment: string | undefined): segment is ClosedSeoFamily {
    return Boolean(segment && CLOSED_FAMILIES.has(segment));
}

export function isPublishedClosedSeoSlug(family: ClosedSeoFamily, slug: string) {
    const normalized = normalizePublishedSeoSlug(slug);
    if (!normalized) {
        return false;
    }
    if (family === "animals") {
        return isPublishedAnimalSlug(normalized);
    }
    if (family === "animal-powers") {
        return isPublishedLessonSlug(normalized);
    }
    if (family === "pokemon-animals") {
        return POKEMON_SLUGS.has(normalized);
    }
    if (family === "animal-hybrids") {
        // Curated hybrids plus snapshot fusions (refreshClosedSeoNamespaceSlugs).
        return HYBRID_SLUGS.has(normalized);
    }
    if (family === "qualities") {
        return POWER_SLUGS.has(normalized);
    }
    return COMPARISON_SLUGS.has(normalized);
}

export type ClosedSeoNamespaceResolution =
    | {action: "allow"; reason: "hub" | "reserved" | "published" | "paged-hub"; family: ClosedSeoFamily; slug?: string}
    | {action: "block"; reason: "unknown-slug" | "nested"; family: ClosedSeoFamily; slug?: string};

export function resolveClosedSeoNamespacePath(pathname: string): ClosedSeoNamespaceResolution | null {
    const {appPath} = splitLocalePath(pathname);
    const parts = appPath.split("/").filter(Boolean);
    const family = parts[0];
    if (!family || !isClosedSeoNamespaceFamily(family)) {
        return null;
    }

    const closedFamily = family as ClosedSeoFamily;
    if (parts.length === 1) {
        return {action: "allow", reason: "hub", family: closedFamily};
    }

    const slug = normalizePublishedSeoSlug(parts[1] ?? "");
    if (parts.length === 2 && RESERVED_SLUGS[closedFamily]?.has(slug)) {
        return {action: "allow", reason: "reserved", family: closedFamily, slug};
    }

    if (parts.length === 3 && parts[1] === "page" && (parsePageParam(parts[2]) ?? Infinity) <= (PAGED_HUBS[closedFamily] ?? 0)) {
        return {action: "allow", reason: "paged-hub", family: closedFamily};
    }

    if (parts.length > 2) {
        return {action: "block", reason: "nested", family: closedFamily, slug};
    }

    if (isPublishedClosedSeoSlug(closedFamily, slug)) {
        return {action: "allow", reason: "published", family: closedFamily, slug};
    }

    return {action: "block", reason: "unknown-slug", family: closedFamily, slug};
}

/**
 * Where a blocked closed-namespace URL that Google still has should go instead
 * of a 404 (Oct 2026 Search Console: 1,322 404s, mostly these):
 * - /qualities/<retired or catalog-only quality> → the /qualities hub;
 * - /animals/<slug>-<catalog number> and /animal-powers/<slug>-<number> → the
 *   published base slug (old lesson URLs carried the catalog number);
 * - /animals/<old name> and /animal-powers/<old name>, with or without a number
 *   → the page the same animal has now (Dec 2026; src/lib/old-animal-names.ts).
 * Null when the URL should stay a 404.
 */
export function closedSeoRedirectPath(pathname: string): string | null {
    const resolution = resolveClosedSeoNamespacePath(pathname);
    if (resolution?.action !== "block" || resolution.reason !== "unknown-slug" || !resolution.slug) return null;
    const {locale} = splitLocalePath(pathname);
    const prefix = locale && pathname.startsWith(`/${locale}/`) ? `/${locale}` : "";
    if (resolution.family === "qualities") return `${prefix}/qualities`;
    if (resolution.family === "animals" || resolution.family === "animal-powers") {
        const base = resolution.slug.replace(/-\d+$/, "");
        if (base !== resolution.slug && isPublishedClosedSeoSlug(resolution.family, base)) return `/${resolution.family}/${base}`;
        const now = currentAnimalAddress(resolution.slug) ?? currentAnimalAddress(base);
        // The animal's guide and its lesson: the one that was asked for, else the other.
        const other = resolution.family === "animals" ? "animal-powers" : "animals";
        const family = ([resolution.family, other] as const).find((one) => now && isPublishedClosedSeoSlug(one, now));
        if (family) return `/${family}/${now}`;
    }
    return null;
}

export function closedSeoNamespaceNotFoundResponse() {
    return new NextResponse(CLOSED_SEO_404_HTML, {
        status: 404,
        headers: {
            "content-type": "text/html; charset=utf-8",
            "cache-control": "public, max-age=60, s-maxage=86400, stale-while-revalidate=604800",
            "x-robots-tag": "noindex, nofollow",
            [CLOSED_SEO_NAMESPACE_HEADER]: "1"
        }
    });
}

export function englishOnlyDetailLinkHeader(origin: string, englishPath: string) {
    const canonical = `${origin.replace(/\/$/, "")}${englishPath}`;
    return `<${canonical}>; rel="alternate"; hreflang="en", <${canonical}>; rel="alternate"; hreflang="x-default"`;
}

export function applyEnglishOnlyDetailLinkHeader(response: NextResponse, request: NextRequest) {
    const {appPath} = splitLocalePath(request.nextUrl.pathname);
    if (!isCollapsedEnglishDetailPath(appPath)) {
        return response;
    }

    const englishPath = appPath.replace(/\/+$/, "") || "/";
    // Prefer the configured public origin over the listen-host init URL.
    // Standalone/`next start` otherwise advertises localhost in SEO Link
    // headers when Nginx forwards Host: animaldex.app.
    response.headers.set("Link", englishOnlyDetailLinkHeader(publicSiteOrigin(), englishPath));
    return response;
}

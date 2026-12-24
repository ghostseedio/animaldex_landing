import "server-only";
import {getSitemapSpeciesEntries} from "@/data/database-species-pages";
import {speciesEntries} from "@/data/species";
import {buildStaticCatalog, HUBS, type CatalogItem, type CatalogKind} from "@/lib/blog-generator/static-catalog";
import {listContentEntries} from "@/lib/admin-content";

export type {CatalogItem, CatalogKind} from "@/lib/blog-generator/static-catalog";

// Everything a generated article may link to on our own site. The writer only
// ever sees paths from here, and every internal link in its draft is checked
// against the same set, so a hallucinated URL never reaches a live page.

let staticCatalog: CatalogItem[] | null = null;

export type SiteCatalog = {
    items: CatalogItem[];
    hrefs: Set<string>;
    speciesSlugs: Set<string>;
    blogSlugs: Set<string>;
    /** False when the Content Studio posts could not be read: what we already cover is then unknown. */
    postsLoaded: boolean;
};

/** The compiled catalog plus Content Studio posts, which only exist in the DB. */
export async function loadSiteCatalog(): Promise<SiteCatalog> {
    staticCatalog ??= buildStaticCatalog();
    const managed: CatalogItem[] = [];
    const draftSlugs: string[] = [];
    let postsLoaded = true;
    // Species pages served from the database catalog (most of /animals). The
    // blog page only auto-links code species, so these stay out of speciesSlugs
    // and are linked as ordinary inline links.
    const codeSpecies = new Set(speciesEntries.map((entry) => entry.slug));
    try {
        for (const entry of await getSitemapSpeciesEntries()) {
            if (codeSpecies.has(entry.slug)) continue;
            const title = entry.slug.split("-").map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(" ");
            managed.push({kind: "species", title, href: `/animals/${entry.slug}`, slug: entry.slug});
        }
    } catch (error) {
        console.warn("[blog-generator] Database species unavailable for the catalog", error instanceof Error ? error.message : error);
    }
    try {
        const entries = await listContentEntries("blog");
        for (const entry of entries) {
            draftSlugs.push(entry.slug);
            const title = (entry.payload as {title?: unknown} | null)?.title;
            if (entry.is_published && typeof title === "string") {
                managed.push({kind: "blog", title, href: `/blog/${entry.slug}`, slug: entry.slug});
            }
        }
    } catch (error) {
        postsLoaded = false;
        console.warn("[blog-generator] Content Studio posts unavailable for the catalog", error instanceof Error ? error.message : error);
    }
    const seen = new Set<string>();
    const items = [...staticCatalog, ...managed].filter((item) => (seen.has(item.href) ? false : (seen.add(item.href), true)));
    return {
        items,
        hrefs: new Set(items.map((item) => item.href)),
        // Only code species: these are the ones the blog page links automatically.
        speciesSlugs: codeSpecies,
        // Every blog slug, published or not, so a new post never overwrites one.
        blogSlugs: new Set([...items.filter((item) => item.kind === "blog").map((item) => item.slug), ...draftSlugs]),
        postsLoaded
    };
}

function tokens(value: string) {
    return value.toLowerCase().normalize("NFKD").replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter((word) => word.length > 1);
}

/** Keyword search over the catalog: what the research step calls to find pages to link. */
export function searchCatalog(catalog: SiteCatalog, query: string, kinds?: CatalogKind[], limit = 12): CatalogItem[] {
    const words = tokens(query);
    if (!words.length) return [];
    const phrase = words.join(" ");
    return catalog.items
        .filter((item) => !kinds?.length || kinds.includes(item.kind))
        .map((item) => {
            const haystack = tokens(`${item.title} ${item.slug.replace(/-/g, " ")}`).join(" ");
            let score = 0;
            for (const word of words) if (haystack.includes(word)) score += word.length > 3 ? 2 : 1;
            if (haystack.includes(phrase)) score += 6;
            if (item.kind === "species" && tokens(item.title).join(" ") === phrase) score += 10;
            return {item, score};
        })
        .filter(({score}) => score >= Math.min(2, words.length * 2))
        .sort((a, b) => b.score - a.score || a.item.title.length - b.item.title.length)
        .slice(0, limit)
        .map(({item}) => item);
}

/** A compact summary the topic step reads to see what we already cover. */
export function describeCatalog(catalog: SiteCatalog) {
    const count = (kind: CatalogKind) => catalog.items.filter((item) => item.kind === kind).length;
    const recentBlogTitles = catalog.items.filter((item) => item.kind === "blog").map((item) => item.title);
    return {
        counts: {
            species: count("species"),
            comparisons: count("comparison"),
            hybrids: count("hybrid"),
            rankings: count("ranking"),
            locations: count("location"),
            blogPosts: count("blog")
        },
        hubs: HUBS.map((hub) => `${hub.title}: ${hub.href}`),
        locations: catalog.items.filter((item) => item.kind === "location").map((item) => item.slug),
        rankings: catalog.items.filter((item) => item.kind === "ranking").map((item) => item.title),
        existingBlogTitles: recentBlogTitles
    };
}

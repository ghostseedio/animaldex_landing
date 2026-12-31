import {appStoreUrl, googlePlayUrl} from "@/lib/store-links";
import {socialProfileUrlList} from "@/lib/social-links";
import {getAbsoluteAssetUrl, getAbsoluteUrl, getSiteUrl} from "@/lib/site";
import {ogImagePath} from "@/lib/og/og-image";

/**
 * schema.org builders shared by the pages (SEO lane S3, 2026-11-12). Each
 * returns one plain JSON-LD object; `jsonLdHtml` serialises one or more for a
 * `<script type="application/ld+json">`. Every claim is one the site can back:
 * no ratings, no review counts, no population figures for the wild.
 *
 * `checkJsonLd` (structured-data-check.ts) validates them in the tests.
 */

export type JsonLd = Record<string, unknown> & {"@type": string | string[]};

/** Several nodes as one connected whole: they point at each other by `@id`. */
export type JsonLdGraph = {"@context": string; "@graph": JsonLd[]};

const CONTEXT = "https://schema.org";

/** The brand's logo and the store pages: one identity everywhere. */
export function brandLogoUrl(): string {
    return getAbsoluteAssetUrl("/images/logo.webp");
}

/** The brand's slogan (owner, 2026-11-14): in the footer, the home hero, the default description and here. */
export const BRAND_SLOGAN = "Every animal has a lesson.";

/** The organisation behind AnimalDex: its public name, and the operator the privacy policy names. */
export function organizationJsonLd(): JsonLd {
    const site = getSiteUrl();
    return {
        "@context": CONTEXT,
        "@type": "Organization",
        "@id": `${site}/#organization`,
        name: "AnimalDex",
        legalName: "GHOSTSEED LTD",
        url: `${site}/`,
        logo: brandLogoUrl(),
        slogan: BRAND_SLOGAN,
        sameAs: [appStoreUrl, googlePlayUrl, ...socialProfileUrlList]
    };
}

/**
 * The blocks of one page as one graph. A graph says the context once, so the nodes lose theirs; inside it a node names
 * another with `{"@id": …}` alone, and `checkJsonLd` reports a name that belongs to no node.
 */
export function jsonLdGraph(nodes: JsonLd[]): JsonLdGraph {
    return {
        "@context": CONTEXT,
        "@graph": nodes.map((node) => {
            const inGraph: JsonLd = {...node};
            delete inGraph["@context"];
            return inGraph;
        })
    };
}

/** A reference to the organisation, for `publisher` and `author`. */
export function organizationRef(): JsonLd {
    const site = getSiteUrl();
    return {"@type": "Organization", "@id": `${site}/#organization`, name: "AnimalDex", url: `${site}/`};
}

/**
 * The app as one entity: MobileApplication is a SoftwareApplication, so one
 * node says both. Free to download (in-app purchases exist; no price is claimed
 * beyond the free download).
 */
export function animalDexAppJsonLd(input: {description: string; image?: string; featureList?: string[]; inLanguage?: string}): JsonLd {
    const site = getSiteUrl();
    return {
        "@context": CONTEXT,
        "@type": "MobileApplication",
        "@id": `${site}/#app`,
        name: "AnimalDex",
        description: input.description,
        url: `${site}/`,
        operatingSystem: "iOS, Android",
        // Google's SoftwareApplication list spells it "EducationalApplication"; "EducationApplication" is not on it.
        applicationCategory: "EducationalApplication",
        installUrl: [appStoreUrl, googlePlayUrl],
        downloadUrl: [appStoreUrl, googlePlayUrl],
        ...(input.image ? {image: getAbsoluteAssetUrl(input.image)} : {}),
        ...(input.inLanguage ? {inLanguage: input.inLanguage} : {}),
        ...(input.featureList?.length ? {featureList: input.featureList} : {}),
        offers: {"@type": "Offer", price: "0", priceCurrency: "USD"},
        publisher: organizationRef()
    };
}

/**
 * `author` and `publisher` for an Article: the organisation by @id with its URL,
 * and the publisher with its logo (Google's Article guidance recommends both;
 * 350 of 1,053 sampled live pages had an author with no url, Nov 2026).
 */
export function articleAuthorship(): {author: JsonLd; publisher: JsonLd} {
    return {author: organizationRef(), publisher: {...organizationRef(), logo: brandLogoUrl()}};
}

/**
 * A page's generated share card (1200×630) as an absolute URL for JSON-LD
 * `image` / `thumbnailUrl`. robots.txt allows /api/og/; every other /api path
 * (the species artwork redirect among them) is disallowed, so Google cannot
 * fetch an image named there.
 */
export function ogCardImageUrl(kind: string, ...slug: string[]): string {
    return getAbsoluteAssetUrl(ogImagePath(kind, ...slug));
}

export type BreadcrumbItem = {name: string; path: string};

/** Where a page sits: Home first, then each level, the page itself last. Paths are locale-free. */
export function breadcrumbJsonLd(locale: string, items: BreadcrumbItem[]): JsonLd {
    return {
        "@context": CONTEXT,
        "@type": "BreadcrumbList",
        itemListElement: items.map((item, index) => ({
            "@type": "ListItem",
            position: index + 1,
            name: item.name,
            item: getAbsoluteUrl(locale, item.path)
        }))
    };
}

/**
 * A page's own links as the site's navigation (schema.org SiteNavigationElement in an ItemList): the internal
 * links a result's sitelinks can come from. Paths are locale-free.
 */
export function siteNavigationJsonLd(locale: string, items: BreadcrumbItem[]): JsonLd {
    return {
        "@context": CONTEXT,
        "@type": "ItemList",
        itemListElement: items.map((item, index) => ({
            "@type": "SiteNavigationElement",
            position: index + 1,
            name: item.name,
            url: getAbsoluteUrl(locale, item.path)
        }))
    };
}

/** A node, or a reference to one elsewhere in the same data. */
export type JsonLdValue = JsonLd | {"@id": string};

export type WebPageInput = {
    locale: string;
    path: string;
    name: string;
    description: string;
    image?: string;
    dateModified?: string;
    /** "WebPage" (default), "AboutPage" or "CollectionPage". */
    type?: "WebPage" | "AboutPage" | "CollectionPage";
    about?: JsonLdValue | JsonLdValue[];
    mainEntity?: JsonLdValue;
    /** The page's BreadcrumbList and its main picture (an ImageObject), as nodes or as references into the page's graph. */
    breadcrumb?: JsonLdValue;
    primaryImageOfPage?: JsonLdValue;
};

export function webPageJsonLd(input: WebPageInput): JsonLd {
    const url = getAbsoluteUrl(input.locale, input.path);
    return {
        "@context": CONTEXT,
        "@type": input.type ?? "WebPage",
        "@id": `${url}#webpage`,
        name: input.name,
        description: input.description,
        url,
        inLanguage: input.locale,
        isPartOf: {"@type": "WebSite", "@id": `${getSiteUrl()}/#website`, name: "AnimalDex", url: `${getSiteUrl()}/`},
        publisher: organizationRef(),
        ...(input.image ? {image: getAbsoluteAssetUrl(input.image)} : {}),
        ...(input.dateModified ? {dateModified: input.dateModified} : {}),
        ...(input.about ? {about: input.about} : {}),
        ...(input.mainEntity ? {mainEntity: input.mainEntity} : {}),
        ...(input.breadcrumb ? {breadcrumb: input.breadcrumb} : {}),
        ...(input.primaryImageOfPage ? {primaryImageOfPage: input.primaryImageOfPage} : {})
    };
}

/**
 * A species as a schema.org Taxon: its scientific name, its common name as an
 * alternate, the rank "species" only for a binomial, and what it belongs to: a
 * species to its genus (the binomial's first word), a subspecies to its species.
 * Null when there is no usable scientific name: the page then claims no taxon
 * at all. `sameAs` is the same animal elsewhere (its GBIF page).
 */
export function speciesTaxonJsonLd(input: {scientificName: string | null | undefined; commonName: string; url?: string; sameAs?: string | null}): JsonLd | null {
    const scientific = (input.scientificName ?? "").replace(/\s+/g, " ").trim();
    // "Genus species" or "Genus species subspecies", Latin letters only: anything else is not claimed as a binomial.
    const match = scientific.match(/^([A-Z][a-z]+) ([a-z][a-z-]+)( [a-z][a-z-]+)?$/);
    if (!match) return null;
    const genus = {"@type": "Taxon", name: match[1], taxonRank: "genus"};
    const [rank, parentTaxon] = match[3]
        ? ["subspecies", {"@type": "Taxon", name: `${match[1]} ${match[2]}`, taxonRank: "species", parentTaxon: genus}]
        : ["species", genus];
    return {
        "@context": CONTEXT,
        "@type": "Taxon",
        name: scientific,
        alternateName: input.commonName,
        taxonRank: rank,
        parentTaxon,
        ...(input.url ? {url: input.url} : {}),
        ...(input.sameAs ? {sameAs: input.sameAs} : {})
    };
}

/**
 * The Ark as schema.org says it (S1's D5): a free interactive simulation in the
 * browser (WebApplication), part of the app, about ecology topics. Never a
 * video game, and no population figures.
 */
export function arkJsonLd(input: {locale: string; name: string; description: string; image: string; /** Another name it goes by ("The Ark"). */ alternateName?: string}): JsonLd {
    const url = getAbsoluteUrl(input.locale, "/ark");
    const site = getSiteUrl();
    return {
        "@context": CONTEXT,
        "@type": "WebApplication",
        "@id": `${getAbsoluteUrl("en", "/ark")}#ark`,
        name: input.name,
        ...(input.alternateName && input.alternateName !== input.name ? {alternateName: input.alternateName} : {}),
        url,
        description: input.description,
        inLanguage: input.locale,
        applicationCategory: "EducationalApplication",
        operatingSystem: "Any (web browser)",
        browserRequirements: "Requires a browser with WebGL",
        isAccessibleForFree: true,
        image: getAbsoluteAssetUrl(input.image),
        offers: {"@type": "Offer", price: "0", priceCurrency: "USD"},
        about: ARK_TOPICS.map((name) => ({"@type": "Thing", name})),
        publisher: organizationRef(),
        isPartOf: {"@type": "MobileApplication", "@id": `${site}/#app`, name: "AnimalDex", url: `${site}/`}
    };
}

/** A season of "Last one standing" as schema.org says it: online, free, with its start and its end. Never who takes part. */
export function arkSeasonJsonLd(input: {locale: string; name: string; description: string; image: string; startsAt: number; endsAt: number}): JsonLd {
    const url = getAbsoluteUrl(input.locale, "/ark");
    return {
        "@context": CONTEXT,
        "@type": "Event",
        "@id": `${url}#season`,
        name: input.name,
        description: input.description,
        startDate: new Date(input.startsAt).toISOString(),
        endDate: new Date(input.endsAt).toISOString(),
        eventStatus: "https://schema.org/EventScheduled",
        eventAttendanceMode: "https://schema.org/OnlineEventAttendanceMode",
        location: {"@type": "VirtualLocation", url},
        image: getAbsoluteAssetUrl(input.image),
        isAccessibleForFree: true,
        inLanguage: input.locale,
        organizer: organizationRef()
    };
}

/** /talk as schema.org says it: a free chat in the browser with animals, each from its own field guide; part of the app. */
export function talkJsonLd(input: {locale: string; name: string; description: string; image: string}): JsonLd {
    const site = getSiteUrl();
    return {
        "@context": CONTEXT,
        "@type": "WebApplication",
        "@id": `${getAbsoluteUrl("en", "/talk")}#talk`,
        name: input.name,
        url: getAbsoluteUrl(input.locale, "/talk"),
        description: input.description,
        inLanguage: input.locale,
        applicationCategory: "EducationalApplication",
        operatingSystem: "Any (web browser)",
        isAccessibleForFree: true,
        image: getAbsoluteAssetUrl(input.image),
        offers: {"@type": "Offer", price: "0", priceCurrency: "USD"},
        publisher: organizationRef(),
        isPartOf: {"@type": "MobileApplication", "@id": `${site}/#app`, name: "AnimalDex", url: `${site}/`}
    };
}

/** What the Ark is about, for search: said as topics, never as claims. */
export const ARK_TOPICS = ["Animal simulation", "Ecosystem simulation", "Food chain", "Animal behaviour", "Wildlife", "Population dynamics"];

/**
 * The home page's structured data (S1's audit: one app entity, no invalid
 * SearchAction, the world positioning): the organisation, the website and the
 * app. `words` are the page's own (`meta.*`), in its locale.
 */
export function homeJsonLd(input: {locale: string; name: string; description: string; image: string; featureList: string[]; /** The app's own description when it differs from the site's (`home.intro`). */ appDescription?: string}): JsonLd[] {
    const site = getSiteUrl();
    return [
        organizationJsonLd(),
        {
            "@context": CONTEXT,
            "@type": "WebSite",
            "@id": `${site}/#website`,
            name: "AnimalDex",
            url: `${site}/`,
            description: input.description,
            inLanguage: input.locale,
            image: getAbsoluteAssetUrl(input.image),
            publisher: organizationRef()
        },
        animalDexAppJsonLd({description: input.appDescription || input.description, image: input.image, featureList: input.featureList, inLanguage: input.locale})
    ];
}

/** One or more JSON-LD objects, or a graph, as the text of a script tag (`<` escaped, so no string can close the tag). */
export function jsonLdHtml(data: JsonLd | JsonLd[] | JsonLdGraph): string {
    return JSON.stringify(data).replace(/</g, "\\u003c");
}

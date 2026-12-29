/**
 * What a location guide says about itself in schema.org words: the place, the article about it, its animals, its
 * questions and where it stands in the site. Pure functions, joined by `@id`, so that a reader of the data finds the
 * place from the article and the animals from the place.
 *
 * Safe for the browser: the two long lists (animals, questions) are written by the components that draw them, from the
 * same props, so the page does not carry them twice.
 */
import {unpackAnimals} from "@/lib/location-animal-list";
import type {JsonLd} from "@/lib/seo/structured-data";

const CONTEXT = "https://schema.org";

/** The most animals one guide's ItemList names. */
export const ANIMAL_ITEM_LIST_MAX = 50;

/** The `@id` of a place, from the English address of its guide: one place, whatever language the guide is read in. */
export const placeNodeId = (englishUrl: string) => `${englishUrl}#place`;

/**
 * Regions drawn by nature or by habit rather than by a government: "the Sahara Desert", "the Alps", "New England".
 * Provinces and states are what is left.
 */
const NATURAL_REGION = new RegExp(`\\b(?:${[
    "deserts?|sahara|forest|rainforest|outback|plains|plateau|triangle",
    "sea|ocean|gulf|bay|coast|riviera|reef|banks|peninsula|pen\u00ednsula|wadden",
    "mountains?|mount|alps|andes|himalayas|pyrenees|ghats|machu|monteverde|arenal",
    "delta|river|nile|danube|valley|lakes?|falls|pantanal|camargue|sundarbans",
    "arctic|antarctica|lapland|siberia|kamchatka|patagonia|borneo|visayas|scandinavia|caribbean",
    "cape cod|new england|central america|pacific northwest"
].join("|")})\\b`, "i");

/** schema.org's word for the kind of place. */
export function placeSchemaType(page: {regionType: string; name: string}): string {
    switch (page.regionType) {
        case "country": return "Country";
        case "city": return "City";
        case "park": return "Park";
        case "zoo": return "Zoo";
        // An island or a safari area is a place people travel to, whoever governs it.
        case "island":
        case "safari": return "TouristDestination";
        default: return NATURAL_REGION.test(page.name) ? "TouristDestination" : "AdministrativeArea";
    }
}

const LICENCE_URLS: Record<string, string> = {
    "CC0": "https://creativecommons.org/publicdomain/zero/1.0/",
    "Public domain": "https://creativecommons.org/publicdomain/mark/1.0/"
};

export type PhotoCredit = {author: string; licence: string; via: string; licenceUrl?: string};

/**
 * "… Photo: mckaysavage, CC BY 2.0, via Wikimedia Commons." (or "via iNaturalist.") → who took it, under which licence
 * and where it was shared; null when the caption does not say.
 */
export function photoCredit(caption: string | undefined): PhotoCredit | null {
    const match = caption?.match(/Photo: (.+), ([^,]+), via (Wikimedia Commons|iNaturalist)\.?$/);
    if (!match) return null;
    const [, author, licence, via] = match;
    const creative = licence.match(/^CC (BY(?:-SA|-ND|-NC)*) (\d\.\d)$/);
    const licenceUrl = creative
        ? `https://creativecommons.org/licenses/${creative[1].toLowerCase()}/${creative[2]}/`
        : LICENCE_URLS[licence];
    return {author, licence, via, ...(licenceUrl ? {licenceUrl} : {})};
}

export type LocationPhoto = {
    src: string;
    alt: string;
    width: number;
    height: number;
    caption?: string;
    /** The photo's page on Wikimedia Commons. */
    commons?: string;
    /** The photo's page anywhere else: an iNaturalist observation. */
    source?: string;
};

/** The guide's photo with its credit. Null for the drawing a page shows while it has no photo. */
export function locationPhotoSchema(photo: LocationPhoto, absolute: (path: string) => string): JsonLd | null {
    if (/\/placeholders\//.test(photo.src)) return null;
    const credit = photoCredit(photo.caption);
    const origin = photo.commons ?? photo.source;
    return {
        "@type": "ImageObject",
        url: absolute(photo.src),
        contentUrl: absolute(photo.src),
        width: photo.width,
        height: photo.height,
        caption: photo.alt,
        ...(credit ? {
            creditText: `${credit.author}, ${credit.licence}, via ${credit.via}`,
            creator: {"@type": "Person", name: credit.author},
            copyrightNotice: `${credit.author}, ${credit.licence}`,
            ...(credit.licenceUrl ? {license: credit.licenceUrl} : {}),
            ...(origin ? {acquireLicensePage: origin} : {})
        } : {})
    };
}

/** A mention of a node that is written out elsewhere on the page. */
const node = (type: string, id: string): JsonLd => ({"@type": type, "@id": id});

export type PlaceAround = {name: string; regionType: string; englishUrl: string; url: string};

export type GuideSchemaInput = {
    page: {
        name: string;
        regionType: string;
        title: string;
        description: string;
        publishedAt: string;
        updatedAt?: string;
        keywords: string[];
    };
    locale: string;
    pageUrl: string;
    /** The English address of the same guide. */
    englishUrl: string;
    coordinate?: {lat: number; lng: number} | null;
    /** The places around it, the nearest first: a park's island, then its country. */
    around: PlaceAround[];
    /** Two letters; undefined for a region across borders. */
    countryCode?: string;
    /** `locationPhotoSchema`, or null. */
    photo: JsonLd | null;
    /** The picture for the article when there is no photo. */
    fallbackImage: string;
    authorship: {author: JsonLd; publisher: JsonLd};
    crumbs: {name: string; url: string}[];
};

/** The place, the article about it and where the page stands. The animals and the questions follow in their own scripts. */
export function guideSchemas(input: GuideSchemaInput): JsonLd[] {
    const {page, locale, pageUrl, englishUrl, coordinate, around, countryCode, photo} = input;
    const placeId = placeNodeId(englishUrl);
    const placeType = placeSchemaType(page);
    const containedIn = around.reduceRight<JsonLd | null>((outer, place) => ({
        ...node(placeSchemaType(place), placeNodeId(place.englishUrl)),
        name: place.name,
        url: place.url,
        ...(outer ? {containedInPlace: outer} : {})
    }), null);
    return [
        {
            "@context": CONTEXT,
            ...node(placeType, placeId),
            name: page.name,
            description: page.description,
            url: pageUrl,
            ...(coordinate ? {geo: {"@type": "GeoCoordinates", latitude: coordinate.lat, longitude: coordinate.lng}} : {}),
            ...(countryCode && page.regionType !== "country" ? {address: {"@type": "PostalAddress", addressCountry: countryCode}} : {}),
            ...(containedIn ? {containedInPlace: containedIn} : {}),
            ...(photo ? {photo} : {}),
            subjectOf: node("Article", `${pageUrl}#article`)
        },
        {
            "@context": CONTEXT,
            ...node("Article", `${pageUrl}#article`),
            headline: page.title,
            description: page.description,
            datePublished: page.publishedAt,
            dateModified: page.updatedAt || page.publishedAt,
            inLanguage: locale,
            url: pageUrl,
            mainEntityOfPage: pageUrl,
            image: photo && typeof photo.url === "string" ? photo.url : input.fallbackImage,
            keywords: page.keywords.join(", "),
            about: node(placeType, placeId),
            mentions: node("ItemList", `${pageUrl}#animals`),
            ...input.authorship
        },
        {
            "@context": CONTEXT,
            ...node("BreadcrumbList", `${pageUrl}#breadcrumbs`),
            itemListElement: input.crumbs.map((crumb, index) => ({"@type": "ListItem", position: index + 1, name: crumb.name, item: crumb.url}))
        }
    ];
}

/** The animals of a guide: the ones it sends you to look for, then the most often recorded, fifty at most. */
export function animalsForItemList<Animal extends {slug: string}>(chosen: Animal[], recorded: Animal[], limit = ANIMAL_ITEM_LIST_MAX): Animal[] {
    const seen = new Set<string>();
    return [...chosen, ...recorded].filter(({slug}) => !seen.has(slug) && seen.add(slug)).slice(0, limit);
}

/** The ItemList from the packed names. Species pages are in English only, so the addresses are the same in every language. */
export function animalItemListSchema({pageUrl, siteUrl, name, packed, total = 0}: {pageUrl: string; siteUrl: string; name: string; packed: string; total?: number}): JsonLd {
    const animals = unpackAnimals(packed);
    return {
        "@context": CONTEXT,
        ...node("ItemList", `${pageUrl}#animals`),
        name,
        numberOfItems: Math.max(total, animals.length),
        itemListElement: animals.map((animal, index) => ({
            "@type": "ListItem",
            position: index + 1,
            name: animal.name,
            url: `${siteUrl}/animals/${animal.slug}`
        }))
    };
}

/** The questions, about the place and with the page's breadcrumbs. */
export function faqPageSchema({pageUrl, locale, place, items}: {pageUrl: string; locale: string; place: [type: string, id: string]; items: [question: string, answer: string][]}): JsonLd {
    return {
        "@context": CONTEXT,
        ...node("FAQPage", `${pageUrl}#faq`),
        url: pageUrl,
        inLanguage: locale,
        about: node(...place),
        breadcrumb: node("BreadcrumbList", `${pageUrl}#breadcrumbs`),
        mainEntity: items.map(([question, answer]) => ({
            "@type": "Question",
            name: question,
            acceptedAnswer: {"@type": "Answer", text: answer}
        }))
    };
}

/**
 * As the text of a script tag (`<` escaped, so that no string can close the tag). The same as `jsonLdHtml`, whose file
 * would bring the store links and share cards into the browser.
 */
export function schemaScript(data: JsonLd | JsonLd[]): string {
    return JSON.stringify(data).replace(/</g, "\\u003c");
}

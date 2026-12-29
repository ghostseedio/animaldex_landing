/**
 * The structured data of an animal's page as one connected graph: the page, the article on it, the animal, its picture,
 * the way back to the hub, the questions it answers and its videos.
 *
 * Every node has a stable name (`<page>#animal`, `<page>#faq`…), so another page can point at the animal and a reader can
 * follow the lines between them. Facts such as diet and lifespan are given as questions with answers: schema.org has no
 * property for them on a Taxon (`additionalProperty` belongs to products, offers and places).
 */
import {getAbsoluteUrl} from "@/lib/site";
import {
    articleAuthorship,
    breadcrumbJsonLd,
    jsonLdGraph,
    speciesTaxonJsonLd,
    webPageJsonLd,
    type JsonLd,
    type JsonLdGraph
} from "@/lib/seo/structured-data";

/**
 * What the page is about. Only "species" (a species or subspecies) may claim a scientific rank: a breed, a family of
 * animals and a rock that looks like an elephant carry a scientific name too, but are not that species.
 */
export type SpeciesPageSubject = "species" | "place" | "other";

export type SpeciesGraphInput = {
    locale: string;
    /** "/animals/lion" */
    path: string;
    name: string;
    /** Null when the name does not belong to what the page is about (a breed has its species' name, not one of its own). */
    scientificName: string | null;
    subject: SpeciesPageSubject;
    /** A place: where it stands. */
    address?: string | null;
    /** The same animal at GBIF. */
    gbifUrl?: string | null;
    /** The title and description the page has in search results. */
    title: string;
    description: string;
    headline: string;
    /** What the animal is, as the page says it. Null when nothing is written yet: a placeholder describes no animal. */
    summary: string | null;
    /** Absolute addresses: the share card first, then the animal's own artwork when it has one. */
    image: string[];
    imageCaption: string;
    publishedAt: string;
    modifiedAt: string;
    sections: string[];
    keywords?: string[];
    faq: readonly {question: string; answer: string}[];
    videos: JsonLd[];
};

/** The name of a node of an animal's page, for data on any page that wants to point at it. */
export function speciesNodeId(pageUrl: string, node: "webpage" | "article" | "animal" | "image" | "breadcrumb" | "faq"): string {
    return `${pageUrl}#${node}`;
}

function animalNode(input: SpeciesGraphInput, pageUrl: string): JsonLd {
    if (input.subject === "species") {
        const taxon = speciesTaxonJsonLd({scientificName: input.scientificName, commonName: input.name, url: pageUrl, sameAs: input.gbifUrl});
        if (taxon) return taxon;
    }
    if (input.subject === "place") {
        return {"@type": "Place", name: input.name, url: pageUrl, ...(input.address ? {address: input.address} : {})};
    }
    return {"@type": "Thing", name: input.name, url: pageUrl, ...(input.scientificName ? {alternateName: input.scientificName} : {})};
}

export function buildSpeciesGraph(input: SpeciesGraphInput): JsonLdGraph {
    const pageUrl = getAbsoluteUrl(input.locale, input.path);
    const named = (node: Parameters<typeof speciesNodeId>[1]) => ({"@id": speciesNodeId(pageUrl, node)});
    const authorship = articleAuthorship();
    const [shareCard, artwork] = input.image;

    return jsonLdGraph([
        {
            ...webPageJsonLd({
                locale: input.locale,
                path: input.path,
                name: input.title,
                description: input.description,
                dateModified: input.modifiedAt,
                about: named("animal"),
                breadcrumb: named("breadcrumb"),
                primaryImageOfPage: named("image")
            }),
            publisher: {"@id": String(authorship.publisher["@id"])}
        },
        {
            "@type": "Article",
            ...named("article"),
            headline: input.headline,
            description: input.summary ?? input.description,
            datePublished: input.publishedAt,
            dateModified: input.modifiedAt,
            image: input.image,
            ...authorship,
            mainEntityOfPage: named("webpage"),
            about: named("animal"),
            articleSection: input.sections,
            ...(input.keywords?.length ? {keywords: input.keywords} : {}),
            inLanguage: input.locale
        },
        {...animalNode(input, pageUrl), ...named("animal"), ...(input.summary ? {description: input.summary} : {}), image: named("image")},
        {
            "@type": "ImageObject",
            ...named("image"),
            contentUrl: artwork ?? shareCard,
            caption: input.imageCaption,
            // The share card's size is ours to set; the artwork's differs from file to file.
            ...(artwork ? {} : {width: 1200, height: 630})
        },
        {
            ...breadcrumbJsonLd(input.locale, [
                {name: "Home", path: "/"},
                {name: "Animals", path: "/animals"},
                {name: input.name, path: input.path}
            ]),
            ...named("breadcrumb")
        },
        ...(input.faq.length > 0 ? [{
            "@type": "FAQPage",
            ...named("faq"),
            isPartOf: named("webpage"),
            mainEntity: input.faq.map(({question, answer}) => ({
                "@type": "Question",
                name: question,
                acceptedAnswer: {"@type": "Answer", text: answer}
            }))
        }] : []),
        ...input.videos.map((video) => ({
            ...video,
            isPartOf: named("webpage"),
            about: named("animal"),
            publisher: {"@id": String(authorship.publisher["@id"])}
        }))
    ]);
}

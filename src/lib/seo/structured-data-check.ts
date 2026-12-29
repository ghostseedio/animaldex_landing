/**
 * A local schema check for the JSON-LD the site writes (SEO lane S3): no
 * network, no Google. For each type it knows, every property must be one
 * schema.org defines for that type (inherited ones included), the required
 * ones must be there, URLs must be absolute, BreadcrumbList positions must
 * run 1, 2, 3…, and nothing may be null, undefined or empty. In a graph
 * (`@graph`) every `{"@id": …}` must name a node of the same data.
 *
 * The property lists are the schema.org definitions (v28) cut to what the site
 * uses; a type it does not know is reported, so a new type gets checked
 * before it ships.
 */

type Spec = {
    props: string[];
    required?: string[];
    urls?: string[];
    /** Properties that take only these types, where the site once got it wrong. */
    kinds?: Record<string, string[]>;
};

const THING = ["@context", "@type", "@id", "name", "alternateName", "description", "url", "image", "sameAs", "identifier", "mainEntityOfPage", "subjectOf", "additionalType", "disambiguatingDescription", "potentialAction"];
const CREATIVE_WORK = [...THING, "about", "author", "publisher", "inLanguage", "isPartOf", "hasPart", "dateModified", "datePublished", "headline", "alternativeHeadline", "keywords", "mainEntity", "isAccessibleForFree", "offers", "genre", "audience", "license", "text", "thumbnailUrl", "mentions", "isFamilyFriendly", "creator", "copyrightHolder", "dateCreated", "citation", "isBasedOn", "comment", "commentCount", "position", "version", "encodingFormat", "spatialCoverage", "temporalCoverage", "creditText", "copyrightNotice", "copyrightYear", "acquireLicensePage", "usageInfo"];
const ARTICLE = [...CREATIVE_WORK, "articleSection", "articleBody", "wordCount", "speakable"];
const WEB_PAGE = [...CREATIVE_WORK, "breadcrumb", "primaryImageOfPage", "lastReviewed", "significantLink", "relatedLink"];
const PLACE = [...THING, "address", "geo", "containedInPlace", "containsPlace", "photo", "hasMap", "latitude", "longitude", "additionalProperty", "isAccessibleForFree", "publicAccess", "keywords", "openingHoursSpecification"];
const PLACE_SPEC: Spec = {props: PLACE, required: ["name"], urls: ["url", "image", "sameAs"]};
const SOFTWARE_APP = [...CREATIVE_WORK, "applicationCategory", "applicationSubCategory", "operatingSystem", "installUrl", "downloadUrl", "featureList", "screenshot", "softwareVersion", "aggregateRating", "review"];

export const STRUCTURED_DATA_SPECS: Record<string, Spec> = {
    // `url` is recommended, not required: a publisher named inline ({name: "AnimalDex"}) is valid.
    Organization: {props: [...THING, "logo", "email", "contactPoint", "founder", "foundingDate", "legalName", "address", "slogan"], required: ["name"], urls: ["url", "logo", "sameAs"]},
    Person: {props: [...THING, "givenName", "familyName", "jobTitle", "affiliation"], required: ["name"], urls: ["url", "image"]},
    CreativeWork: {props: CREATIVE_WORK, required: ["name"], urls: ["url", "image"]},
    Article: {props: ARTICLE, required: ["headline"], urls: ["url", "image", "mainEntityOfPage"]},
    SocialMediaPosting: {props: [...ARTICLE, "sharedContent"], required: ["headline"], urls: ["url", "image"]},
    BlogPosting: {props: [...ARTICLE, "sharedContent"], required: ["headline"], urls: ["url", "image", "mainEntityOfPage", "isBasedOn"]},
    Blog: {props: [...CREATIVE_WORK, "blogPost"], required: ["name", "url"], urls: ["url", "image"]},
    Comment: {props: [...CREATIVE_WORK, "parentItem", "upvoteCount", "downvoteCount"], required: ["text"]},
    FAQPage: {props: WEB_PAGE, required: ["mainEntity"]},
    Question: {props: [...CREATIVE_WORK, "acceptedAnswer", "suggestedAnswer", "answerCount"], required: ["name", "acceptedAnswer"]},
    Answer: {props: [...CREATIVE_WORK], required: ["text"]},
    ImageObject: {props: [...CREATIVE_WORK, "contentUrl", "width", "height", "caption", "uploadDate", "representativeOfPage"], urls: ["url", "contentUrl", "license", "acquireLicensePage"]},
    VideoObject: {props: [...CREATIVE_WORK, "contentUrl", "embedUrl", "duration", "uploadDate", "width", "height", "caption", "transcript"], required: ["name", "thumbnailUrl", "uploadDate"], urls: ["url", "contentUrl", "embedUrl", "thumbnailUrl"]},
    // Google shows a dataset only with a name and a description.
    Dataset: {props: [...CREATIVE_WORK, "distribution", "variableMeasured", "measurementTechnique", "measurementMethod", "includedInDataCatalog"], required: ["name", "description"], urls: ["url", "license"]},
    DataDownload: {props: [...CREATIVE_WORK, "contentUrl", "contentSize", "uploadDate"], required: ["contentUrl"], urls: ["url", "contentUrl"]},
    HowTo: {props: [...CREATIVE_WORK, "step", "tool", "supply", "totalTime", "estimatedCost", "yield"], required: ["name", "step"], urls: ["url", "image"]},
    HowToStep: {props: [...CREATIVE_WORK, "itemListElement", "item"], required: ["text"], urls: ["url", "image"]},
    ProfilePage: {props: WEB_PAGE, required: ["mainEntity"]},
    ContactPage: {props: WEB_PAGE, required: ["name", "url"], urls: ["url", "image"]},
    PropertyValue: {props: [...THING, "value", "propertyID", "unitText"], required: ["name"]},
    WebSite: {props: [...CREATIVE_WORK], required: ["name", "url"], urls: ["url"]},
    WebPage: {props: WEB_PAGE, required: ["name", "url"], urls: ["url", "image"]},
    AboutPage: {props: WEB_PAGE, required: ["name", "url"], urls: ["url", "image"]},
    CollectionPage: {props: WEB_PAGE, required: ["name", "url"], urls: ["url", "image"]},
    MobileApplication: {props: [...SOFTWARE_APP, "carrierRequirements"], required: ["name", "operatingSystem", "applicationCategory", "offers"], urls: ["url", "installUrl", "downloadUrl", "image"]},
    SoftwareApplication: {props: SOFTWARE_APP, required: ["name", "operatingSystem", "applicationCategory", "offers"], urls: ["url", "installUrl", "downloadUrl", "image"]},
    VideoGame: {props: [...SOFTWARE_APP, "gamePlatform", "playMode", "numberOfPlayers", "gameItem"], required: ["name", "url"], urls: ["url", "image"]},
    WebApplication: {props: [...SOFTWARE_APP, "browserRequirements"], required: ["name", "url", "applicationCategory", "offers"], urls: ["url", "image"]},
    Offer: {props: [...THING, "price", "priceCurrency", "availability", "category", "priceValidUntil", "seller", "itemCondition"], required: ["price", "priceCurrency"], urls: ["url", "availability"]},
    Product: {props: [...THING, "brand", "category", "offers", "sku", "color", "size", "material", "review", "aggregateRating", "additionalProperty"], required: ["name", "offers"], urls: ["url", "image"], kinds: {brand: ["Brand", "Organization"]}},
    Brand: {props: [...THING, "logo", "slogan"], required: ["name"], urls: ["url", "logo"]},
    ContactPoint: {props: [...THING, "contactType", "email", "telephone", "areaServed", "availableLanguage"], required: ["contactType"]},
    PostalAddress: {props: [...THING, "addressCountry", "addressLocality", "addressRegion", "postalCode", "streetAddress"]},
    BreadcrumbList: {props: [...THING, "itemListElement", "numberOfItems", "itemListOrder"], required: ["itemListElement"]},
    // A page with thousands of entries may say how many there are without repeating them (checked below).
    ItemList: {props: [...THING, "itemListElement", "numberOfItems", "itemListOrder"]},
    // A page's own links as navigation (WebPageElement: a CreativeWork; `position` is CreativeWork's).
    SiteNavigationElement: {props: [...CREATIVE_WORK, "position", "cssSelector", "xpath"], required: ["name", "url"], urls: ["url"]},
    ListItem: {props: [...THING, "position", "item", "nextItem", "previousItem"], required: ["position"], urls: ["item"]},
    // No `additionalProperty` here: schema.org has it on products, offers and places, not on a Taxon (checked 2026-12).
    Taxon: {props: [...THING, "taxonRank", "parentTaxon", "childTaxon", "hasDefinedTerm"], required: ["name"], urls: ["url", "sameAs"]},
    Thing: {props: THING, required: ["name"]},
    Place: PLACE_SPEC,
    AdministrativeArea: PLACE_SPEC,
    Country: PLACE_SPEC,
    City: PLACE_SPEC,
    Park: PLACE_SPEC,
    Zoo: PLACE_SPEC,
    TouristDestination: {...PLACE_SPEC, props: [...PLACE, "touristType", "includesAttraction"]},
    GeoCoordinates: {props: [...THING, "latitude", "longitude", "elevation", "address", "addressCountry", "postalCode"], required: ["latitude", "longitude"]}
};

/**
 * The `applicationCategory` values Google's software app rich result accepts
 * (developers.google.com/search/docs/appearance/structured-data/software-app).
 * The home page said "EducationApplication", which is not one (SEO pass, 2026-11-21).
 */
export const GOOGLE_APPLICATION_CATEGORIES = [
    "GameApplication", "SocialNetworkingApplication", "TravelApplication", "ShoppingApplication", "SportsApplication",
    "LifestyleApplication", "BusinessApplication", "DesignApplication", "DeveloperApplication", "DriverApplication",
    "EducationalApplication", "HealthApplication", "FinanceApplication", "SecurityApplication", "BrowserApplication",
    "CommunicationApplication", "DesktopEnhancementApplication", "EntertainmentApplication", "MultimediaApplication",
    "HomeApplication", "UtilitiesApplication", "ReferenceApplication"
];

export type JsonLdIssue = {path: string; message: string};

function isAbsoluteUrl(value: unknown): boolean {
    return typeof value === "string" && /^https?:\/\/[^\s/]+[^\s]*$/.test(value);
}

function typesOf(node: Record<string, unknown>): string[] {
    const type = node["@type"];
    return Array.isArray(type) ? type.map(String) : typeof type === "string" ? [type] : [];
}

/** Where a node stands: a block of its own, a node of a graph (the context is said around it), or inside another node. */
type Position = "block" | "graph" | "nested";

function isBareReference(record: Record<string, unknown>): boolean {
    return typeof record["@id"] === "string" && Object.keys(record).length === 1;
}

function checkNode(node: unknown, path: string, issues: JsonLdIssue[], position: Position) {
    if (node === null || node === undefined) {
        issues.push({path, message: "null or undefined value"});
        return;
    }
    if (Array.isArray(node)) {
        if (!node.length) issues.push({path, message: "empty array"});
        node.forEach((item, index) => checkNode(item, `${path}[${index}]`, issues, position));
        return;
    }
    if (typeof node === "string") {
        if (!node.trim()) issues.push({path, message: "empty string"});
        return;
    }
    if (typeof node !== "object") return;
    const record = node as Record<string, unknown>;
    if (position === "block" && record["@context"] !== "https://schema.org") issues.push({path, message: "@context must be https://schema.org"});
    if (position === "block" && "@graph" in record) {
        checkNode(record["@graph"], `${path}.@graph`, issues, "graph");
        return;
    }
    if (position === "nested" && isBareReference(record)) return;
    const types = typesOf(record);
    if (!types.length) {
        issues.push({path, message: "no @type"});
        return;
    }
    for (const type of types) {
        const spec = STRUCTURED_DATA_SPECS[type];
        if (!spec) {
            issues.push({path, message: `type ${type} is not in the local schema check`});
            continue;
        }
        for (const key of Object.keys(record)) {
            if (!spec.props.includes(key)) issues.push({path: `${path}.${key}`, message: `${type} has no property ${key}`});
        }
        // A nested node with an @id is a reference to the full node elsewhere: no required properties.
        const reference = position === "nested" && typeof record["@id"] === "string";
        for (const key of reference ? [] : spec.required ?? []) {
            if (!(key in record)) issues.push({path, message: `${type} is missing ${key}`});
        }
        for (const key of spec.urls ?? []) {
            if (!(key in record)) continue;
            const value = record[key];
            const values = Array.isArray(value) ? value : [value];
            for (const item of values) {
                if (typeof item === "string" && !isAbsoluteUrl(item)) issues.push({path: `${path}.${key}`, message: `not an absolute URL: ${item}`});
            }
        }
        if (type === "BreadcrumbList" || type === "ItemList") {
            const items = Array.isArray(record.itemListElement) ? record.itemListElement as Array<Record<string, unknown>> : [];
            items.forEach((item, index) => {
                if (item && typeof item === "object" && item.position !== index + 1) {
                    issues.push({path: `${path}.itemListElement[${index}]`, message: `position ${String(item.position)}, expected ${index + 1}`});
                }
            });
            if (type === "BreadcrumbList" && !reference && items.length < 2) issues.push({path, message: "a breadcrumb needs at least two levels"});
        }
        if (type === "ItemList" && !reference && !("itemListElement" in record) && !("numberOfItems" in record)) {
            issues.push({path, message: "ItemList is missing itemListElement"});
        }
        for (const [key, allowed] of Object.entries(spec.kinds ?? {})) {
            for (const kind of typesOf((record[key] ?? {}) as Record<string, unknown>)) {
                if (!allowed.includes(kind)) issues.push({path: `${path}.${key}`, message: `${type}.${key} takes ${allowed.join(" or ")}, not ${kind}`});
            }
        }
        if (type === "Offer" && typeof record.price !== "string" && typeof record.price !== "number") issues.push({path, message: "Offer price must be a number or string"});
        if ("applicationCategory" in record && !GOOGLE_APPLICATION_CATEGORIES.includes(String(record.applicationCategory))) {
            issues.push({path: `${path}.applicationCategory`, message: `not one of Google's application categories: ${String(record.applicationCategory)}`});
        }
    }
    for (const [key, value] of Object.entries(record)) {
        if (key === "@context" || key === "@type") continue;
        checkNode(value, `${path}.${key}`, issues, "nested");
    }
}

/** The names of all nodes that say what they are, and the places that only point at a name. */
function collectIds(node: unknown, path: string, named: Set<string>, references: {id: string; path: string}[]) {
    if (Array.isArray(node)) {
        node.forEach((item, index) => collectIds(item, `${path}[${index}]`, named, references));
        return;
    }
    if (!node || typeof node !== "object") return;
    const record = node as Record<string, unknown>;
    if (isBareReference(record)) references.push({id: String(record["@id"]), path});
    else if (typeof record["@id"] === "string") named.add(record["@id"]);
    for (const [key, value] of Object.entries(record)) collectIds(value, `${path}.${key}`, named, references);
}

/** Every problem the local check finds in one JSON-LD block (an object, a graph, or an array of blocks). */
export function checkJsonLd(data: unknown): JsonLdIssue[] {
    const issues: JsonLdIssue[] = [];
    const blocks = Array.isArray(data) ? data : [data];
    blocks.forEach((block, index) => checkNode(block, `$[${index}]`, issues, "block"));
    const named = new Set<string>();
    const references: {id: string; path: string}[] = [];
    collectIds(blocks, "$", named, references);
    for (const {id, path} of references) {
        if (!named.has(id)) issues.push({path, message: `points at ${id}, which is not in this data`});
    }
    return issues;
}

/** The JSON-LD blocks of an HTML page, parsed (a block that does not parse is reported as an issue). */
export function jsonLdBlocksOf(html: string): {blocks: unknown[]; issues: JsonLdIssue[]} {
    const blocks: unknown[] = [];
    const issues: JsonLdIssue[] = [];
    const pattern = /<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g;
    let match: RegExpExecArray | null;
    let index = 0;
    while ((match = pattern.exec(html))) {
        try {
            blocks.push(JSON.parse(match[1]));
        } catch (error) {
            issues.push({path: `script[${index}]`, message: `does not parse: ${(error as Error).message}`});
        }
        index++;
    }
    return {blocks, issues};
}

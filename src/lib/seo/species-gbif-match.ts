/**
 * When a name match at GBIF (the Global Biodiversity Information Facility) is good enough to say "our page and that page
 * are about the same animal". Used by scripts/refreshSpeciesGbif.mts, which writes src/data/species-gbif.json.
 *
 * A wrong link is worse than none, so everything unsure is left out: a match on the genus only, a doubtful name, a page
 * about a breed or a rock formation, and a name GBIF files under another species.
 */
export type GbifMatch = {
    /** The accepted taxon: what GBIF redirects a synonym to. */
    key?: number | null;
    rank?: string | null;
    /** EXACT, FUZZY or HIGHERRANK. */
    type?: string | null;
    /** ACCEPTED, SYNONYM, DOUBTFUL… */
    status?: string | null;
    /** The name GBIF matched. */
    name?: string | null;
    /** The name of the accepted taxon; only read for a synonym. */
    acceptedName?: string | null;
};

export type GbifPage = {
    scientificName: string;
    /** `databaseSource.identityKind` of the page's entry. */
    kind?: string | null;
    breed?: boolean;
};

/** Pages that are not about one species or subspecies, whatever scientific name they carry. */
const NOT_ONE_SPECIES = new Set(["legendary_species", "breed", "cross_breed", "group", "family", "genus", "generic_parent"]);

/** Whether the page is about one species or subspecies: not a breed, a whole group of animals or a rock formation. */
export function isOneSpeciesPage(page: GbifPage): boolean {
    return !page.breed && !NOT_ONE_SPECIES.has(page.kind?.toLowerCase() ?? "");
}

/**
 * The last word of a scientific name without what changes when a species moves to another genus or is spelled another
 * way: the Latin ending (cubicum, cubicus), "ii" for "i", "rh" for "r", "th" for "t".
 */
function speciesStem(name: string) {
    const last = name.trim().toLowerCase().split(/\s+/).pop() ?? "";
    return last.replace(/(ii|us|um|is|a|e|i)$/, "").replace(/rh/g, "r").replace(/th/g, "t");
}

function genusOf(name: string) {
    return name.trim().toLowerCase().split(/\s+/)[0] ?? "";
}

/** The GBIF key for a page, or null when the match is not sure. */
export function sureGbifKey(page: GbifPage, match: GbifMatch | null | undefined): number | null {
    if (!match?.key || !isOneSpeciesPage(page)) return null;
    if (match.rank !== "SPECIES" && match.rank !== "SUBSPECIES") return null;
    const synonym = Boolean(match.status?.endsWith("SYNONYM"));
    if (match.status !== "ACCEPTED" && !synonym) return null;

    // A near match counts when it is the same name in another spelling, never when it is a neighbour (rosaceus, roseus).
    const matched = match.name ?? "";
    const sameSpelling = match.type === "FUZZY"
        && genusOf(matched) === genusOf(page.scientificName)
        && speciesStem(matched) === speciesStem(page.scientificName);
    if (match.type !== "EXACT" && !sameSpelling) return null;

    if (synonym && speciesStem(match.acceptedName ?? "") !== speciesStem(matched)) return null;
    return match.key;
}

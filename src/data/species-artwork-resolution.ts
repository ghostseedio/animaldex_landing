/**
 * Slug → artwork-file resolution over a listing of the `animals` storage bucket.
 *
 * Pure: the listing comes from a live bucket call at request time
 * (species-artwork-index.ts) or from the committed snapshot
 * (species-artwork-snapshot.json) during SEO static generation, where remote
 * reads are forbidden. Both paths must agree on which file a slug gets, so the
 * matching rules live here, once.
 */

export type ArtworkIndex = {
    /** Artwork file name keyed by its slug (file name without the extension). */
    bySlug: Map<string, string>;
    /** Candidate file names keyed by each hyphen-delimited token they contain. */
    byToken: Map<string, string[]>;
    byCompact: Map<string, string>;
};

export const EMPTY_ARTWORK_INDEX: ArtworkIndex = {bySlug: new Map(), byToken: new Map(), byCompact: new Map()};

/** Letters only: "secretary-bird" and "secretarybird", "harriss-hawk" and "harris-s-hawk" meet. */
export function compactKey(value: string) {
    return value.toLowerCase().replace(/[^a-z]/g, "");
}

/**
 * Catalog slugs whose artwork file uses another spelling or name: possessives
 * the catalog drops ("Pallas's cat" → pallass-cat), single-word file names and
 * common synonyms; renamed species whose file still has the old name (three,
 * 2026-12-24); and pages under a scientific or general name whose drawing has
 * the same animal's full English name, or none of the page's "-dog" (from
 * agelenopsis-aperta on, 2026-12-29; every drawing was looked at). The pages of
 * many of these have the English name too since January 2027; the catalogue's
 * own key is still the scientific one, and a photo is asked for by it. Value is
 * the file name without ".webp".
 */
export const ARTWORK_ALIASES: Record<string, string> = {
    "pallas-cat": "pallass-cat",
    "xantus-murrelet": "guadalupe-murrelet",
    "kirk-dik-dik": "kirks-dik-dik",
    "reeves-muntjac": "reevess-muntjac",
    "common-tailorbird": "tailorbird",
    "drill-monkey": "drill",
    "striped-polecat": "zorilla",
    "domestic-pig": "pig",
    "echinaster-sepositus": "sea-star",
    "mediterranean-red-sea-star": "sea-star",
    "prochoerodes-transversata": "maple-spanworm-moth",
    "lasiodora-parahybana": "salmon-pink-bird",
    "brazilian-salmon-pink-birdeater": "salmon-pink-bird",
    "agelenopsis-aperta": "grass-funnel-web-spider",
    "agouti": "central-american-agouti",
    "antlion": "pit-trapping-antlion",
    "arothron-stellatus": "starry-pufferfish",
    "assassin-bug": "milkweed-assassin-bug",
    "boxer-dog": "boxer",
    "bradysia-impatiens": "dark-winged-fungus-gnat",
    "british-shorthair": "british-shorthair-cat",
    "brush-tailed-bettong": "eastern-bettong",
    "burrowing-parrot": "burrowing-parakeet",
    "caecilian": "yellow-banded-caecilian",
    "cereopsis-novaehollandiae": "cape-barren-goose",
    "chaetura-pelagica": "chimney-swift",
    "chauliognathus-pensylvanicus": "pennsylvania-leatherwing",
    "dalmatian-dog": "dalmatian",
    "deilephila-elpenor": "elephant-hawk-moth",
    "dik-dik": "kirks-dik-dik",
    "equus-africanus-somaliensis": "somali-wild-ass",
    "eumorpha-pandorus": "pandorus-sphinx-moth",
    "fire-bellied-toad": "oriental-fire-bellied-toad",
    "frogfish": "warty-frogfish",
    "galerucella-tenella": "strawberry-leaf-beetle",
    "giant-waxy-monkey-tree-frog": "giant-waxy-monkey-frog",
    "heterometrus-javanensis": "javanese-forest-scorpion",
    "hypophthalmichthys-nobilis": "bighead-carp",
    "larus-occidentalis": "western-gull",
    "maltese-dog": "maltese",
    "mayfly": "giant-burrowing-mayfly",
    "midwife-toad": "common-midwife-toad",
    "musk-deer": "siberian-musk-deer",
    "myrmecia-pilosula": "jack-jumper-ant",
    "nisaetus-cirrhatus": "changeable-hawk-eagle",
    "notechis-scutatus": "tiger-snake",
    "papillon-dog": "papillon",
    "phyllomedusa-sauvagii": "waxy-monkey-leaf-frog",
    "pigeon": "domestic-pigeon",
    "platycercus-elegans": "crimson-rosella",
    "raven": "common-raven",
    "robber-fly": "red-footed-cannibalfly",
    "sicalis-flaveola": "saffron-finch",
    "spadefoot-toad": "couchs-spadefoot",
    "stonefly": "giant-stonefly",
    "tityus-serrulatus": "brazilian-yellow-scorpion",
    "uakari": "bald-uakari",
    "walking-stick": "northern-walkingstick",
    "wolf": "gray-wolf",
    "wombat": "common-wombat",
    "xantus-hummingbird": "xantuss-hummingbird"
};

/**
 * A page about a whole group ("shark", "owl"), or about an animal drawn only as
 * one of its kinds ("tiger", "yak"): the member whose drawing stands for it, each
 * looked at (2026-12-29). Before, the shortest name with the word in it won: a
 * carp for the shark (`bala-shark`), a finch of another family for the finches.
 * It is not the animal's own drawing: the Ark, which shows nothing else, has none.
 */
export const GROUP_ARTWORK: Record<string, string> = {
    "anglerfish": "humpback-anglerfish",
    "cormorant": "great-cormorant",
    "crab": "blue-crab",
    "crocodile": "american-crocodile",
    "deer": "red-deer",
    "dolphin": "common-bottlenose-dolphin",
    "eagle": "golden-eagle",
    "elephant": "african-bush-elephant",
    "finch": "house-finch",
    "fox": "red-fox",
    "goose": "greylag-goose",
    "grasshopper": "differential-grasshopper",
    "junglefowl": "red-junglefowl",
    "lizard": "basilisk-lizard",
    "mata-mata-turtle": "orinoco-mata-mata-turtle",
    "moth": "atlas-moth",
    "mouse": "house-mouse",
    "orangutan": "bornean-orangutan",
    "otter": "european-otter",
    "owl": "barn-owl",
    "penguin": "adelie-penguin",
    "sailfish": "atlantic-sailfish",
    "sea-turtle": "green-sea-turtle",
    "seahorse": "common-seahorse",
    "shark": "great-white-shark",
    "snake": "corn-snake",
    "spider": "common-house-spider",
    "tiger": "bengal-tiger",
    "yak": "wild-yak"
};

/** The one drawing with the word in its name is another animal: the sable is a marten, `sable-antelope` is not. */
const NO_RELATIVE_DRAWN = new Set(["sable"]);

export function tokenize(value: string) {
    return value.split("-").filter(Boolean);
}

/**
 * Matchup composites (`lion-vs-gorilla.webp`) live in the same bucket as the
 * per-species icons. They must never stand in for a single animal's artwork.
 */
export function isSpeciesArtwork(fileName: string) {
    return fileName.endsWith(".webp") && !tokenize(fileName).includes("vs");
}

/** Index a bucket listing; an empty listing yields the shared empty index. */
export function buildArtworkIndex(files: readonly string[]): ArtworkIndex {
    if (files.length === 0) return EMPTY_ARTWORK_INDEX;

    const index: ArtworkIndex = {bySlug: new Map(), byToken: new Map(), byCompact: new Map()};

    for (const file of files) {
        if (!isSpeciesArtwork(file)) continue;

        const slug = file.slice(0, -".webp".length);
        index.bySlug.set(slug, file);
        if (!index.byCompact.has(compactKey(slug))) index.byCompact.set(compactKey(slug), file);

        for (const token of Array.from(new Set(tokenize(slug)))) {
            const bucket = index.byToken.get(token);
            if (bucket) bucket.push(file);
            else index.byToken.set(token, [file]);
        }
    }

    return index;
}

/** Index of the first contiguous run of `needle` inside `haystack`, or -1. */
function tokenRunIndex(haystack: string[], needle: string[]) {
    for (let start = 0; start + needle.length <= haystack.length; start += 1) {
        if (needle.every((token, offset) => haystack[start + offset] === token)) return start;
    }

    return -1;
}

/**
 * A relative name ranks higher the more it reads as "a kind of <slug>".
 * `bengal-tiger` is a tiger; `tiger-swallowtail` is a butterfly that merely
 * borrows the word, so trailing matches beat leading ones. Returns 0 for names
 * that do not contain the slug's words at all.
 */
function scoreCandidate(candidateSlug: string, slugTokens: string[]) {
    const candidateTokens = tokenize(candidateSlug);
    const runIndex = tokenRunIndex(candidateTokens, slugTokens);
    if (runIndex < 0) return 0;

    const endsWithSlug = runIndex + slugTokens.length === candidateTokens.length;
    const extraTokens = candidateTokens.length - slugTokens.length;

    return (endsWithSlug ? 1000 : 500) - extraTokens;
}

/**
 * A species' own drawing within `index`: its exact file, its file under the alias table's name, or under the
 * letters-only spelling. Null when it has none; never a relative's.
 */
export function resolveOwnArtworkFileInIndex(index: ArtworkIndex, slug: string): string | null {
    const normalized = slug.trim().toLowerCase();
    if (!normalized) return null;

    const alias = Object.prototype.hasOwnProperty.call(ARTWORK_ALIASES, normalized) ? ARTWORK_ALIASES[normalized] : null;

    return index.bySlug.get(normalized)
        ?? (alias ? index.bySlug.get(alias) : undefined)
        // (No letters at all, a name in another script, is no spelling of anything.)
        ?? (compactKey(normalized) ? index.byCompact.get(compactKey(normalized)) : undefined)
        ?? null;
}

/**
 * Whether a drawing was found only because the letters are the same: `lion1` and `l-i-o-n` find the lion too. For an address
 * that must not have endless other ways to write it.
 */
export function isOnlyRespelled(slug: string, file: string): boolean {
    return file !== `${slug}.webp` && compactKey(file.slice(0, -".webp".length)) === compactKey(slug);
}

/**
 * The drawing of what a page is about: the species' own, or for a group that of
 * the member that stands for it (`GROUP_ARTWORK`). Null when there is neither.
 */
export function resolvePictureFileInIndex(index: ArtworkIndex, slug: string): string | null {
    const normalized = slug.trim().toLowerCase();
    const member = Object.prototype.hasOwnProperty.call(GROUP_ARTWORK, normalized) ? GROUP_ARTWORK[normalized] : null;

    return resolveOwnArtworkFileInIndex(index, normalized) ?? (member && index.bySlug.get(member)) ?? null;
}

/**
 * Artwork file name for a species slug within `index`.
 *
 * Exact file, then the alias table, then the letters-only spelling, then the
 * member that stands for a group; failing those, the closest relative already
 * in the bucket: a real illustration beats a broken image. Returns null when
 * nothing matches.
 */
export function resolveArtworkFileInIndex(index: ArtworkIndex, slug: string): string | null {
    const normalized = slug.trim().toLowerCase();
    if (!normalized) return null;

    const picture = resolvePictureFileInIndex(index, normalized);
    if (picture) return picture;
    if (NO_RELATIVE_DRAWN.has(normalized)) return null;

    const slugTokens = tokenize(normalized);
    // Any name containing the whole slug must contain its rarest word, so the
    // shortest token bucket is a complete candidate set.
    const candidates = slugTokens
        .map((token) => index.byToken.get(token) ?? [])
        .reduce<string[] | null>((smallest, bucket) => (!smallest || bucket.length < smallest.length ? bucket : smallest), null);

    let best: string | null = null;
    let bestScore = 0;

    for (const file of candidates ?? []) {
        const score = scoreCandidate(file.slice(0, -".webp".length), slugTokens);
        // Alphabetical tiebreak keeps the pick stable across rebuilds.
        if (score > bestScore || (score === bestScore && score > 0 && best !== null && file < best)) {
            best = file;
            bestScore = score;
        }
    }

    return best;
}

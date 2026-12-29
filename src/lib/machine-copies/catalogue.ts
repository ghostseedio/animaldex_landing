/**
 * Every published animal guide in one short list, for the copies that name many animals: the indexes, and the links from
 * one animal to its closest relatives. Made once per process from files in the repository, never from the database.
 */
import {legendaryEarthBeastSpeciesSlugs} from "@/data/legendary-earth-beasts-species";
import type {AnimalGroup} from "@/data/place-animals";
import published from "@/data/published-seo-slugs.json";
import {buildArtworkIndex, resolvePictureFileInIndex} from "@/data/species-artwork-resolution";
import artwork from "@/data/species-artwork-snapshot.json";
import {animalGroupOf} from "@/lib/machine-copies/animal-groups";
import {pageUrl} from "@/lib/machine-copies/links";
import {link, plain} from "@/lib/machine-copies/markdown";
import {originalAnimalSlug} from "@/lib/same-animal-pages";
import {speciesImageUrl} from "@/lib/species-image-path";
import {getPublishedSpeciesForContent} from "@/lib/static-species-overlay";

export type CatalogueAnimal = {
    slug: string;
    name: string;
    /** Null for the rock formations, and where our records have no name yet. */
    scientificName: string | null;
    group: AnimalGroup | null;
    /** A Legendary Earth Beast: a rock or place shaped like an animal, not a living species. */
    legendary: boolean;
};

const publishedSlugs: ReadonlySet<string> = new Set((published as {animals: string[]}).animals);

export function isPublishedAnimal(slug: string): boolean {
    return publishedSlugs.has(slug);
}

export function isLegendary(slug: string): boolean {
    return legendaryEarthBeastSpeciesSlugs.has(slug);
}

/** A scientific name as our records have it, without the notes some of them carry instead of one. */
export function scientificNameOf(value: string | null | undefined): string | null {
    const name = value?.replace(/\s+/g, " ").trim() ?? "";
    return !name || /under review|unknown|unidentified/i.test(name) ? null : name;
}

let catalogue: CatalogueAnimal[] | null = null;

/** By name, A to Z; an animal with two pages once, under the page that is its original. */
export function animalCatalogue(): readonly CatalogueAnimal[] {
    catalogue ??= Array.from(publishedSlugs).filter((slug) => originalAnimalSlug(slug) === slug).flatMap((slug) => {
        const entry = getPublishedSpeciesForContent(slug);
        if (!entry) return [];
        const legendary = isLegendary(slug);
        return [{
            slug,
            name: entry.name,
            scientificName: legendary ? null : scientificNameOf(entry.analysis.scientificName),
            group: legendary ? null : animalGroupOf(entry),
            legendary
        }];
    }).sort((a, b) => a.name.localeCompare(b.name, "en") || a.slug.localeCompare(b.slug));
    return catalogue;
}

let bySlug: Map<string, CatalogueAnimal> | null = null;

export function catalogueAnimal(slug: string): CatalogueAnimal | null {
    bySlug ??= new Map(animalCatalogue().map((animal) => [animal.slug, animal]));
    return bySlug.get(originalAnimalSlug(slug)) ?? null;
}

/** An animal's name as its guide has it; the fallback is for animals without a guide. */
export function animalName(slug: string, fallback?: string): string {
    return catalogueAnimal(slug)?.name ?? fallback ?? slug.replace(/-/g, " ").replace(/^./, (letter) => letter.toUpperCase());
}

/** An animal a text names: linked when it has a guide of its own. */
export function animalLink(slug: string, fallback?: string): string {
    const name = animalName(slug, fallback);
    return isPublishedAnimal(slug) ? link(name, pageUrl(`/animals/${originalAnimalSlug(slug)}`)) : plain(name);
}

/** The other guides about animals of the same genus: the first word of the scientific name is the same. */
export function sameGenus(slug: string, limit: number): {genus: string; animals: CatalogueAnimal[]} | null {
    const self = catalogueAnimal(slug);
    const genus = genusOf(self);
    if (!genus) return null;
    const animals = animalCatalogue().filter((animal) => animal !== self && genusOf(animal) === genus);
    return animals.length > 0 ? {genus, animals: animals.slice(0, limit)} : null;
}

/** Only from a name of two words or more: a guide to a whole family has one word there, and it is not a genus. */
function genusOf(animal: CatalogueAnimal | null): string | null {
    return animal?.scientificName?.match(/^([A-Z][a-z]+) (?!and\b)\S/)?.[1] ?? null;
}

const drawings = buildArtworkIndex((artwork as {files: string[]}).files);

/** Our drawing of the animal, under whichever of its names the file stands, or null where there is none yet. */
export function artworkUrl(slug: string): string | null {
    const file = resolvePictureFileInIndex(drawings, slug);
    return file && speciesImageUrl(file.slice(0, -".webp".length));
}

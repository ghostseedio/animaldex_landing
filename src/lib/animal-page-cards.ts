import {getLegendaryEarthBeast, getRelatedLegendaryEarthBeasts} from "@/data/legendary-earth-beasts";
import {getRelatedSpecies, getSpeciesBySlug, type SpeciesEntry} from "@/data/species";
import {getQualityPageNeighbours} from "@/data/species-behavior-lessons";
import {getSnapshotSpeciesBySlug} from "@/lib/published-seo-page-data";
import {isPublishedAnimalSlug} from "@/lib/published-seo-slugs";
import {originalAnimalSlug} from "@/lib/same-animal-pages";

const CARDS_IN_A_ROW = 3;

/**
 * The cards of other animals on an animal's page: related ones, then animals of its quality's page (the catalogue's
 * too, which few other pages lead to). Each animal stands there once and leads to its original page, and the page's own
 * is not among them: the second page of the cat offered the domestic cat.
 */
export function getAnimalPageCards(slug: string, qualityPage: string | null): {related: SpeciesEntry[]; sameQuality: SpeciesEntry[]} {
    const shown = new Set([originalAnimalSlug(slug)]);
    const row = (slugs: string[]) => {
        const cards: SpeciesEntry[] = [];
        for (const original of slugs.map(originalAnimalSlug)) {
            if (cards.length === CARDS_IN_A_ROW) break;
            const animal = shown.has(original) ? null : getSpeciesBySlug(original) ?? getSnapshotSpeciesBySlug(original);
            if (!animal) continue;
            shown.add(original);
            cards.push(animal);
        }
        return cards;
    };
    const related = getLegendaryEarthBeast(slug)
        ? getRelatedLegendaryEarthBeasts(slug, CARDS_IN_A_ROW)
        // Two names of one animal make one card, so a few more than fit.
        : getRelatedSpecies(slug, 2 * CARDS_IN_A_ROW);
    return {
        related: row(related.map((animal) => animal.slug)),
        sameQuality: row(qualityPage ? getQualityPageNeighbours(qualityPage, slug).filter(isPublishedAnimalSlug) : [])
    };
}

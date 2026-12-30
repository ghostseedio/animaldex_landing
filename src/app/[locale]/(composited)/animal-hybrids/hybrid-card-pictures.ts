import {getAnimalHybridCards, type AnimalHybridCard} from "@/data/animal-hybrid-cards";
import {speciesPictureSrc} from "@/data/species-artwork-index";

/** The cards with their parents' pictures, for the grid the browser draws: it does not know which animal has a drawing. */
export function withParentPictures(cards: readonly AnimalHybridCard[]): AnimalHybridCard[] {
    return cards.map((card) => ({
        ...card,
        parents: card.parents.map((parent) => ({...parent, picture: speciesPictureSrc(parent.slug)}))
    }));
}

/** The cards of these hybrids and fusions, in this order, with their pictures. */
export function hybridCardsOf(slugs: readonly string[]): AnimalHybridCard[] {
    const cards = getAnimalHybridCards();
    return withParentPictures(slugs.flatMap((slug) => cards.find((card) => card.slug === slug) ?? []));
}

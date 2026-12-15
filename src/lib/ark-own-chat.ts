/**
 * Your own animal's chat on the Ark (12-15, Animal Bond): "Talk" on an animal of yours opens its OWN card's chat in the
 * Ark's one panel, never the species' public chat. Only the card's chat carries a capture id and says "intent" in
 * `supported_visuals`, so only there can the animal offer a wish (rest, hide, go to the water ...) as a chip.
 *
 * The Ark knows the animal's id; the card is the capture that brought it aboard. This is the pure half of finding it:
 * the reader's cards of the animal's species are the candidates, `ark_capture_lives_v1` (S1) says which of them is this
 * animal (`animal_id`), and with a single candidate there is nothing to ask. Pure, so it is tested.
 */

import type {CompanionCard} from "@/lib/companion-cards";
import {ARK_LIVES_MAX_BATCH, type ArkCaptureLife} from "@/lib/ark-capture-lives";

export type ArkOwnCandidates = {
    cards: CompanionCard[];
    /** The candidates are the reader's cards of this animal's species (else every card, newest first, up to a batch). */
    bySpecies: boolean;
};

/**
 * Which of the reader's cards may be this Ark animal's: their cards of its species (its own profile id or its kind's),
 * newest first as the server sent them; when none matches (a breed folded to another id), their newest cards, so the
 * lives read can still find it.
 */
export function arkOwnCandidates(cards: readonly CompanionCard[], speciesProfileIds: readonly string[] | null | undefined): ArkOwnCandidates {
    const wanted = new Set((speciesProfileIds ?? []).map((id) => id.trim().toLowerCase()).filter(Boolean));
    const ofSpecies = wanted.size > 0 ? cards.filter((card) => wanted.has(card.speciesProfileId)) : [];
    if (ofSpecies.length > 0) return {cards: ofSpecies.slice(0, ARK_LIVES_MAX_BATCH), bySpecies: true};
    return {cards: cards.slice(0, ARK_LIVES_MAX_BATCH), bySpecies: false};
}

/**
 * The card this Ark animal came aboard with. `lives`: S1's answer for the candidates (empty when it could not be read).
 * One candidate of its species is the card without asking. Several: the one S1 says holds this animal; if S1 was not
 * read, the newest of its species (the server's own order), never a guess among unrelated cards. Null: no card of the
 * reader's is this animal.
 */
export function arkOwnCard(
    candidates: ArkOwnCandidates,
    animalId: string,
    lives: Readonly<Record<string, Pick<ArkCaptureLife, "animalId">>> | null
): CompanionCard | null {
    const wanted = animalId.trim().toLowerCase();
    const held = candidates.cards.find((card) => lives?.[card.captureId]?.animalId === wanted);
    if (held) return held;
    if (candidates.bySpecies && candidates.cards.length === 1) return candidates.cards[0];
    if (candidates.bySpecies && (!lives || Object.keys(lives).length === 0)) return candidates.cards[0] ?? null;
    return null;
}

/** Whether S1 has to be read to tell which card it is: more than one candidate, or candidates that are not of its species. */
export function arkOwnNeedsLives(candidates: ArkOwnCandidates): boolean {
    return candidates.cards.length > 1 || (candidates.cards.length === 1 && !candidates.bySpecies);
}

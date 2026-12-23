/**
 * The first meeting (`meet` of `arrival-stage.ts`) shows a person the very animal they photographed, so it is shown only in a
 * look that is its own (the owner, 2026-12-23): never a grey cat's person an orange cat. A kind below comes in many coats, and
 * its plain model is only one of them: an animal still wearing that is not matched to its photo, and the app keeps the photo.
 * A breed's or a coat's own model is no better yet: a breed is guessed from the photo without its colour (a black Labrador would
 * step out yellow), and matching coats failed their test (37 of 48, 2026-12-24). So no cat or dog, and no breed standing in for
 * its kind, is met until `LOOKS_ARE_MATCHED`: its own photo stays, as fine an ending.
 *
 * The first twelve are the kinds with looks of their own on the Ark (`voyage_species`, seed_source `breed_model`, read
 * 2026-12-23). The rest have none yet, and as many coats.
 */
const MANY_LOOKS: ReadonlySet<string> = new Set([
    "domestic-dog", "domestic-cat", "cow", "domestic-rabbit", "domestic-sheep", "domestic-pig", "domestic-goat",
    "domestic-chicken", "domestic-duck", "siamese-fighting-fish", "guppy", "koi",
    "domestic-horse", "domestic-donkey", "alpaca", "llama", "guinea-pig", "golden-hamster", "goldfish",
    "budgerigar", "domestic-canary", "domestic-pigeon", "domestic-goose", "human"
]);

/** The server's looks are matched to the photo well enough to be shown as the very animal in it. */
const LOOKS_ARE_MATCHED = false;
const CAT_OR_DOG = /^\s*(felis\s+(silvestris\s+)?catus|canis\s+(lupus\s+)?familiaris)\b/i;

export type MeetLook = {model_slug?: string | null; scientific_name?: string | null; species_profile_id?: string | null; kind_species_profile_id?: string | null};

/** Whether the model an animal wears can be taken for the one in its photo. */
export function meetsAsItself(animal: MeetLook): boolean {
    if (!animal.model_slug || MANY_LOOKS.has(animal.model_slug)) return false;
    if (LOOKS_ARE_MATCHED) return true;
    if (CAT_OR_DOG.test(animal.scientific_name ?? "") || /^domestic-(cat|dog)\b/.test(animal.model_slug)) return false;
    return !animal.kind_species_profile_id || animal.kind_species_profile_id === animal.species_profile_id;
}

/** How long until a first meeting whose files did not come is tried again (ms), after its `go`th try from 0; null: not again. */
export function meetRetryMs(go: number): number | null {
    return go >= 40 ? null : Math.min(2000 * 2 ** go, 15_000);
}

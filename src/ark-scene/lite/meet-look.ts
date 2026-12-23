/**
 * The first meeting (`meet` of `arrival-stage.ts`) shows a person the very animal they photographed, so it is shown only in a
 * look that is its own (the owner, 2026-12-23): never a grey cat's person an orange cat. A kind below comes in many coats, and
 * its plain model is only one of them: an animal still wearing that is not matched to its photo, and the app keeps the photo.
 * One given its own look by the server has another model (`domestic-cat-grey-tabby`) and is met in it.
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

/** Whether the model an animal wears can be taken for the one in its photo. */
export const meetsAsItself = (modelSlug: string | null | undefined): boolean => Boolean(modelSlug) && !MANY_LOOKS.has(modelSlug!);

/** How long until a first meeting whose files did not come is tried again (ms), after its `go`th try from 0; null: not again. */
export function meetRetryMs(go: number): number | null {
    return go >= 40 ? null : Math.min(2000 * 2 ** go, 15_000);
}

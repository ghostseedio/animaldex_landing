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

/** Models that do not look like their kind: they are not met until they are made again. The clownfish has no white bands (seen 2026-12-24). */
const UNLIKE_ITS_KIND: ReadonlySet<string> = new Set(["ocellaris-clownfish"]);

/** The server's looks are matched to the photo well enough to be shown as the very animal in it. */
const LOOKS_ARE_MATCHED = false;
const CAT_OR_DOG = /^\s*(felis\s+(silvestris\s+)?catus|canis\s+(lupus\s+)?familiaris)\b/i;

export type MeetLook = {model_slug?: string | null; scientific_name?: string | null; species_profile_id?: string | null; kind_species_profile_id?: string | null; look?: object | null};

/** Whether the model an animal wears can be taken for the one in its photo. */
export function meetsAsItself(animal: MeetLook): boolean {
    // Lane PET-LOOK: a cat or dog drawn in the look its own photo gave it, sent only while that is switched on.
    if (animal.look) return true;
    if (!animal.model_slug || MANY_LOOKS.has(animal.model_slug) || UNLIKE_ITS_KIND.has(animal.model_slug)) return false;
    if (LOOKS_ARE_MATCHED) return true;
    if (CAT_OR_DOG.test(animal.scientific_name ?? "") || /^domestic-(cat|dog)\b/.test(animal.model_slug)) return false;
    return !animal.kind_species_profile_id || animal.kind_species_profile_id === animal.species_profile_id;
}

/** How long until a first meeting whose files did not come is tried again (ms), after its `go`th try from 0; null: not again. */
export function meetRetryMs(go: number): number | null {
    return go >= 40 ? null : Math.min(2000 * 2 ** go, 15_000);
}

/** The Ark's own places, by zone, as the first meeting shows them behind the animal: photographed in the 3D Ark with nobody in
 *  them, each with its horizon at the same height. A zone without one has its plain ground. */
export const MEET_PLACES: ReadonlySet<string> = new Set(["farm_garden", "grassland", "woodland", "rainforest", "river_lake", "seashore", "wetland", "desert"]);
export const meetPlace = (zone: string): string | null => (MEET_PLACES.has(zone) ? `/ark/assets/meet/v1/${zone}.webp` : null);

/** Once the animal is ready, its place is waited for this long (ms), the photo still up; then it stands before its plain colours. */
export const MEET_PICTURE_WAIT = 10_000;
/** How long one try at a first meeting may take to be ready (ms), after its `go`th from 0: a download that stalls never fails by itself. */
export function meetTryMs(go: number): number {
    return Math.min(20_000 * (go + 1), 60_000);
}

/** Its place's picture, asked for at once and decoded; null when there is none to be had. */
export function meetPicture(src: string | null): Promise<HTMLImageElement | null> {
    if (!src) return Promise.resolve(null);
    const picture = document.createElement("img");
    picture.setAttribute("fetchpriority", "high");
    picture.src = src;
    return picture.decode().then(
        () => picture,
        () => null
    );
}

/** What came, or null once `ms` have gone. */
export function within<T>(coming: Promise<T | null>, ms: number): Promise<T | null> {
    return new Promise((resolve) => {
        const late = setTimeout(() => resolve(null), ms);
        void coming.then(
            (it) => {
                clearTimeout(late);
                resolve(it);
            },
            () => {
                clearTimeout(late);
                resolve(null);
            }
        );
    });
}

/**
 * Where a place's picture lies on a screen `width` by `whole` with its horizon (`own`, from its top, 0..1) on the line `line`
 * (px from the top): as large as fills it. As a texture's `repeat` and `offset` over the whole screen (v up from the foot).
 */
export function meetCrop(at: {width: number; whole: number; line: number; own: number; shape: number}): {repeat: [number, number]; offset: [number, number]} {
    const {width, whole, line, own, shape} = at;
    const tall = Math.max(line / own, (whole - line) / (1 - own), width / shape);
    const wide = tall * shape;
    const top = line - tall * own;
    return {repeat: [width / wide, whole / tall], offset: [(wide - width) / 2 / wide, 1 - (whole - top) / tall]};
}

/**
 * The photo that brought an Ark animal aboard (docs/ark/CAPTURE-MEDIA-CONTRACT.md section 2; owner, 2026-11-15:
 * "on web I think we should pull the corresponding capture media too"). THE RULE: the server decides
 * (`voyage_animal_photo_v1`: a named founder's public capture, not suspended, not reported, a server-made
 * derivative); this only reads its answer. Its paths are this site's `/api/ark/photo/<animal id>/thumb|large`,
 * which sign the derivative on request. No capture id, user id, storage path or location ever reaches the page.
 *
 * An animal BORN on the Ark has no capture of its own (owner, 2026-11-17: "yes show parent capture but ensure
 * accurate", section 2.6): the server answers its own recorded ancestor's photo, of the same species, and says
 * whose it is: `relation` (parent | grandparent | great_grandparent | ancestor, 4+ generations up) and `brought_by`, the ancestor's named
 * bringer. The Ark records no sex, so the relation is never "mother" or "father". The card must say, beside such
 * a photo, that it is the ancestor's and not this animal's; a photo it cannot attribute is no photo at all
 * (`decodeArkCapturePhoto` returns null for a relation without its bringer).
 *
 * Until the migration is applied the new read is missing: the routes fall back to the old one (the animal's own
 * photo only, `relation` absent = "self"), and a born animal answers null: the card is as it was.
 */

import {decodeArkFounder, type ArkFounder} from "@/lib/ark-founders";
import {isArkUuid} from "@/lib/ark-story";

export type ArkPhotoSize = {width: number | null; height: number | null; path: string};

/**
 * Whose photo it is: the animal's own ("self": it arrived with this capture) or its recorded ancestor's (born on the Ark):
 * parent, grandparent, great-grandparent, or "ancestor" four or more generations up (the server walks the line to any
 * depth, at most 64 generations; 20270108100000).
 */
export const ARK_PHOTO_RELATIONS = ["self", "parent", "grandparent", "great_grandparent", "ancestor"] as const;

/** The deepest generation the server walks (20270108100000). */
export const ARK_PHOTO_MAX_GENERATION = 64;
export type ArkPhotoRelation = (typeof ARK_PHOTO_RELATIONS)[number];

/**
 * A photo: its card size (`thumb`, 640 px long edge) and its larger one (`large`, 1200 px), whose it is, how many
 * generations up (0 for "self"), and, for an ancestor's, who brought that ancestor aboard (null for "self": the card
 * already names the animal's own bringer). The keys are the server's, so a decoded photo decodes to itself.
 */
export type ArkCapturePhoto = {thumb: ArkPhotoSize; large: ArkPhotoSize; relation: ArkPhotoRelation; generation: number; brought_by: ArkFounder | null; setting?: ArkPhotoSetting};

/** The capture card's setting chip's words (`capture-card-chips.ts`): Wild, Zoo, Domestic or Farm. */
export const ARK_PHOTO_SETTINGS = ["wild", "zoo", "domestic", "farm"] as const;

/**
 * The capture's setting (owner 12-04: "pull the wild / zoo / domestic chip onto the card"), on the animal's own photo
 * only (`relation: "self"`), so only where its photo is shown: the capture's latest analysis's `zoo_or_wild`, and its
 * `human_context` (a pet or livestock seen in a Wild scene reads "Free-ranging", `isFreeRangingDomestic`). Read by this
 * site's photo route; absent when there is none.
 */
export type ArkPhotoSetting = {tag: (typeof ARK_PHOTO_SETTINGS)[number]; context: string | null};

/** A setting as the capture row has it ("Wild", "zoo"), or null for anything else ("Unknown", empty). */
export function decodeArkPhotoSetting(raw: unknown): ArkPhotoSetting | null {
    const row = record(raw);
    const tag = typeof row?.tag === "string" ? row.tag.trim().toLowerCase() : "";
    const known = ARK_PHOTO_SETTINGS.find((s) => s === tag);
    if (!known) return null;
    // (The capture rows say "Free-ranging": the words, as `free_ranging`.)
    const said = typeof row?.context === "string" ? row.context.trim().toLowerCase().replace(/[-\s]+/g, "_") : "";
    const context = /^[a-z_]{1,32}$/.test(said) ? said : null;
    return {tag: known, context};
}

/** The identity kinds iOS counts as domestic on a Wild capture (`AnalysisResult.isFreeRangingDomestic`). */
const DOMESTIC_IDENTITY = new Set(["domestic_parent", "domesticparent", "breed", "cross_breed", "crossbreed"]);

/**
 * A domestic kind's capture tagged Wild reads as a pet or livestock seen out (the card's "Free-ranging", not Wild in
 * colour): the server's routing column for its kind (`voyage_species.domestic`: a golden hamster, a guinea pig) or, as
 * iOS, a domestic parent, breed or cross-breed identity (a dog, a cat, a koi). The capture rows' own context says
 * "Free-ranging" on nearly every Wild capture (iOS: 2,893 of 2,895), so it is no signal. Other settings are kept.
 */
export function domesticSetting(setting: ArkPhotoSetting | null, kindDomestic: string | null | undefined, identityKind: string | null | undefined): ArkPhotoSetting | null {
    if (!setting || setting.tag !== "wild" || setting.context === "pet" || setting.context === "livestock") return setting;
    const kind = kindDomestic?.trim().toLowerCase();
    if (kind === "pet" || kind === "livestock") return {tag: "wild", context: kind};
    if (DOMESTIC_IDENTITY.has(identityKind?.trim().toLowerCase().replace(/[-\s]+/g, "_") ?? "")) return {tag: "wild", context: "pet"};
    return setting;
}

/** The photo is an ancestor's, not the animal's own. */
export function arkPhotoIsAncestors(photo: Pick<ArkCapturePhoto, "relation">): boolean {
    return photo.relation !== "self";
}

/**
 * Whether the tap card asks the photo route for this animal. Every animal does, and a Human is no exception: one that
 * arrived by capture shows its capture photo like any animal's, through the same route and the same gates (owner
 * decision 385b). The one thing not asked is a Human born aboard: it has no capture of its own and a person's
 * ancestor photo is never shown (the server answers null for it as well; this just asks nothing). Animals born on the
 * Ark still ask: the server answers their recorded ancestor's photo.
 */
export function arkAsksForPhoto(animal: {origin?: "arrived" | "born" | null; model_slug?: string | null; scientific_name?: string | null}): boolean {
    const human = animal.model_slug === "human" || /^homo\s+sapiens/i.test(animal.scientific_name ?? "");
    return !(human && animal.origin === "born");
}

export const ARK_PHOTO_SIZES = ["thumb", "large"] as const;
export type ArkPhotoSizeKey = (typeof ARK_PHOTO_SIZES)[number];

export function isArkPhotoSize(value: unknown): value is ArkPhotoSizeKey {
    return value === "thumb" || value === "large";
}

/** This site's path for one size of an animal's photo. */
export function arkPhotoPath(animalId: string, size: ArkPhotoSizeKey): string {
    return `/api/ark/photo/${animalId}/${size}`;
}

function dimension(value: unknown): number | null {
    return typeof value === "number" && Number.isInteger(value) && value > 0 && value <= 10_000 ? value : null;
}

function record(value: unknown): Record<string, unknown> | null {
    return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

/**
 * The server's answer, checked: both sizes, each path exactly this site's route for this animal (anything else is no
 * photo), dimensions only when sane; its relation (absent = the old read's own photo, "self") with the matching
 * generation, and for an ancestor's photo the ancestor's bringer (no bringer, no photo: it could not be labelled).
 * Null for anything else.
 */
export function decodeArkCapturePhoto(raw: unknown, animalId: string): ArkCapturePhoto | null {
    const row = record(raw);
    if (!row || !isArkUuid(animalId) || row.animal_id !== animalId) return null;
    const relation = row.relation === undefined ? "self" : ARK_PHOTO_RELATIONS.find((known) => known === row.relation);
    if (!relation) return null;
    let generation: number = ARK_PHOTO_RELATIONS.indexOf(relation);
    if (relation === "ancestor") {
        // Four or more generations up: the server says how many, and that is the only way to know.
        if (typeof row.generation !== "number" || !Number.isInteger(row.generation) || row.generation < 4 || row.generation > ARK_PHOTO_MAX_GENERATION) return null;
        generation = row.generation;
    } else if (row.generation !== undefined && row.generation !== generation) return null;
    const broughtBy = relation === "self" ? null : decodeArkFounder(row.brought_by);
    if (relation !== "self" && !broughtBy) return null;
    const sizes: Partial<Pick<ArkCapturePhoto, "thumb" | "large">> = {};
    for (const key of ARK_PHOTO_SIZES) {
        const size = record(row[key]);
        if (!size || size.path !== arkPhotoPath(animalId, key)) return null;
        sizes[key] = {width: dimension(size.width), height: dimension(size.height), path: size.path};
    }
    const setting = relation === "self" ? decodeArkPhotoSetting(row.setting) : null;
    return {thumb: sizes.thumb as ArkPhotoSize, large: sizes.large as ArkPhotoSize, relation, generation, brought_by: broughtBy, ...(setting ? {setting} : {})};
}

/** The private read's storage object for one size (the signing route's only input): a capture bucket and a path. */
export type ArkPhotoObject = {bucket: string; path: string};

const CAPTURE_BUCKETS = new Set(["captures", "capture-media"]);
const SAFE_PATH = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,511}$/;

/**
 * Only a server-made derivative is ever signed: `<user>/<capture>/derived/<image id>/card_640.jpg` (thumb) or
 * `.../feed_1200.jpg` (large), re-encoded by generate-capture-derivatives with image.strip() (no EXIF, no GPS). When an
 * original is no larger than the size asked for, that function stores the ORIGINAL object as the "derivative" (no
 * resize, no re-encode: `card_640_storage_path` = `storage_path`), and the server's read hands its path over like any
 * other; such a path is not under `derived/`, so it is refused here (found 2026-11-17: 29 live `large` and 1 `thumb`).
 */
const IMAGE_ID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const DERIVED: Record<ArkPhotoSizeKey, RegExp> = {
    thumb: new RegExp(`(^|/)derived/${IMAGE_ID}/card_640\\.jpg$`),
    large: new RegExp(`(^|/)derived/${IMAGE_ID}/feed_1200\\.jpg$`)
};

function derivedObject(raw: unknown, size: ArkPhotoSizeKey): ArkPhotoObject | null {
    const object = record(record(raw)?.[size]);
    const bucket = typeof object?.bucket === "string" ? object.bucket : "";
    const path = typeof object?.path === "string" ? object.path : "";
    if (!CAPTURE_BUCKETS.has(bucket) || !SAFE_PATH.test(path) || path.includes("..") || path.includes("//") || !DERIVED[size].test(path)) return null;
    return {bucket, path};
}

/**
 * The private read's storage object for `size`, checked: a capture bucket and a server-made derivative's path (never an
 * original). A `large` that is only the original gives way to the 640 px derivative (`thumb`); a `thumb` that is the
 * original, or neither size a derivative, is no photo (null: the route answers 404 and the card draws nothing).
 */
export function arkPhotoObject(raw: unknown, size: ArkPhotoSizeKey): ArkPhotoObject | null {
    return derivedObject(raw, size) ?? (size === "large" ? derivedObject(raw, "thumb") : null);
}

/** Its box's aspect ratio (width / height), 4:3 when the server had no dimensions, clamped to 1:2 .. 2:1. */
export function arkPhotoAspect(size: Pick<ArkPhotoSize, "width" | "height"> | null | undefined): number {
    const ratio = size?.width && size.height ? size.width / size.height : 4 / 3;
    return Math.min(Math.max(ratio, 0.5), 2);
}

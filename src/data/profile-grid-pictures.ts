import "server-only";

import {rememberCaptureFileCredit} from "@/lib/capture-file-access";
import {isSmallPhotoCopy} from "@/lib/capture-photo-credit";
import {isServableCaptureMediaReference} from "@/lib/capture-storage-reference";
import {getCaptureImageRoute} from "@/lib/capture-storage-image";
import {getSupabaseHeaders, getSupabasePublicKey, getSupabaseUrl} from "@/lib/supabase-http";

/**
 * The small pictures of a profile's grid: the 640 px copy the server already keeps of every photo, asked for all the
 * cards in one question. The picture's address then names the file, so the picture route has nothing left to look up but
 * whether this visitor may see it, which it asks for every file as before. The watermark is the picture route's too.
 *
 * (The feed's own `card_image_path` is not used: for a card with several photos it can be another one than the grid shows.)
 */

export type SmallPicture = {bucket: string; path: string};

/** A grid without this answer is a slower grid, not an empty one. */
const ASK_TIMEOUT_MS = 2_000;

type Row = {capture_id: string; card_640_storage_bucket: string | null; card_640_storage_path: string | null};

/** `cards`: rows of the public feed. A card without a small copy is missing from the answer and keeps its old address. */
export async function fetchSmallPictures(cards: Array<{capture_id: string; profile_username?: string | null}>): Promise<Map<string, SmallPicture>> {
    const pictures = new Map<string, SmallPicture>();
    const names = new Map(cards.map((card) => [card.capture_id, card.profile_username ?? null]));
    const url = getSupabaseUrl();
    // The public key: only what a visitor may read, the same photo the picture route would have found.
    const key = getSupabasePublicKey();
    if (!url || !key || names.size === 0) return pictures;

    const query = new URLSearchParams({
        select: "capture_id,card_640_storage_bucket,card_640_storage_path",
        capture_id: `in.(${Array.from(names.keys()).join(",")})`,
        media_kind: "eq.photo",
        mime_type: "like.image/%",
        order: "sort_order.asc"
    });
    let rows: Row[] = [];
    try {
        const response = await fetch(`${url}/rest/v1/capture_images?${query}`, {
            headers: getSupabaseHeaders(key),
            next: {revalidate: 60},
            signal: AbortSignal.timeout(ASK_TIMEOUT_MS)
        });
        const answer: unknown = response.ok ? await response.json() : null;
        if (Array.isArray(answer)) rows = answer as Row[];
    } catch {
        return pictures;
    }

    const seen = new Set<string>();
    for (const row of rows) {
        // The card's first photo, or none: never its second because the first has no small copy.
        if (seen.has(row.capture_id)) continue;
        seen.add(row.capture_id);
        const bucket = row.card_640_storage_bucket?.trim() ?? "";
        const path = row.card_640_storage_path?.trim() ?? "";
        if (!names.has(row.capture_id) || !isServableCaptureMediaReference(bucket, path) || !isSmallPhotoCopy(path)) continue;
        pictures.set(row.capture_id, {bucket, path});
        rememberCaptureFileCredit(bucket, path, names.get(row.capture_id) ?? null);
    }
    return pictures;
}

/** The file an address of `smallPictureRoute` names; null for any other address. */
export function smallPictureOf(address: string): SmallPicture | null {
    const query = new URLSearchParams(address.split("?")[1] ?? "");
    const bucket = query.get("bucket") ?? "";
    const path = query.get("path") ?? "";
    return isServableCaptureMediaReference(bucket, path) && isSmallPhotoCopy(path) ? {bucket, path} : null;
}

export function smallPictureRoute(captureId: string, {bucket, path}: SmallPicture) {
    return `${getCaptureImageRoute(captureId)}?${new URLSearchParams({bucket, path})}`;
}

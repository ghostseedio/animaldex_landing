import {NextResponse} from "next/server";
import {isArkUuid} from "@/lib/ark-story";
import {CAPTURE_PHOTO_ROBOTS} from "@/lib/capture-photo-credit";
import {fetchStoredFile} from "@/lib/capture-storage-image";
import {seasonPhotoFile} from "@/lib/season-route";
import {createSupabaseServiceClient} from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** (Kept only a few minutes: whoever makes a photo private is not shown it any longer than that.) */
const headers = (seconds: number) => ({"Cache-Control": `public, max-age=${seconds}, s-maxage=${seconds}`, "X-Robots-Tag": CAPTURE_PHOTO_ROBOTS});
const none = () => new NextResponse(null, {status: 404, headers: headers(60)});

/**
 * GET /api/season/photo/<key>/small|large: the photo an animal in a season was caught with. Asked without a session, by the apps too: the key
 * cannot be guessed and only the season's own answers hold it. `season_photo_v1` decides each time whether everybody may see it.
 *
 * The bytes come from here, never a link to the store: a file's place there begins with its person's number, and the season says of
 * nobody's animal whose it is. For the same reason the photo carries no @name.
 */
export async function GET(_request: Request, {params}: {params: {id: string; size: string}}) {
    if (!isArkUuid(params.id)) return none();
    const supabase = createSupabaseServiceClient();
    if (!supabase) return none();
    const {data, error} = await supabase.rpc("season_photo_v1", {p_photo: params.id});
    const file = error ? null : seasonPhotoFile(data, params.size);
    const stored = file && await fetchStoredFile(file.bucket, file.path).catch(() => null);
    if (!stored?.ok || !stored.body) return none();
    return new NextResponse(stored.body, {
        headers: {...headers(300), "Content-Type": "image/jpeg", ...(stored.headers.has("content-length") ? {"Content-Length": stored.headers.get("content-length")!} : {})}
    });
}

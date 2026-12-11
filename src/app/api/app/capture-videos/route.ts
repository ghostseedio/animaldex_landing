import {NextResponse} from "next/server";
import {cookies} from "next/headers";
import {createSignedStorageUrl} from "@/lib/capture-storage-image";
import {
    CAPTURE_VIDEO_SIGN_SECONDS,
    CAPTURE_VIDEOS_MAX,
    CAPTURE_PROOFS_MAX,
    captureProofFromRow,
    decodeCaptureProofRow,
    isMissingCaptureProofsFunction,
    type CaptureProof,
    captureVideoFromRow,
    captureVideoSignTargets,
    decodeCaptureVideoRow,
    isCaptureVideoCaptureId,
    isMissingCaptureVideosFunction,
    isCaptureVideosNotSignedIn,
    sortCaptureVideoRows,
    type CaptureVideo
} from "@/lib/capture-videos";
import {requestHasSupabaseAuthCookie} from "@/lib/supabase/auth-cookie";
import {createSupabaseServerClient} from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const HEADERS = {"Cache-Control": "private, no-store"} as const;

/**
 * GET ?capture=<uuid>: the "Moments" strip's videos for one of the reader's own cards (3.4 round 3, `capture_videos_v1`,
 * as the reader: the RPC answers the card's owner only, so it is the access check). Moment and story clips carry public
 * URLs; a lesson video (`species-explainer-clips`) and an uploaded video (`capture-media`, and its poster) are private,
 * so only the paths the RPC returned are signed here, for an hour, with the service client. Newest first.
 * `{available: false, videos: []}` signed out or before the function is applied: the strip stays hidden. A failure
 * answers 502.
 */
export async function GET(request: Request) {
    const unavailable = {available: false, videos: [] as CaptureVideo[]};
    if (!requestHasSupabaseAuthCookie(cookies().getAll())) return NextResponse.json(unavailable, {headers: HEADERS});
    const captureId = (new URL(request.url).searchParams.get("capture") ?? "").trim().toLowerCase();
    if (!isCaptureVideoCaptureId(captureId)) return NextResponse.json(unavailable, {status: 400, headers: HEADERS});
    const supabase = createSupabaseServerClient();
    if (!supabase) return NextResponse.json(unavailable, {headers: HEADERS});
    const {data, error} = await supabase.rpc("capture_videos_v1", {p_capture_id: captureId});
    if (error) {
        if (isMissingCaptureVideosFunction(error) || isCaptureVideosNotSignedIn(error)) return NextResponse.json(unavailable, {headers: HEADERS});
        console.warn("[capture-videos] capture_videos_v1 failed", error.message?.slice(0, 200));
        return NextResponse.json(unavailable, {status: 502, headers: HEADERS});
    }
    const rows = sortCaptureVideoRows(
        (Array.isArray(data) ? data : []).map(decodeCaptureVideoRow).filter((row): row is NonNullable<typeof row> => row !== null)
    ).slice(0, CAPTURE_VIDEOS_MAX);
    const videos = (await Promise.all(rows.map(async (row) => {
        const targets = captureVideoSignTargets(row);
        const [playUrl, posterUrl] = await Promise.all([
            targets.play ? createSignedStorageUrl(targets.play.bucket, targets.play.path, CAPTURE_VIDEO_SIGN_SECONDS) : null,
            targets.poster ? createSignedStorageUrl(targets.poster.bucket, targets.poster.path, CAPTURE_VIDEO_SIGN_SECONDS) : null
        ]);
        return captureVideoFromRow(row, {playUrl, posterUrl});
    }))).filter((video): video is CaptureVideo => video !== null);
    const proofs = await readProofs(supabase, captureId);
    return NextResponse.json({available: true, videos, proofs}, {headers: HEADERS});
}

/**
 * Owner 12-11: the card's Trial / step proofs (`capture_trial_proofs_v1`, as the reader: the RPC is the access check),
 * each `journal-proofs` path it returned signed for an hour. Empty on a server without the function or on a failure:
 * the clips still show.
 */
async function readProofs(supabase: NonNullable<ReturnType<typeof createSupabaseServerClient>>, captureId: string): Promise<CaptureProof[]> {
    const {data, error} = await supabase.rpc("capture_trial_proofs_v1", {p_capture_id: captureId});
    if (error) {
        if (!isMissingCaptureProofsFunction(error)) console.warn("[capture-videos] capture_trial_proofs_v1 failed", error.message?.slice(0, 200));
        return [];
    }
    const rows = (Array.isArray(data) ? data : []).map(decodeCaptureProofRow).filter((row): row is NonNullable<typeof row> => row !== null)
        .slice(0, CAPTURE_PROOFS_MAX);
    return (await Promise.all(rows.map(async (row) => {
        const signed = await Promise.all(row.media.map((item) => createSignedStorageUrl(item.bucket, item.path, CAPTURE_VIDEO_SIGN_SECONDS)));
        return captureProofFromRow(row, signed);
    }))).filter((proof): proof is CaptureProof => proof !== null);
}

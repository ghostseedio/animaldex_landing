import "server-only";

import type {NextRequest} from "next/server";
import {getPublicCaptureUsername} from "@/data/species-images";
import {
    captureFileRowFilter,
    createPublicFileMemory,
    decideCaptureFileAccess,
    type CaptureFileAccess
} from "@/lib/capture-file-rules";
import {requestHasSession, viewerTookPhoto} from "@/lib/capture-photo-viewer";
import {isServableCaptureMediaReference} from "@/lib/capture-storage-reference";
import {createSupabaseServerClient} from "@/lib/supabase/server";
import {getSupabaseHeaders, getSupabasePublicKey, getSupabaseServerReadKey, getSupabaseUrl} from "@/lib/supabase-http";
import {isSupportAdminRequestAuthorized} from "@/lib/support-admin-auth";

/**
 * Who may be shown a stored capture photo or video. Every route that delivers one asks here first.
 *
 * The database decides, with the same rule its own storage applies for the phones (`capture_object_is_discoverable`),
 * and about the file itself: nothing in the address, not even the capture id, has a say.
 */

const ASK_TIMEOUT_MS = 5_000;

async function askWhetherPublic(bucket: string, path: string): Promise<boolean | null> {
    const url = getSupabaseUrl();
    const key = getSupabasePublicKey();
    if (!url || !key) return null;
    try {
        const response = await fetch(`${url}/rest/v1/rpc/capture_object_is_discoverable`, {
            method: "POST",
            headers: getSupabaseHeaders(key, {"Content-Type": "application/json"}),
            body: JSON.stringify({p_bucket: bucket, p_name: path}),
            cache: "no-store",
            signal: AbortSignal.timeout(ASK_TIMEOUT_MS)
        });
        if (!response.ok) return null;
        const answer: unknown = await response.json();
        return typeof answer === "boolean" ? answer : null;
    } catch {
        return null;
    }
}

const host = globalThis as typeof globalThis & {__animalDexPublicCaptureFiles?: ReturnType<typeof createPublicFileMemory>};
const captureFileIsPublic = host.__animalDexPublicCaptureFiles
    ?? (host.__animalDexPublicCaptureFiles = createPublicFileMemory(askWhetherPublic));

/** Asked with the person's own session: the card is theirs now, or storage lets them open the file (sent in a message). */
async function viewerIsInvited(request: NextRequest, bucket: string, path: string): Promise<boolean> {
    if (!requestHasSession(request)) return false;
    try {
        const supabase = createSupabaseServerClient();
        if (!supabase) return false;
        const {data: {user}} = await supabase.auth.getUser();
        if (!user) return false;
        const {data: rows} = await supabase.from("capture_images").select("capture_id").or(captureFileRowFilter(bucket, path)).limit(4);
        const captureIds = (rows ?? []).map((row) => row.capture_id as string | null).filter((id): id is string => Boolean(id));
        if (captureIds.length) {
            const {data: own} = await supabase.from("captures").select("id").in("id", captureIds).eq("user_id", user.id).limit(1);
            if (own?.length) return true;
        }
        const signed = await supabase.storage.from(bucket).createSignedUrl(path, 60);
        return !signed.error && Boolean(signed.data?.signedUrl);
    } catch {
        // Not knowing is not being invited.
        return false;
    }
}

export async function captureFileAccess(request: NextRequest, bucket: string, path: string): Promise<CaptureFileAccess> {
    if (!isServableCaptureMediaReference(bucket, path)) return null;
    return decideCaptureFileAccess({
        tookIt: () => viewerTookPhoto(request, path),
        isPublic: () => captureFileIsPublic(bucket, path),
        isInvited: () => viewerIsInvited(request, bucket, path),
        isOperator: async () => isSupportAdminRequestAuthorized(request)
    });
}

/** The name on a photo's credit: of the public card the file belongs to. Null when it has none. */
export async function captureFileCredit(bucket: string, path: string): Promise<string | null> {
    const url = getSupabaseUrl();
    const key = getSupabaseServerReadKey();
    if (!url || !key || !isServableCaptureMediaReference(bucket, path)) return null;
    const params = new URLSearchParams({select: "capture_id", or: `(${captureFileRowFilter(bucket, path)})`, limit: "1"});
    const response = await fetch(`${url}/rest/v1/capture_images?${params}`, {
        headers: getSupabaseHeaders(key),
        cache: "no-store",
        signal: AbortSignal.timeout(ASK_TIMEOUT_MS)
    });
    if (!response.ok) return null;
    const [row] = await response.json() as {capture_id?: string | null}[];
    return row?.capture_id ? getPublicCaptureUsername(row.capture_id) : null;
}

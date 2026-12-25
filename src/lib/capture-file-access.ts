import "server-only";

import type {NextRequest} from "next/server";
import {
    captureFileRowFilter,
    createPublicFileMemory,
    decideCaptureFileAccess,
    type CaptureFileAccess
} from "@/lib/capture-file-rules";
import {requestHasSession, viewerTookPhoto} from "@/lib/capture-photo-viewer";
import {isServableCaptureMediaReference} from "@/lib/capture-storage-reference";
import {settleWithin} from "@/lib/settle-within";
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
/** The two questions about the signed-in person go through several requests. No answer by then is a no. */
const PERSON_LIMIT_MS = 10_000;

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

/** What a stranger is told about this file: the same remembered answer their request for it is given. */
export async function strangerMayOpenCaptureFile(bucket: string, path: string): Promise<boolean> {
    return isServableCaptureMediaReference(bucket, path) && captureFileIsPublic(bucket, path);
}

export async function captureFileAccess(request: NextRequest, bucket: string, path: string): Promise<CaptureFileAccess> {
    if (!isServableCaptureMediaReference(bucket, path)) return null;
    return decideCaptureFileAccess({
        tookIt: () => settleWithin(viewerTookPhoto(request, path), PERSON_LIMIT_MS, false),
        isPublic: () => captureFileIsPublic(bucket, path),
        isInvited: () => settleWithin(viewerIsInvited(request, bucket, path), PERSON_LIMIT_MS, false),
        isOperator: async () => isSupportAdminRequestAuthorized(request)
    });
}

/** Names a page has just read from the public feed together with its cards, so their photos need not ask again. */
const CREDIT_KEEP_MS = 10 * 60_000;
const MAX_CREDITS = 5_000;
const creditHost = globalThis as typeof globalThis & {__animalDexCaptureCredits?: Map<string, {name: string | null; until: number}>};
const knownCredits = creditHost.__animalDexCaptureCredits ?? (creditHost.__animalDexCaptureCredits = new Map());

/** `name`: the feed's own `profile_username` on the row of the card this file belongs to. Says nothing about who may see it. */
export function rememberCaptureFileCredit(bucket: string, path: string, name: string | null) {
    const key = `${bucket}/${path}`;
    knownCredits.delete(key);
    knownCredits.set(key, {name: name?.trim() || null, until: Date.now() + CREDIT_KEEP_MS});
    const oldest = knownCredits.keys().next().value as string | undefined;
    if (knownCredits.size > MAX_CREDITS && oldest !== undefined) knownCredits.delete(oldest);
}

/**
 * The name on a photo's credit: of the public card the file belongs to. Null when it has none.
 *
 * Two small questions, neither through the framework's saved lookups: those are locked per address while one is under way,
 * and a lock that is never given back kept every photo behind it waiting. The finished photo is kept for an hour anyway.
 */
export async function captureFileCredit(bucket: string, path: string): Promise<string | null> {
    if (!isServableCaptureMediaReference(bucket, path)) return null;
    const known = knownCredits.get(`${bucket}/${path}`);
    if (known && known.until > Date.now()) return known.name;
    const file = await askRow<{capture_id?: string | null}>("capture_images", getSupabaseServerReadKey(), {
        select: "capture_id",
        or: `(${captureFileRowFilter(bucket, path)})`
    });
    if (!file?.capture_id) return null;
    // As the public sees it: a card that is not in the feed gives no name.
    const card = await askRow<{profile_username?: string | null}>("discover_feed_v1", getSupabasePublicKey(), {
        select: "profile_username",
        capture_id: `eq.${file.capture_id}`
    });
    return card?.profile_username?.trim() || null;
}

async function askRow<T>(table: string, key: string | null | undefined, query: Record<string, string>): Promise<T | null> {
    const url = getSupabaseUrl();
    if (!url || !key) return null;
    const response = await fetch(`${url}/rest/v1/${table}?${new URLSearchParams({...query, limit: "1"})}`, {
        headers: getSupabaseHeaders(key),
        cache: "no-store",
        signal: AbortSignal.timeout(ASK_TIMEOUT_MS)
    });
    if (!response.ok) return null;
    const [row] = await response.json() as T[];
    return row ?? null;
}

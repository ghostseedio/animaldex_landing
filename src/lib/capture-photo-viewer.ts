import "server-only";

import {createHash} from "node:crypto";
import type {NextRequest} from "next/server";
import {isSupabaseAuthCookieName, requestHasSupabaseAuthCookie} from "@/lib/supabase/auth-cookie";
import {createSupabaseServerClient} from "@/lib/supabase/server";

/**
 * Whether the person asking for a capture photo is the one who took it
 * (owner 12-11: only the owner gets the unbranded original).
 *
 * Anonymous requests, which are nearly all of them, carry no auth cookie and
 * cost nothing here. A signed-in request is resolved to a user once a minute
 * per session and to "owns this capture" for ten, so a feed of twenty photos is
 * a handful of reads, not forty. The answer is never trusted from the URL.
 */

const USER_TTL_MS = 60_000;
const OWNS_TTL_MS = 10 * 60_000;
const NOT_OWNS_TTL_MS = 2 * 60_000;
const MAX_ENTRIES = 2_000;

type Timed<T> = {value: T; expiresAt: number};

const host = globalThis as typeof globalThis & {
    __animalDexPhotoViewerUsers?: Map<string, Timed<Promise<string | null>>>;
    __animalDexPhotoViewerOwns?: Map<string, Timed<boolean>>;
};
const users = host.__animalDexPhotoViewerUsers ?? (host.__animalDexPhotoViewerUsers = new Map());
const owns = host.__animalDexPhotoViewerOwns ?? (host.__animalDexPhotoViewerOwns = new Map());

function trim<T>(map: Map<string, Timed<T>>) {
    if (map.size <= MAX_ENTRIES) return;
    const now = Date.now();
    map.forEach((entry, key) => {
        if (entry.expiresAt <= now) map.delete(key);
    });
    for (const key of Array.from(map.keys())) {
        if (map.size <= MAX_ENTRIES) break;
        map.delete(key);
    }
}

/** True when the request carries a session cookie: the response may then differ per person and must not be shared. */
export function requestHasSession(request: NextRequest) {
    return requestHasSupabaseAuthCookie(request.cookies.getAll());
}

function sessionKey(request: NextRequest) {
    const parts = request.cookies.getAll()
        .filter((cookie) => isSupabaseAuthCookieName(cookie.name))
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((cookie) => `${cookie.name}=${cookie.value}`);
    return createHash("sha256").update(parts.join(";")).digest("hex");
}

async function readUserId(): Promise<string | null> {
    const supabase = createSupabaseServerClient();
    if (!supabase) return null;
    const {data: {user}} = await supabase.auth.getUser();
    return user?.id ?? null;
}

export async function viewerOwnsCapture(request: NextRequest, captureId: string): Promise<boolean> {
    if (!captureId || !requestHasSession(request)) return false;
    try {
        const key = sessionKey(request);
        const now = Date.now();
        let userEntry = users.get(key);
        if (!userEntry || userEntry.expiresAt <= now) {
            userEntry = {value: readUserId().catch(() => null), expiresAt: now + USER_TTL_MS};
            users.set(key, userEntry);
            trim(users);
        }
        const userId = await userEntry.value;
        if (!userId) {
            users.delete(key);
            return false;
        }

        const ownsKey = `${userId}:${captureId}`;
        const known = owns.get(ownsKey);
        if (known && known.expiresAt > now) return known.value;

        const supabase = createSupabaseServerClient();
        if (!supabase) return false;
        const {data, error} = await supabase
            .from("captures")
            .select("id")
            .eq("id", captureId)
            .eq("user_id", userId)
            .maybeSingle();
        if (error) return false;
        const value = Boolean(data);
        owns.set(ownsKey, {value, expiresAt: now + (value ? OWNS_TTL_MS : NOT_OWNS_TTL_MS)});
        trim(owns);
        return value;
    } catch {
        // Not knowing is not owning: the branded copy is the safe answer.
        return false;
    }
}

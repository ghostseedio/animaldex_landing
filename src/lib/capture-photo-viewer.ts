import "server-only";

import {createHash} from "node:crypto";
import type {NextRequest} from "next/server";
import {isSupabaseAuthCookieName, requestHasSupabaseAuthCookie} from "@/lib/supabase/auth-cookie";
import {photographerIdOfPath} from "@/lib/capture-storage-reference";
import {createSupabaseServerClient} from "@/lib/supabase/server";

/**
 * Whether the person asking for a capture photo is the one who took it
 * (owner 12-11: only the owner gets the unbranded original).
 *
 * Anonymous requests, which are nearly all of them, carry no auth cookie and
 * cost nothing here. A signed-in request is resolved to a user once a minute
 * per session, so a feed of twenty photos is one read, not twenty. The answer
 * is never taken from the URL: the session says who is asking, and the stored
 * path says who took the photo.
 */

const USER_TTL_MS = 60_000;
const MAX_ENTRIES = 2_000;

type Timed<T> = {value: T; expiresAt: number};

const host = globalThis as typeof globalThis & {
    __animalDexPhotoViewerUsers?: Map<string, Timed<Promise<string | null>>>;
};
const users = host.__animalDexPhotoViewerUsers ?? (host.__animalDexPhotoViewerUsers = new Map());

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

/** True when the signed-in person is the one who took the photo stored at `path`. */
export async function viewerTookPhoto(request: NextRequest, path: string): Promise<boolean> {
    const photographerId = photographerIdOfPath(path);
    if (!photographerId || !requestHasSession(request)) return false;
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
        return userId.toLowerCase() === photographerId;
    } catch {
        // Not knowing is not owning: the branded copy is the safe answer.
        return false;
    }
}

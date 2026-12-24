/**
 * The rules behind `capture-file-access.ts`, without the server: who may be shown a stored capture file, how long an
 * answer is kept, and how a file's own row is found. Pure, so the tests run them as they are.
 */

import {settleWithin} from "@/lib/settle-within";

/**
 * Why a person may open a file:
 * - `taker`: they took it (their own folder); the original.
 * - `everyone`: the database says it is public.
 * - `invited`: this signed-in person only: the card is theirs now, or it was sent to them in a message.
 * - `operator`: the admin panel.
 * `null`: nobody of these; the placeholder.
 */
export type CaptureFileAccess = "taker" | "everyone" | "invited" | "operator" | null;

/** In this order, and each question only when the one before said no: nearly every request ends at the second. */
export async function decideCaptureFileAccess(ask: {
    tookIt: () => Promise<boolean>;
    isPublic: () => Promise<boolean>;
    isInvited: () => Promise<boolean>;
    isOperator: () => Promise<boolean>;
}): Promise<CaptureFileAccess> {
    if (await ask.tookIt()) return "taker";
    if (await ask.isPublic()) return "everyone";
    if (await ask.isInvited()) return "invited";
    if (await ask.isOperator()) return "operator";
    return null;
}

/** Only a file everyone may see, asked for without a session, may be kept in a cache people share. */
export function mayShareCaptureResponse(access: CaptureFileAccess, hasSession: boolean) {
    return access === "everyone" && !hasSession;
}

/** A yes is asked again after five minutes, so a photo made private leaves the site soon. */
export const PUBLIC_FRESH_MS = 5 * 60_000;
/** A no is asked again after a minute, so a photo made public appears soon. */
export const PRIVATE_FRESH_MS = 60_000;
/** When the database does not answer, an earlier yes is used for up to an hour. Without one the answer is no. */
export const PUBLIC_KEEP_MS = 60 * 60_000;
/** No answer by then counts as none. Longer than the request's own limit (capture-file-access.ts). */
export const ANSWER_LIMIT_MS = 6_000;
const MAX_ENTRIES = 5_000;

type Known = {isPublic: boolean; askedAt: number};

/**
 * Remembers what the database said about each file. `ask` answers true, false, or null when there was no answer.
 * Requests for the same file at the same moment share one question.
 */
export function createPublicFileMemory(
    ask: (bucket: string, path: string) => Promise<boolean | null>,
    now: () => number = Date.now,
    limitMs = ANSWER_LIMIT_MS
) {
    const known = new Map<string, Known>();
    const asking = new Map<string, Promise<boolean | null>>();

    return async function isPublic(bucket: string, path: string): Promise<boolean> {
        const key = `${bucket}/${path}`;
        const last = known.get(key);
        if (last && now() - last.askedAt < (last.isPublic ? PUBLIC_FRESH_MS : PRIVATE_FRESH_MS)) return last.isPublic;

        let question = asking.get(key);
        if (!question) {
            question = settleWithin(ask(bucket, path), limitMs, null).catch(() => null).finally(() => {
                asking.delete(key);
            });
            asking.set(key, question);
        }
        const answer = await question;
        if (answer === null) return Boolean(last?.isPublic && now() - last.askedAt < PUBLIC_KEEP_MS);

        known.delete(key);
        known.set(key, {isPublic: answer, askedAt: now()});
        // Oldest first: a Map iterates in insertion order and a new answer re-inserts.
        while (known.size > MAX_ENTRIES) {
            const oldest = known.keys().next().value as string | undefined;
            if (oldest === undefined) break;
            known.delete(oldest);
        }
        return answer;
    };
}

/** The four places a capture's row may name a file: the original and its three smaller sizes. */
const FILE_COLUMNS = ["", "feed_1200_", "card_640_", "thumb_320_"] as const;

/**
 * PostgREST `or` filter for the `capture_images` row a file belongs to. Neither the address nor the folder says which
 * card a file belongs to (cards are merged and traded, the file stays where it is): only its row does.
 * The caller has checked bucket and path (`isServableCaptureMediaReference`), so they hold plain names only.
 */
export function captureFileRowFilter(bucket: string, path: string) {
    return FILE_COLUMNS.map((prefix) => `and(${prefix}storage_bucket.eq."${bucket}",${prefix}storage_path.eq."${path}")`).join(",");
}

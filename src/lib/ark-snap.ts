/**
 * ARK-SNAPS (owner, 2026-12-14): an animal may send a real still of itself from the shared Ark ("hey sorry, I'm still
 * half asleep" and a picture of it asleep, where it is). The reply carries one fence,
 *
 *     ```animaldex-snap
 *     {"snap":"<uuid>"}
 *     ```
 *
 * and the chat shows the still (4:5), "On the Ark · 40 min ago" under it, and a tap opens the Ark on the animal. This
 * is the pure half: what the fence names, how the public read `ark_snap_v1(p_snap uuid)` is checked, the honest age,
 * where a tap goes, and a reader that asks once per snap. Nothing here is generated: the picture, its time and its
 * animal are the server's, and a missing, unknown or failed snap is simply nothing (never raw JSON, never a frame).
 *
 * Ark photos and positions are public, and so are snaps, so the read needs no sign-in (the public Supabase client).
 * iOS `AnimalChatBlocks.swift` and Android draw the same block.
 */

import {arkAboardHref, isArkAboardId} from "@/lib/ark-aboard";
import {arkMomentAgo} from "@/lib/ark-moments";
import {fillArkWords} from "@/lib/ark-words";

/** The word a client puts in `supported_visuals` to say it draws the snap block. */
export const ASK_SNAP_VISUAL = "snap";

/** The public read (migration by the server lane): `{id, capture_id, voyage_animal_id, image_url, width, height, taken_at, state}` or null. */
export const ARK_SNAP_RPC = "ark_snap_v1";

/** English fallback for the caption (`companions.ark.snap.caption`), the contract's own words. */
export const ARK_SNAP_CAPTION_EN = "On the Ark · {age}";

/** A snap as the chat draws it: the still, when it was taken, and whose it is. */
export type ArkSnap = {
    id: string;
    captureId: string | null;
    /** The Ark animal's id (`/ark?focus=`); null when the server did not say, then a tap opens the Ark plain. */
    animalId: string | null;
    imageUrl: string;
    /** The still's own size (4:5, 1080 x 1350 from the shooter); the frame is 4:5 whatever it says. */
    width: number;
    height: number;
    /** ISO time the still was taken. */
    takenAt: string;
    /** `state.activity` ("asleep", "eating", ...) when the server sent one: for assistive text, never invented here. */
    activity: string | null;
};

/** The frame's shape: 4:5 portrait (the shooter's 1080 x 1350). */
export const ARK_SNAP_ASPECT = 4 / 5;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function isArkSnapId(value: unknown): value is string {
    return typeof value === "string" && UUID.test(value.trim().toLowerCase());
}

type Json = Record<string, unknown>;

function isRecord(value: unknown): value is Json {
    return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function text(value: unknown, max: number): string | null {
    if (typeof value !== "string") return null;
    const trimmed = value.replace(/\s+/g, " ").trim();
    return trimmed ? trimmed.slice(0, max) : null;
}

/**
 * The snap a fence names: `{"snap":"<uuid>"}`, read leniently (`id`, `snap_id`, `snapId`), lower-cased. Anything that is
 * not a uuid names no snap: the model never makes one up, and a made-up id would only ask the server for nothing.
 */
export function decodeSnapFence(input: Json): string | null {
    const raw = input.snap ?? input.snap_id ?? input.snapId ?? input.id;
    return isArkSnapId(raw) ? raw.trim().toLowerCase() : null;
}

/** A picture address the page may load: http(s) only (never `javascript:` or `data:`). */
function imageUrlOf(value: unknown): string | null {
    if (typeof value !== "string") return null;
    const trimmed = value.trim();
    if (!trimmed || trimmed.length > 2048) return null;
    try {
        const url = new URL(trimmed);
        return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
    } catch {
        return null;
    }
}

function dimension(value: unknown, fallback: number): number {
    return typeof value === "number" && Number.isFinite(value) && value > 0 && value <= 10_000 ? Math.round(value) : fallback;
}

/**
 * `ark_snap_v1`'s answer, checked: null for a null (no such snap), for another snap than the one asked (`asked`), for a
 * picture that is not an http(s) address and for a missing or unreadable time (a snap with no honest age is not shown).
 * A one-row array is read as its row, as the REST layer can hand a function's row back.
 */
export function decodeArkSnap(raw: unknown, asked: string): ArkSnap | null {
    const row = Array.isArray(raw) ? raw[0] : raw;
    if (!isRecord(row)) return null;
    const id = typeof row.id === "string" ? row.id.trim().toLowerCase() : "";
    if (!isArkSnapId(id) || id !== asked.trim().toLowerCase()) return null;
    const imageUrl = imageUrlOf(row.image_url);
    if (!imageUrl) return null;
    const takenAt = typeof row.taken_at === "string" ? row.taken_at.trim() : "";
    if (!takenAt || !Number.isFinite(Date.parse(takenAt))) return null;
    const captureId = typeof row.capture_id === "string" && UUID.test(row.capture_id.trim().toLowerCase()) ? row.capture_id.trim().toLowerCase() : null;
    const animalId = text(row.voyage_animal_id, 80);
    const state = isRecord(row.state) ? row.state : null;
    return {
        id,
        captureId,
        animalId,
        imageUrl,
        width: dimension(row.width, 1080),
        height: dimension(row.height, 1350),
        takenAt,
        activity: state ? text(state.activity, 40) : null
    };
}

/**
 * The still's honest age in the reader's language ("40 min. ago", "2 hr. ago", "yesterday"): from `taken_at`, the
 * same short style the Ark's moments use. Null without a readable time. A time in the future (a clock a little off)
 * reads as the most recent minute rather than a negative age.
 */
export function arkSnapAge(takenAt: string | null | undefined, locale: string, now: number = Date.now()): string | null {
    return arkMomentAgo(takenAt ?? null, locale || "en", now);
}

/** "On the Ark · 40 min. ago": the caption template (`{age}`) filled; null without an age (no caption, never a made-up one). */
export function arkSnapCaption(template: string | null | undefined, age: string | null): string | null {
    if (!age) return null;
    return fillArkWords(template && template.includes("{age}") ? template : ARK_SNAP_CAPTION_EN, {age});
}

/**
 * What a tap opens: the Ark focused on the animal and following it (`/ark?focus=<id>&follow=1`, the link "See it in the
 * Ark" uses; the app's Link adds the locale). Without an animal the server can name, the Ark plain. Phones get the same
 * web Ark (the apps open Ark Lite on their own side).
 */
export function arkSnapHref(snap: Pick<ArkSnap, "animalId">): string {
    return snap.animalId && isArkAboardId(snap.animalId) ? arkAboardHref(snap.animalId) : "/ark";
}

/** What a screen reader says for the whole link: the animal, then the caption ("Luna. On the Ark · 2 hr. ago"); `activity` only where it is in the reader's language. */
export function arkSnapLabel(animalName: string | null | undefined, caption: string | null, activity: string | null): string {
    return [animalName?.trim() || null, caption, activity].filter(Boolean).join(". ");
}

// MARK: - The reader

/** One call of the public read: its row and any error (Supabase's own shape). */
export type ArkSnapRpc = (snapId: string) => Promise<{data: unknown; error: unknown}>;

export type ArkSnapReader = {
    /** The snap, or null for one that is missing, unknown or failed to read (never throws). */
    read(snapId: string): Promise<ArkSnap | null>;
    /** What is already known: the snap, null for one the server said is missing, undefined when not known (yet). */
    peek(snapId: string): ArkSnap | null | undefined;
};

/** A "no such snap" answer is trusted this long; a failed read is not kept at all (the next look asks again). */
export const ARK_SNAP_MISSING_MS = 60_000;

/**
 * Asks once per snap: a good answer is kept for the page's lifetime (the picture and its time never change), a "no such
 * snap" for a minute, a failed read not at all; two askers of the same snap share one call. Pure over `rpc` and `now`,
 * so it is tested without a network.
 */
export function createArkSnapReader(rpc: ArkSnapRpc, now: () => number = Date.now): ArkSnapReader {
    const known = new Map<string, ArkSnap>();
    const missing = new Map<string, number>();
    const reading = new Map<string, Promise<ArkSnap | null>>();

    const peek = (snapId: string): ArkSnap | null | undefined => {
        const id = snapId.trim().toLowerCase();
        const snap = known.get(id);
        if (snap) return snap;
        const until = missing.get(id);
        if (until !== undefined) {
            if (until > now()) return null;
            missing.delete(id);
        }
        return undefined;
    };

    const read = (snapId: string): Promise<ArkSnap | null> => {
        const id = snapId.trim().toLowerCase();
        if (!isArkSnapId(id)) return Promise.resolve(null);
        const cached = peek(id);
        if (cached !== undefined) return Promise.resolve(cached);
        const pending = reading.get(id);
        if (pending) return pending;
        const promise = Promise.resolve()
            .then(() => rpc(id))
            .then(({data, error}) => {
                // An error is a failed read: shown as nothing, asked again next time.
                if (error) return null;
                const snap = decodeArkSnap(data, id);
                if (snap) known.set(id, snap);
                else missing.set(id, now() + ARK_SNAP_MISSING_MS);
                return snap;
            })
            .catch(() => null)
            .finally(() => reading.delete(id));
        reading.set(id, promise);
        return promise;
    };

    return {read, peek};
}

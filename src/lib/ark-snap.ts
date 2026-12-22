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
 * Contract v2 adds a second form, a still being taken now (the user asked to see the animal and no still under ten
 * minutes old existed):
 *
 *     ```animaldex-snap
 *     {"request":"<uuid>"}
 *     ```
 *
 * which draws the developing slot (the still's own 4:5 frame and caption row: "Taking a photo…", "Still developing…" after 25 s),
 * asks `ark_snap_for_request_v1(p_request)` every 3 s for up to 240 s (`null` or "queued": keep asking; "done": the still;
 * "failed" or no answer in time: one quiet line, "Couldn't get a clear shot. Try again in a bit.", with "Try again" in the
 * owner's own chat; SNAP-FIX 2026-12-19, as iOS), and the optional `ark_snap_request_v1(p_capture)` the own-animal chat fires
 * once when it opens, and again for "Try again".
 *
 * Contract v2 (3)-(5): the request form may carry a `"kind"`: `"pov"` (a photo from the animal's own eyes: the same
 * placeholder, poll and still; the extra key changes nothing here) or `"clip"` (a short real film: the placeholder says
 * "Filming…", the poll goes up to 180 s, and the snap that comes back has `kind: "clip"` with a `video_url`, drawn as a
 * muted looping player like the Ark moments' clips; ARK-CLIPS 2026-12-19: a live clip is 6 s in the still's own 4:5 frame,
 * a tap opens it full screen with sound). A `{"snap":id}` that reads as a clip draws the player too.
 *
 * Contract v2 (6): a clip request may also carry `"event":"<voyage event id>"`, a replay of something the Ark recorded
 * (a meal, an escape, young born): drawn as any clip ("Filming…", the same player, 9:16), but a replay takes minutes, so its
 * wait goes up to 300 s. The done snap carries an `event_id`, which is ignored here. Any request block is the last thing in a
 * reply (the server moves it there), but one anywhere draws all the same: the thread lays a drawing out where it stands.
 *
 * Ark photos and positions are public, and so are snaps, so the reads need no sign-in (the public Supabase client).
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
/** English fallback for the placeholder while a still is being taken (`companions.ark.snap.taking`). */
export const ARK_SNAP_TAKING_EN = "Taking a photo…";
/** ...and while a clip is being filmed (`companions.ark.snap.filming`). */
export const ARK_SNAP_FILMING_EN = "Filming…";
/** The clip player's sound switch, as a screen reader says it (`companions.ark.snap.sound`). */
export const ARK_SNAP_SOUND_EN = "Sound";
/** After 25 s of taking (iOS "Still developing…"). */
export const ARK_SNAP_DEVELOPING_EN = "Still developing…";

/** v2: the read of a still being taken, by the request the reply's fence names. */
export const ARK_SNAP_FOR_REQUEST_RPC = "ark_snap_for_request_v1";
/** v2 (optional): ask for a fresh still when the own-animal chat opens. */
export const ARK_SNAP_REQUEST_RPC = "ark_snap_request_v1";
/** The placeholder asks every 3 s... */
export const ARK_SNAP_POLL_MS = 3_000;
/** ...for at most 240 s (SNAP-FIX 2026-12-19: the server's own limit is five minutes; a still that came after 2.5 minutes was dropped at 90 s), then says it missed. */
export const ARK_SNAP_POLL_MAX_MS = 240_000;
/** Filming takes longer than a still: a clip's wait goes up to 300 s. */
export const ARK_SNAP_CLIP_POLL_MAX_MS = 300_000;
/** After this long of taking, the words say it is still developing (nothing ever says "error"). */
export const ARK_SNAP_LONG_DEVELOPING_MS = 25_000;
/** A replay of a recorded event takes minutes: up to 300 s. */
export const ARK_SNAP_REPLAY_POLL_MAX_MS = 300_000;
/** A run of this many failed calls in a row (the function is missing, the network is down) ends the wait. */
export const ARK_SNAP_POLL_MAX_ERRORS = 5;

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
    /**
     * `"clip"` is a short real film (`videoUrl` is set, `imageUrl` is its poster); anything else is a still: `"self"`, `"pov"`
     * (from the animal's own eyes) or a kind a newer server adds. Stills drawn before `kind` existed read as `"self"`.
     */
    kind: "clip" | "still";
    /**
     * SNAP-ROBUST (2026-12-19): what the picture shows when it is not a plain photo of the animal (`state.sight.shown`, the
     * shooter's ladder): `burrow` (it, down in its burrow), `den` (the way into its burrow or den: it is inside), `water` (the
     * surface over it), `spot` (its spot: it is there, hidden), `portrait` (a portrait of its kind, not "now"). Null: a photo of it.
     * Its caption says which (`arkSnapCaptionFor`).
     */
    shown: ArkSnapShown | null;
    /** A clip's film (H.264 + AAC, vertical) and its poster (the poster is also `imageUrl`); null for a still. */
    videoUrl: string | null;
    posterUrl: string | null;
    /** A clip's length in seconds, when the server said. */
    seconds: number | null;
};

/** What a picture shows when it is not a plain photo of the animal; the kinds this build knows. */
export type ArkSnapShown = "burrow" | "den" | "water" | "spot" | "portrait";
const SHOWN_KINDS = new Set<string>(["burrow", "den", "water", "spot", "portrait"]);

/** The still's frame: 4:5 portrait (the shooter's 1080 x 1350). */
export const ARK_SNAP_ASPECT = 4 / 5;
/** A clip's frame: 9:16 vertical (1080 x 1920). */
export const ARK_SNAP_CLIP_ASPECT = 9 / 16;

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

/** The still being taken that a fence names: `{"request":"<uuid>"}` (also `request_id`, `requestId`), lower-cased; a uuid or nothing. */
export function decodeSnapRequestFence(input: Json): string | null {
    const raw = input.request ?? input.request_id ?? input.requestId;
    return isArkSnapId(raw) ? raw.trim().toLowerCase() : null;
}

/**
 * The `"kind"` a request fence carries: `"clip"` (filmed, not photographed), `"pov"` (a photo from the animal's eyes) or
 * null for none or one a newer server adds; the request is a request whatever it says.
 */
export function decodeSnapRequestKind(input: Json): "clip" | "pov" | null {
    const kind = typeof input.kind === "string" ? input.kind.trim().toLowerCase() : "";
    return kind === "clip" || kind === "pov" ? kind : null;
}

/**
 * The `"event"` a clip request carries: a recorded Ark event's id (a string, or a number), which makes the clip a replay.
 * Nothing is done with the id here (the server has the event), only whether there is one; null for none or an empty one.
 */
export function decodeSnapRequestEvent(input: Json): string | null {
    const raw = input.event;
    if (typeof raw === "number" && Number.isFinite(raw)) return String(raw);
    return text(raw, 80);
}

/** How a request is waited for: a photo (and a photo from its own eyes) 240 s, a clip 300 s, a replay of a recorded event 300 s. */
export type ArkSnapRequestMode = "clip" | "replay" | "pov";

/** The mode a fence's `kind` and `event` name: an event makes it a replay, whatever the kind says; none is a photo (null). */
export function arkSnapRequestMode(kind: "clip" | "pov" | null, event: string | null): ArkSnapRequestMode | null {
    if (event) return "replay";
    return kind;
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
 * `ark_snap_v1`'s answer, checked (also the `snap` object of a finished request, where no id was asked: `asked` null): null
 * for a null (no such snap), for another snap than the one asked (`asked`), for a
 * picture that is not an http(s) address and for a missing or unreadable time (a snap with no honest age is not shown).
 * A one-row array is read as its row, as the REST layer can hand a function's row back.
 */
export function decodeArkSnap(raw: unknown, asked: string | null = null): ArkSnap | null {
    const row = Array.isArray(raw) ? raw[0] : raw;
    if (!isRecord(row)) return null;
    const id = typeof row.id === "string" ? row.id.trim().toLowerCase() : "";
    if (!isArkSnapId(id) || (asked !== null && id !== asked.trim().toLowerCase())) return null;
    const kind = typeof row.kind === "string" && row.kind.trim().toLowerCase() === "clip" ? "clip" : "still";
    // A clip's poster is its picture (`image_url` = `poster_url`); a clip with no film to play is nothing.
    const videoUrl = kind === "clip" ? imageUrlOf(row.video_url) : null;
    if (kind === "clip" && !videoUrl) return null;
    const imageUrl = imageUrlOf(row.image_url) ?? (kind === "clip" ? imageUrlOf(row.poster_url) : null);
    if (!imageUrl) return null;
    const posterUrl = kind === "clip" ? imageUrlOf(row.poster_url) ?? imageUrl : null;
    const takenAt = typeof row.taken_at === "string" ? row.taken_at.trim() : "";
    if (!takenAt || !Number.isFinite(Date.parse(takenAt))) return null;
    const captureId = typeof row.capture_id === "string" && UUID.test(row.capture_id.trim().toLowerCase()) ? row.capture_id.trim().toLowerCase() : null;
    const animalId = text(row.voyage_animal_id, 80);
    const state = isRecord(row.state) ? row.state : null;
    const seconds = typeof row.seconds === "number" && Number.isFinite(row.seconds) && row.seconds > 0 && row.seconds <= 120 ? row.seconds : null;
    const shownRaw = state ? text(isRecord(state.sight) ? state.sight.shown : null, 20) ?? text(state.shown, 20) : null;
    const shown = shownRaw && SHOWN_KINDS.has(shownRaw.toLowerCase()) ? (shownRaw.toLowerCase() as ArkSnapShown) : null;
    return {
        id,
        captureId,
        animalId,
        imageUrl,
        width: dimension(row.width, 1080),
        height: dimension(row.height, kind === "clip" ? 1920 : 1350),
        takenAt,
        activity: state ? text(state.activity, 40) : null,
        kind,
        shown,
        videoUrl,
        posterUrl,
        seconds
    };
}

/** English fallback for "a moment ago" (a picture under 45 s old; iOS `ArkSnapCopy.age`). */
export const ARK_SNAP_MOMENT_EN = "a moment ago";
/** A picture younger than this reads "a moment ago". */
export const ARK_SNAP_MOMENT_S = 45;

/**
 * The still's honest age in the reader's language, the way the app says it ("a moment ago" under 45 s, "40 minutes ago", "3 hours
 * ago", "yesterday", "2 days ago"; iOS `ArkSnapCopy.age`, the system's own relative-date words in the long style): from
 * `taken_at`. Null without a readable time. A time in the future (a clock a little off) reads as "a moment ago" rather than a
 * negative age. `moment` is the reader's word for "a moment ago" (English without it).
 */
export function arkSnapAge(takenAt: string | null | undefined, locale: string, now: number = Date.now(), moment?: string | null): string | null {
    if (!takenAt) return null;
    const at = Date.parse(takenAt);
    if (!Number.isFinite(at)) return null;
    const seconds = Math.max(0, Math.round((now - at) / 1000));
    if (seconds < ARK_SNAP_MOMENT_S) return moment && moment.trim() ? moment : ARK_SNAP_MOMENT_EN;
    let format: Intl.RelativeTimeFormat;
    try {
        format = new Intl.RelativeTimeFormat(locale || "en", {numeric: "auto", style: "long"});
    } catch {
        format = new Intl.RelativeTimeFormat("en", {numeric: "auto", style: "long"});
    }
    if (seconds < 3600) return format.format(-Math.max(1, Math.round(seconds / 60)), "minute");
    if (seconds < 86400) return format.format(-Math.round(seconds / 3600), "hour");
    return format.format(-Math.round(seconds / 86400), "day");
}

/**
 * When a message in the animal's chat came, the way the app says it after "From the Ark" (iOS `Date.relativeTimestamp`, owner 2026-12-21:
 * "FROM THE ARK · 2 hours ago"): "a moment ago" under 45 s, then the browser's own relative words in the long style, in whole minutes, hours,
 * days, then weeks, months and years once it is that old. Null without a readable time. `moment`: the reader's "a moment ago".
 */
export function arkMessageAge(createdAt: string | null | undefined, locale: string, now: number = Date.now(), moment?: string | null): string | null {
    if (!createdAt) return null;
    const at = Date.parse(createdAt);
    if (!Number.isFinite(at)) return null;
    const days = Math.max(0, now - at) / 86_400_000;
    if (days < 7) return arkSnapAge(createdAt, locale, now, moment);
    let format: Intl.RelativeTimeFormat;
    try {
        format = new Intl.RelativeTimeFormat(locale || "en", {numeric: "auto", style: "long"});
    } catch {
        format = new Intl.RelativeTimeFormat("en", {numeric: "auto", style: "long"});
    }
    if (days < 30) return format.format(-Math.round(days / 7), "week");
    if (days < 365) return format.format(-Math.round(days / 30), "month");
    return format.format(-Math.round(days / 365), "year");
}

/** "On the Ark · 40 minutes ago": the caption template (`{age}`) filled; null without an age (no caption, never a made-up one). */
export function arkSnapCaption(template: string | null | undefined, age: string | null): string | null {
    if (!age) return null;
    return fillArkWords(template && template.includes("{age}") ? template : ARK_SNAP_CAPTION_EN, {age});
}

/** English fallbacks of the words the caption and the spoken label use (the reader's are `snap*` match words). */
export const ARK_SNAP_PLACE_EN = "Where I am · {age}";
export const ARK_SNAP_PORTRAIT_EN = "A portrait of my kind";

/** Where it is, not it: the way into its den, the water over it, its spot (SNAP-ROBUST). */
export function arkSnapShowsItsPlace(snap: Pick<ArkSnap, "shown">): boolean {
    return snap.shown === "den" || snap.shown === "water" || snap.shown === "spot";
}

/** A portrait of its kind: never "now" (SNAP-ROBUST). */
export function arkSnapIsPortrait(snap: Pick<ArkSnap, "shown">): boolean {
    return snap.shown === "portrait";
}

/**
 * SNAP-ROBUST: the caption says what the picture is. A photo of it (or of it down in its burrow): "On the Ark · 40 minutes ago";
 * its place, not it (the way into its den, the water over it, its spot): "Where I am · a moment ago"; a portrait of its kind:
 * "A portrait of my kind", no age. Null when there is no age to say (a portrait needs none).
 */
export function arkSnapCaptionFor(
    snap: Pick<ArkSnap, "shown" | "takenAt">,
    words: {caption?: string | null; place?: string | null; portrait?: string | null; moment?: string | null},
    locale: string,
    now: number = Date.now()
): string | null {
    if (arkSnapIsPortrait(snap)) return words.portrait && words.portrait.trim() ? words.portrait : ARK_SNAP_PORTRAIT_EN;
    const age = arkSnapAge(snap.takenAt, locale, now, words.moment);
    if (arkSnapShowsItsPlace(snap)) {
        return age ? fillArkWords(words.place && words.place.includes("{age}") ? words.place : ARK_SNAP_PLACE_EN, {age}) : null;
    }
    return arkSnapCaption(words.caption, age);
}

/** The frame a picture is drawn in: 4:5, or 9:16 for a film the row says is that tall (a replay). */
export function arkSnapDisplayAspect(snap: Pick<ArkSnap, "kind" | "width" | "height">): number {
    return snap.kind === "clip" && snap.width > 0 && snap.height / snap.width > 1.5 ? ARK_SNAP_CLIP_ASPECT : ARK_SNAP_ASPECT;
}

/** Drawn in the tall 9:16 frame (a replay), not the photo's 4:5. */
export function arkSnapIsTall(snap: Pick<ArkSnap, "kind" | "width" | "height">): boolean {
    return arkSnapDisplayAspect(snap) < ARK_SNAP_ASPECT;
}

/** A film's length as a clock reads it ("0:06"); null when the row has none. */
export function arkSnapFilmLength(seconds: number | null | undefined): string | null {
    if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds <= 0) return null;
    const whole = Math.round(seconds);
    return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

/** What a screen reader says for the block (iOS `ArkSnapCopy.spoken`): "A real photo of Luna on the Ark. On the Ark · 40 minutes ago". */
export function arkSnapSpoken(
    snap: Pick<ArkSnap, "shown" | "kind" | "videoUrl">,
    animalName: string | null | undefined,
    caption: string | null,
    words: {photoOf?: string | null; photoOfIt?: string | null; videoOf?: string | null; videoOfIt?: string | null; placeOf?: string | null}
): string {
    if (arkSnapIsPortrait(snap)) return caption ?? words.photoOfIt ?? "A real photo of it on the Ark";
    const name = animalName?.trim() ?? "";
    const video = snap.kind === "clip" && Boolean(snap.videoUrl);
    let who: string;
    if (arkSnapShowsItsPlace(snap) && name) who = fillArkWords(words.placeOf ?? "A real photo of where {name} is on the Ark", {name});
    else if (name) who = fillArkWords((video ? words.videoOf : words.photoOf) ?? (video ? "A real video of {name} on the Ark" : "A real photo of {name} on the Ark"), {name});
    else who = (video ? words.videoOfIt : words.photoOfIt) ?? (video ? "A real video of it on the Ark" : "A real photo of it on the Ark");
    return [who, caption].filter(Boolean).join(". ");
}

/** "Taking a photo…" in the reader's language (the template without a word falls back to English). */
export function arkSnapTaking(words: string | null | undefined): string {
    return words && words.trim() ? words : ARK_SNAP_TAKING_EN;
}

/** "Filming…" in the reader's language (no word falls back to English). */
export function arkSnapFilming(words: string | null | undefined): string {
    return words && words.trim() ? words : ARK_SNAP_FILMING_EN;
}

/** The placeholder's words for a request: "Filming…" for a clip or a replay, "Taking a photo…" for a still (a photo from its own eyes too). */
export function arkSnapPendingLabel(mode: ArkSnapRequestMode | null, words: {taking?: string | null; filming?: string | null}): string {
    return mode === "clip" || mode === "replay" ? arkSnapFilming(words.filming) : arkSnapTaking(words.taking);
}

/** The sound switch's name for a screen reader. */
export function arkSnapSoundLabel(word: string | null | undefined): string {
    return word && word.trim() ? word : ARK_SNAP_SOUND_EN;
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

// MARK: - A still being taken (contract v2)

/** What `ark_snap_for_request_v1` said, as the placeholder acts on it. */
export type ArkSnapRequestState = {state: "pending"} | {state: "failed"} | {state: "done"; snap: ArkSnap};

/**
 * `ark_snap_for_request_v1(p_request)`'s answer: null (the row is not written yet, the first seconds) and "queued" keep
 * the placeholder waiting; "done" carries the still (the `ark_snap_v1` object; one that cannot be read is a failure);
 * "failed" ends it. A status this build does not know (a newer server) waits, and the 90 s end it.
 */
export function decodeArkSnapForRequest(raw: unknown): ArkSnapRequestState {
    const row = Array.isArray(raw) ? raw[0] : raw;
    if (!isRecord(row)) return {state: "pending"};
    const status = typeof row.status === "string" ? row.status.trim().toLowerCase() : "";
    if (status === "failed") return {state: "failed"};
    if (status === "done") {
        const snap = decodeArkSnap(row.snap, null);
        return snap ? {state: "done", snap} : {state: "failed"};
    }
    return {state: "pending"};
}

type Wait = (ms: number) => Promise<void>;

const wait: Wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export type ArkSnapPollOptions = {
    intervalMs?: number;
    timeoutMs?: number;
    now?: () => number;
    sleep?: Wait;
    maxErrors?: number;
};

/**
 * Asks for the still every `intervalMs` (3 s) until it is done, has failed, or `timeoutMs` (90 s) has passed: the
 * still, or null for everything else (the placeholder then goes and nothing is drawn). Calls that fail count: a run of
 * `maxErrors` in a row (the function is not there, the network is down) ends the wait; a single hiccup does not.
 * Never throws. The clock and the wait are the page's own (`Date.now`, `setTimeout`), so fake timers drive it in tests.
 */
export async function pollArkSnapRequest(requestId: string, rpc: ArkSnapRpc, options: ArkSnapPollOptions = {}): Promise<ArkSnap | null> {
    const interval = options.intervalMs ?? ARK_SNAP_POLL_MS;
    const timeout = options.timeoutMs ?? ARK_SNAP_POLL_MAX_MS;
    const now = options.now ?? Date.now;
    const sleep = options.sleep ?? wait;
    const maxErrors = options.maxErrors ?? ARK_SNAP_POLL_MAX_ERRORS;
    const id = requestId.trim().toLowerCase();
    if (!isArkSnapId(id)) return null;
    const started = now();
    let errors = 0;
    for (;;) {
        let outcome: ArkSnapRequestState = {state: "pending"};
        try {
            const {data, error} = await rpc(id);
            if (error) errors += 1;
            else {
                errors = 0;
                outcome = decodeArkSnapForRequest(data);
            }
        } catch {
            errors += 1;
        }
        if (outcome.state === "done") return outcome.snap;
        if (outcome.state === "failed" || errors >= maxErrors) return null;
        // The next ask would land after the 90 s: that is the end.
        if (now() - started + interval > timeout) return null;
        await sleep(interval);
    }
}

/** How long a request of this mode is waited for. */
export function arkSnapPollMax(mode: ArkSnapRequestMode | null): number {
    return mode === "replay" ? ARK_SNAP_REPLAY_POLL_MAX_MS : mode === "clip" ? ARK_SNAP_CLIP_POLL_MAX_MS : ARK_SNAP_POLL_MAX_MS;
}

export type ArkSnapRequestReader = {
    /**
     * The still (or clip) the request became, or null (failed, timed out, never there). One poll per request, shared by every
     * asker; a clip's goes up to 180 s, a replay's to 300 s, a still's to 90 s.
     */
    read(requestId: string, mode?: ArkSnapRequestMode | null): Promise<ArkSnap | null>;
    /** What is already known: the still, null for a request that ended with nothing, undefined when not known (yet). */
    peek(requestId: string): ArkSnap | null | undefined;
};

/**
 * Polls once per request: a finished still is kept for the page's lifetime (it never changes), an ended-with-nothing
 * request for a minute, a poll already running is shared. Pure over `rpc` and the options, so it is tested without a network.
 */
export function createArkSnapRequestReader(rpc: ArkSnapRpc, options: ArkSnapPollOptions = {}): ArkSnapRequestReader {
    const now = options.now ?? Date.now;
    const done = new Map<string, ArkSnap>();
    const ended = new Map<string, number>();
    const polling = new Map<string, Promise<ArkSnap | null>>();

    const peek = (requestId: string): ArkSnap | null | undefined => {
        const id = requestId.trim().toLowerCase();
        const snap = done.get(id);
        if (snap) return snap;
        const until = ended.get(id);
        if (until !== undefined) {
            if (until > now()) return null;
            ended.delete(id);
        }
        return undefined;
    };

    const read = (requestId: string, mode: ArkSnapRequestMode | null = null): Promise<ArkSnap | null> => {
        const id = requestId.trim().toLowerCase();
        if (!isArkSnapId(id)) return Promise.resolve(null);
        const known = peek(id);
        if (known !== undefined) return Promise.resolve(known);
        const running = polling.get(id);
        if (running) return running;
        const promise = pollArkSnapRequest(id, rpc, {...options, timeoutMs: options.timeoutMs ?? arkSnapPollMax(mode)})
            .then((snap) => {
                if (snap) done.set(id, snap);
                else ended.set(id, now() + ARK_SNAP_MISSING_MS);
                return snap;
            })
            .finally(() => polling.delete(id));
        polling.set(id, promise);
        return promise;
    };

    return {read, peek};
}

// MARK: - Asking for a fresh still when the chat opens (optional)

/** `ark_snap_request_v1`'s answer: `fresh` (a still under 10 min old exists), `queued`, `limited`, `off`, `not_aboard`. */
export type ArkSnapRequestAnswer = {
    status: "fresh" | "queued" | "limited" | "off" | "not_aboard";
    requestId: string | null;
    snapId: string | null;
};

const REQUEST_STATUSES = new Set(["fresh", "queued", "limited", "off", "not_aboard"]);

/** The answer, read leniently: null for anything that is not one of the five statuses (nothing is drawn from it either way). */
export function decodeArkSnapRequestAnswer(raw: unknown): ArkSnapRequestAnswer | null {
    const row = Array.isArray(raw) ? raw[0] : raw;
    if (!isRecord(row)) return null;
    const status = typeof row.status === "string" ? row.status.trim().toLowerCase() : "";
    if (!REQUEST_STATUSES.has(status)) return null;
    const requestId = isArkSnapId(row.request_id) ? row.request_id.trim().toLowerCase() : null;
    const snapId = isArkSnapId(row.snap_id) ? row.snap_id.trim().toLowerCase() : null;
    return {status: status as ArkSnapRequestAnswer["status"], requestId, snapId};
}

/** SNAP-FIX "Try again": what a retry's `ark_snap_request_v1` answered: a still from the last half hour already there, or a new one being taken. */
export type ArkSnapRetry = {kind: "snap"; id: string} | {kind: "request"; id: string};

/**
 * `{status: fresh|queued, snap_id?, request_id?}` read as the block's new source (as iOS `ArkSnapRetry.decode`); null for anything
 * else (limited, off, not aboard, unreadable): then the person is told nothing new and may tap again.
 */
export function decodeArkSnapRetry(raw: unknown): ArkSnapRetry | null {
    const answer = decodeArkSnapRequestAnswer(raw);
    if (!answer) return null;
    if (answer.status === "fresh") {
        if (answer.snapId) return {kind: "snap", id: answer.snapId};
        if (answer.requestId) return {kind: "request", id: answer.requestId};
        return null;
    }
    if (answer.status === "queued") return answer.requestId ? {kind: "request", id: answer.requestId} : null;
    return null;
}

/** Asks for a new photo of the owner's own animal ("Try again"); null when it cannot (no cooldown here: a tap is a tap). Never throws. */
export async function retryArkSnap(rpc: (captureId: string) => Promise<{data: unknown; error: unknown}>, captureId: string): Promise<ArkSnapRetry | null> {
    const id = captureId.trim().toLowerCase();
    if (!isArkSnapId(id)) return null;
    try {
        const {data, error} = await rpc(id);
        return error ? null : decodeArkSnapRetry(data);
    } catch {
        return null;
    }
}

/** A function that is not there yet (the migration is not applied), as PostgREST and Postgres say it. */
export function isMissingArkSnapFunction(error: unknown): boolean {
    if (!isRecord(error)) return false;
    const code = typeof error.code === "string" ? error.code : "";
    const message = typeof error.message === "string" ? error.message : "";
    return code === "PGRST202" || code === "42883" || /could not find the function|function .* does not exist/i.test(message);
}

/** A card's second ask inside this long is the same chat open (a remount, a strict-mode double run). */
export const ARK_SNAP_REQUEST_COOLDOWN_MS = 30_000;

export type ArkSnapRequester = {
    /** Asks once for this card; null when nothing was asked or nothing readable came back. Never throws. */
    request(captureId: string): Promise<ArkSnapRequestAnswer | null>;
    /** True once the server said `off` (not let in) or has no such function: nothing more is asked this page. */
    readonly stopped: boolean;
};

/**
 * Fire-and-forget on chat open: one call per card per open (a repeat inside 30 s is the same open), and once the server
 * says `off` (the switch is off and this person is not a tester) or does not have the function, nothing more is asked
 * for the rest of the page. Nothing is drawn from the answer: the chat function asks for a fresh still on its own.
 * Pure over `rpc`, so it is tested without a network.
 */
export function createArkSnapRequester(rpc: (captureId: string) => Promise<{data: unknown; error: unknown}>, now: () => number = Date.now): ArkSnapRequester {
    let stopped = false;
    const asked = new Map<string, number>();

    const request = async (captureId: string): Promise<ArkSnapRequestAnswer | null> => {
        const id = captureId.trim().toLowerCase();
        if (stopped || !isArkSnapId(id)) return null;
        const last = asked.get(id);
        if (last !== undefined && now() - last < ARK_SNAP_REQUEST_COOLDOWN_MS) return null;
        asked.set(id, now());
        try {
            const {data, error} = await rpc(id);
            if (error) {
                if (isMissingArkSnapFunction(error)) stopped = true;
                return null;
            }
            const answer = decodeArkSnapRequestAnswer(data);
            if (answer?.status === "off") stopped = true;
            return answer;
        } catch {
            return null;
        }
    };

    return {
        request,
        get stopped() {
            return stopped;
        }
    };
}

import type {ArkMomentsWords} from "@/lib/ark-phase2-words";

/**
 * The "Moments" strip on the owner's capture card (3.4 round 3, server `capture_videos_v1`): every video of the card's
 * animal, newest first: Ark moment clips, its story clips, the card's lesson video, videos the owner uploaded. This file
 * is the pure part: decode the server's rows, say what to sign, shape what the page gets, and the free / Pro rule.
 *
 * SPEC: everyone sees every poster; the NEWEST clip plays for free; older clips play only for a verified Pro (tapping
 * one without Pro opens the paywall, "Watch with Pro").
 */

export const CAPTURE_VIDEO_KINDS = ["moment", "story", "lesson", "upload"] as const;
export type CaptureVideoKind = (typeof CAPTURE_VIDEO_KINDS)[number];

/** The private buckets the server's lesson / upload rows point into; nothing else is ever signed. */
export const CAPTURE_VIDEO_SIGN_BUCKETS: Record<"lesson" | "upload", string> = {
    lesson: "species-explainer-clips",
    upload: "capture-media"
};
/** How long a signed URL the strip is given stays valid. */
export const CAPTURE_VIDEO_SIGN_SECONDS = 60 * 60;
/** The most videos one answer carries (newest first); bounds the signing. */
export const CAPTURE_VIDEOS_MAX = 30;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isCaptureVideoCaptureId(value: unknown): value is string {
    return typeof value === "string" && UUID.test(value);
}

const text = (value: unknown): string | null => (typeof value === "string" && value.trim() ? value.trim() : null);
const httpsUrl = (value: unknown): string | null => {
    const url = text(value);
    return url && /^https:\/\/[^\s]+$/i.test(url) ? url : null;
};

/** One `capture_videos_v1` row, decoded (snake_case in, camelCase out). */
export type CaptureVideoRow = {
    id: string;
    kind: CaptureVideoKind;
    captureId: string | null;
    videoUrl: string | null;
    posterUrl: string | null;
    storageBucket: string | null;
    storagePath: string | null;
    posterBucket: string | null;
    posterPath: string | null;
    seconds: number | null;
    createdAt: string;
    caption: string | null;
    detail: Record<string, unknown> | null;
    shareUrl: string | null;
    isPublic: boolean;
};

/** One row, or null when it has no id, an unknown kind or no date. */
export function decodeCaptureVideoRow(raw: unknown): CaptureVideoRow | null {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const row = raw as Record<string, unknown>;
    const id = text(row.id);
    const kind = CAPTURE_VIDEO_KINDS.find((value) => value === row.kind);
    const createdAt = text(row.created_at);
    if (!id || !UUID.test(id) || !kind || !createdAt || !Number.isFinite(Date.parse(createdAt))) return null;
    // numeric arrives as a number or, through some clients, a string.
    const seconds = typeof row.seconds === "string" ? Number(row.seconds) : row.seconds;
    const detail = row.detail && typeof row.detail === "object" && !Array.isArray(row.detail) ? row.detail as Record<string, unknown> : null;
    const captureId = text(row.capture_id);
    return {
        id: id.toLowerCase(),
        kind,
        captureId: captureId && UUID.test(captureId) ? captureId.toLowerCase() : null,
        videoUrl: httpsUrl(row.video_url) ?? httpsUrl(detail?.video_url),
        posterUrl: httpsUrl(row.poster_url) ?? httpsUrl(detail?.poster_url),
        storageBucket: text(row.storage_bucket),
        storagePath: text(row.storage_path),
        posterBucket: text(row.poster_bucket),
        posterPath: text(row.poster_path),
        seconds: typeof seconds === "number" && Number.isFinite(seconds) && seconds > 0 ? seconds : null,
        createdAt,
        caption: text(row.caption),
        detail,
        shareUrl: httpsUrl(row.share_url),
        isPublic: row.is_public === true
    };
}

/** Newest first (the server's order, kept honest); equal dates by id so the order never flickers. */
export function sortCaptureVideoRows<T extends {createdAt: string; id: string}>(rows: readonly T[]): T[] {
    return [...rows].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

export type CaptureVideoSignTarget = {bucket: string; path: string};

function safePath(path: string | null): string | null {
    if (!path || path.startsWith("/") || path.split("/").some((part) => part === ".." || part === "")) return null;
    return path;
}

/**
 * What the server must sign for this row: a lesson video (private `species-explainer-clips`, no poster) or an uploaded
 * video (private `capture-media`, and its poster when stored). Only those two buckets, only paths the RPC returned,
 * and nothing for a row that already has a public https URL.
 */
export function captureVideoSignTargets(row: CaptureVideoRow): {play: CaptureVideoSignTarget | null; poster: CaptureVideoSignTarget | null} {
    if (row.kind !== "lesson" && row.kind !== "upload") return {play: null, poster: null};
    const bucket = CAPTURE_VIDEO_SIGN_BUCKETS[row.kind];
    const path = safePath(row.storagePath);
    const posterPath = safePath(row.posterPath);
    return {
        play: !row.videoUrl && path && row.storageBucket === bucket ? {bucket, path} : null,
        poster: !row.posterUrl && posterPath && row.posterBucket === bucket ? {bucket, path: posterPath} : null
    };
}

/** One video as the page gets it (`/api/app/capture-videos`). */
export type CaptureVideo = {
    id: string;
    kind: CaptureVideoKind;
    playUrl: string;
    posterUrl: string | null;
    seconds: number | null;
    createdAt: string;
    caption: string | null;
    powerName: string | null;
    powerLine: string | null;
    speciesName: string | null;
    shareUrl: string | null;
    isPublic: boolean;
};

/** The video for a row, with the URLs signed for it (`signed`); null when there is nothing to play. */
export function captureVideoFromRow(row: CaptureVideoRow, signed: {playUrl?: string | null; posterUrl?: string | null} = {}): CaptureVideo | null {
    const playUrl = row.videoUrl ?? httpsUrl(signed.playUrl);
    if (!playUrl) return null;
    const moment = row.kind === "moment";
    return {
        id: row.id,
        kind: row.kind,
        playUrl,
        posterUrl: row.posterUrl ?? httpsUrl(signed.posterUrl),
        seconds: row.seconds,
        createdAt: row.createdAt,
        caption: row.caption,
        // A moment has no caption: its words come from `detail` (the moment cards' fields).
        powerName: moment ? text(row.detail?.power_name) : null,
        powerLine: moment ? text(row.detail?.power_line) : null,
        speciesName: moment ? text(row.detail?.species_name) : null,
        shareUrl: row.shareUrl,
        isPublic: row.isPublic
    };
}

/** One video of the API's answer, or null (the browser trusts nothing it did not shape itself). */
export function decodeCaptureVideo(raw: unknown): CaptureVideo | null {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const v = raw as Record<string, unknown>;
    const id = text(v.id);
    const kind = CAPTURE_VIDEO_KINDS.find((value) => value === v.kind);
    const playUrl = httpsUrl(v.playUrl);
    const createdAt = text(v.createdAt);
    if (!id || !kind || !playUrl || !createdAt || !Number.isFinite(Date.parse(createdAt))) return null;
    return {
        id,
        kind,
        playUrl,
        posterUrl: httpsUrl(v.posterUrl),
        seconds: typeof v.seconds === "number" && Number.isFinite(v.seconds) && v.seconds > 0 ? v.seconds : null,
        createdAt,
        caption: text(v.caption),
        powerName: text(v.powerName),
        powerLine: text(v.powerLine),
        speciesName: text(v.speciesName),
        shareUrl: httpsUrl(v.shareUrl),
        isPublic: v.isPublic === true
    };
}

/** The API's answer; `available: false` (signed out, no function yet, a failure) hides the strip. */
export function decodeCaptureVideosBody(raw: unknown): {available: boolean; videos: CaptureVideo[]} {
    const body = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : null;
    if (!body || body.available !== true || !Array.isArray(body.videos)) return {available: false, videos: []};
    const videos = body.videos.map(decodeCaptureVideo).filter((video): video is CaptureVideo => video !== null);
    return {available: true, videos: sortCaptureVideoRows(videos)};
}

/** The server's "function is not there" (before the migration is applied): hide the strip, no retry storm. */
export function isMissingCaptureVideosFunction(error: {code?: string | null; message?: string | null} | null | undefined): boolean {
    if (!error) return false;
    const message = error.message ?? "";
    return error.code === "PGRST202" || error.code === "42883" || /capture_videos_v1/.test(message) && /does not exist|could not find/i.test(message);
}

/** The session is not (or no longer) signed in: the RPC raises `not_authenticated` (28000). */
export function isCaptureVideosNotSignedIn(error: {code?: string | null; message?: string | null} | null | undefined): boolean {
    return Boolean(error) && (error?.code === "28000" || /not_authenticated/.test(error?.message ?? ""));
}

export type CaptureVideoAccess = "play" | "pro";

/**
 * The free / Pro rule: the newest clip (index 0 of the newest-first list) plays for everyone; an older clip plays only
 * when the viewer is a verified Pro. `pro` is `null` while unknown (not read yet, signed out): treated as not Pro, so an
 * older clip opens the paywall rather than the player.
 */
export function captureVideoAccess(index: number, pro: boolean | null): CaptureVideoAccess {
    return index <= 0 || pro === true ? "play" : "pro";
}

export function captureVideoKindLabel(kind: CaptureVideoKind, words: Pick<ArkMomentsWords, "kindMoment" | "kindStory" | "kindLesson" | "kindUpload">): string {
    return kind === "moment" ? words.kindMoment : kind === "story" ? words.kindStory : kind === "lesson" ? words.kindLesson : words.kindUpload;
}

/**
 * What the player says under a clip: its caption (a story's message, a lesson's hook line, an upload's card title); a
 * moment has none, so it is the species and "{power}: {line}". Never empty: the kind's label stands in.
 */
export function captureVideoText(video: CaptureVideo, words: Pick<ArkMomentsWords, "kindMoment" | "kindStory" | "kindLesson" | "kindUpload">): {title: string; line: string | null} {
    const label = captureVideoKindLabel(video.kind, words);
    if (video.kind === "moment") {
        const power = video.powerName ? (video.powerLine ? `${video.powerName}: ${video.powerLine}` : video.powerName) : null;
        return {title: video.speciesName ?? video.caption ?? label, line: power};
    }
    return {title: video.caption ?? video.speciesName ?? label, line: null};
}

/** "0:12" for a clip's length; null when unknown. */
export function formatClipSeconds(seconds: number | null | undefined): string | null {
    if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds <= 0) return null;
    const whole = Math.max(1, Math.round(seconds));
    return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

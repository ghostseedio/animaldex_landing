/**
 * 3.4 Phase 2 P3c: the web pages of one video of an animal (`capture_video_public_v1` / `capture_video_v1`, migration
 * 20270121110000_capture_videos.sql). Pure helpers, no I/O: the row the server answers, which URL plays it, the words
 * of the page, and the page's metadata. The pages (`/videos/ark-moment/<id>`, `/videos/card-video/<id>`,
 * `/app/videos/<id>`) and the video sitemap build on these.
 *
 * One row shape for every video: `id, kind ('moment'|'story'|'lesson'|'upload'), capture_id, video_url, poster_url,
 * storage_bucket, storage_path, poster_bucket, poster_path, seconds, created_at, caption, detail, share_url, is_public`.
 * A moment's `detail` is the same item `discover_feed_ark_moments_v1` serves (without `slot`, plus `page_url`), so the
 * Discover card's own parser and words make its sentence here too.
 */

import type {Metadata} from "next";
import {templateSafeTitle} from "@/lib/brand-title";
import {
    arkMomentCaption,
    parseArkMoment,
    type ArkMoment,
    type ArkMomentWords
} from "@/lib/ark-moments";
import {ARK_VIDEOPAGE_WORDS_EN, type ArkMomentsWords, type ArkVideoPageWords} from "@/lib/ark-phase2-words";
import {fillPluralWords} from "@/lib/plural-words";

export const CAPTURE_VIDEO_KINDS = ["moment", "story", "lesson", "upload"] as const;
export type CaptureVideoKind = (typeof CAPTURE_VIDEO_KINDS)[number];

export type CaptureVideoRow = {
    id: string;
    kind: CaptureVideoKind;
    captureId: string | null;
    /** The public URL of a moment or story clip; null for a lesson or an upload (private buckets). */
    videoUrl: string | null;
    posterUrl: string | null;
    storageBucket: string | null;
    storagePath: string | null;
    posterBucket: string | null;
    posterPath: string | null;
    seconds: number | null;
    createdAt: string | null;
    caption: string | null;
    detail: Record<string, unknown>;
    shareUrl: string | null;
    isPublic: boolean;
};

/** The answer "the film is there" is kept this long: as long as the moment page itself (its `revalidate`). */
export const FILM_CHECK_SECONDS = 600;

/**
 * False only when storage says the public file is not there (400 or 404). Older moment clips were pruned from storage
 * while their pages stayed listed; a video page is not served, and not in the sitemap, without its film. Anything else
 * (a slow or failing request) keeps the page.
 *
 * Never `cache: "no-store"` here: /videos/ark-moment/<id> is a stored page, and Next 13.5 answers its first visitor
 * with an error 500 ("Page changed from static to dynamic at runtime") when it meets such a request while drawing.
 */
export async function publicFileIsThere(url: string, fetcher: typeof fetch = fetch): Promise<boolean> {
    try {
        const response = await fetcher(url, {method: "HEAD", next: {revalidate: FILM_CHECK_SECONDS}, signal: AbortSignal.timeout(5_000)});
        return response.status !== 400 && response.status !== 404;
    } catch {
        return true;
    }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A UUID in lower case, or null (a page id from the URL is checked before it reaches the database). */
export function videoIdOf(value: unknown): string | null {
    return typeof value === "string" && UUID.test(value.trim()) ? value.trim().toLowerCase() : null;
}

const str = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : null);
const httpsUrl = (value: unknown) => {
    const text = str(value);
    return text && /^https:\/\/[^\s]+$/i.test(text) ? text : null;
};

/** One row of the five reads; null when it is not a video row this page knows. */
export function parseCaptureVideoRow(raw: unknown): CaptureVideoRow | null {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const r = raw as Record<string, unknown>;
    const id = videoIdOf(r.id);
    const kind = str(r.kind);
    if (!id || !kind || !(CAPTURE_VIDEO_KINDS as readonly string[]).includes(kind)) return null;
    // numeric arrives as a number or, through some clients, a string.
    const seconds = typeof r.seconds === "string" ? Number(r.seconds) : r.seconds;
    const created = str(r.created_at);
    const detail = r.detail && typeof r.detail === "object" && !Array.isArray(r.detail) ? (r.detail as Record<string, unknown>) : {};
    return {
        id,
        kind: kind as CaptureVideoKind,
        captureId: videoIdOf(r.capture_id),
        videoUrl: httpsUrl(r.video_url),
        posterUrl: httpsUrl(r.poster_url),
        storageBucket: str(r.storage_bucket),
        storagePath: str(r.storage_path),
        posterBucket: str(r.poster_bucket),
        posterPath: str(r.poster_path),
        seconds: typeof seconds === "number" && Number.isFinite(seconds) && seconds > 0 ? seconds : null,
        createdAt: created && Number.isFinite(Date.parse(created)) ? created : null,
        caption: str(r.caption),
        detail,
        shareUrl: httpsUrl(r.share_url),
        isPublic: r.is_public === true
    };
}

/** What a one-video RPC answered: its row (the first, as the RPC returns at most one), or null for none. */
export function captureVideoRowFromRpc(data: unknown): CaptureVideoRow | null {
    const first = Array.isArray(data) ? data[0] : data;
    return parseCaptureVideoRow(first);
}

// ---- which URL plays

/** The private buckets a video's file may be signed from. Anything else the row names is not signed. */
export const SIGNABLE_VIDEO_BUCKETS: readonly string[] = ["species-explainer-clips", "capture-media"];

export type CaptureVideoSource =
    | {mode: "public"; url: string; posterUrl: string | null}
    | {mode: "private"; bucket: string; path: string; posterBucket: string | null; posterPath: string | null};

const safePath = (value: string | null) =>
    value !== null && value.length <= 600 && !value.startsWith("/") && !value.split("/").some((part) => part === ".." || part === "") ? value : null;

/**
 * How to play a row: a moment or story clip has its own public URL; a lesson or an upload is a file in a private bucket
 * that the server signs, and only after the RPC returned the row for this viewer. A bucket or path the pages do not
 * sign gives null (no video).
 */
export function captureVideoSource(row: CaptureVideoRow): CaptureVideoSource | null {
    if (row.videoUrl) return {mode: "public", url: row.videoUrl, posterUrl: row.posterUrl};
    const path = safePath(row.storagePath);
    if (!row.storageBucket || !SIGNABLE_VIDEO_BUCKETS.includes(row.storageBucket) || !path) return null;
    const posterPath = safePath(row.posterPath);
    const posterOk = row.posterBucket !== null && SIGNABLE_VIDEO_BUCKETS.includes(row.posterBucket) && posterPath !== null;
    return {
        mode: "private",
        bucket: row.storageBucket,
        path,
        posterBucket: posterOk ? row.posterBucket : null,
        posterPath: posterOk ? posterPath : null
    };
}

// ---- paths

export const arkMomentVideoPath = (id: string) => `/videos/ark-moment/${id}`;
export const cardVideoPath = (id: string) => `/videos/card-video/${id}`;
export const appVideoPath = (id: string) => `/app/videos/${id}`;
/** The public page of a card (the shared post). */
export const cardPostPath = (captureId: string) => `/p/${captureId}`;

/**
 * A published public Ark moment clip (the row of `/videos/ark-moment/<id>`): a moment of the public tier whose page the
 * server names (`page_url`, set only for a published public moment with a clip).
 */
export function isPublishedMomentRow(row: CaptureVideoRow): boolean {
    if (row.kind !== "moment") return false;
    const pageUrl = str(row.detail.page_url) ?? row.shareUrl;
    return row.detail.tier === "public" && pageUrl !== null && pageUrl.includes("/videos/ark-moment/");
}

// ---- words

export type VideoPageContent = {
    title: string;
    /** The small label above the title ("In the Ark", "Lesson video"); null for none. */
    kindLabel: string | null;
    /** Paragraphs under the title: the moment's sentence and facts, or the caption. */
    lines: string[];
    /** "{power}: {line}", or the Power's name alone; null without a Power. */
    powerLine: string | null;
    /** `/ark?focus=<animal>` (or `/ark`) for a moment; null for any other video. */
    arkHref: string | null;
    /** Search / link-preview text: the lines and the Power line. */
    description: string;
};

/** The moment item inside a video row's `detail`, parsed the way a Discover card parses it. */
export function momentFromVideoRow(row: CaptureVideoRow): ArkMoment | null {
    return parseArkMoment({...row.detail, moment_id: row.detail.moment_id ?? row.id});
}

function powerLineOf(detail: Record<string, unknown>, words: ArkVideoPageWords, locale: string): string | null {
    const power = str(detail.power_name);
    if (!power) return null;
    const line = str(detail.power_line);
    return line ? fillPluralWords(words.powerLine, {power, line}, locale) : power;
}

const trimText = (text: string, max: number) => (text.length <= max ? text : `${text.slice(0, max - 1).replace(/\s+\S*$/, "")}…`);

/**
 * Everything the page says about one video, from the row and the reader's words. A moment: "{species} in the Ark", its
 * sentence and facts from the Discover card's own wording, its Power line, and a link into the Ark. Any other video:
 * the card's name ("{name} on AnimalDex") when it is known, else the caption, with the caption under it.
 */
export function videoPageContent(input: {
    row: CaptureVideoRow;
    words: ArkVideoPageWords;
    kindWords: Pick<ArkMomentsWords, "kindMoment" | "kindStory" | "kindLesson" | "kindUpload">;
    momentWords: ArkMomentWords;
    locale: string;
    /** The animal's name on its card, when the page could read it. */
    cardName?: string | null;
}): VideoPageContent {
    const {row, words, kindWords, momentWords, locale} = input;
    const cardName = str(input.cardName);
    const powerLine = powerLineOf(row.detail, words, locale);

    if (row.kind === "moment") {
        const moment = momentFromVideoRow(row);
        const caption = moment ? arkMomentCaption(moment, momentWords, locale) : null;
        const species = moment?.speciesName ?? str(row.detail.species_name) ?? cardName;
        const title = species ? fillPluralWords(words.momentTitle, {species}, locale) : (caption?.title ?? fillPluralWords(words.cardTitle, {name: "AnimalDex"}, locale));
        const focus = moment ? moment.focusAnimalId : videoIdOf(row.detail.focus_animal_id);
        const lines = caption ? [caption.title, caption.facts].filter(Boolean) : [];
        return {
            title,
            kindLabel: kindWords.kindMoment,
            lines,
            powerLine,
            arkHref: focus ? `/ark?focus=${encodeURIComponent(focus)}` : "/ark",
            description: trimText([...lines, ...(powerLine ? [powerLine] : [])].join(" · ") || title, 200)
        };
    }

    const kindLabel = row.kind === "lesson" ? kindWords.kindLesson : row.kind === "story" ? kindWords.kindStory : null;
    // An upload's caption is its card's title: the page's title already, so it is not said twice.
    const name = cardName ?? (row.kind === "upload" ? row.caption : null);
    const title = name ? fillPluralWords(words.cardTitle, {name}, locale) : (row.caption ?? fillPluralWords(words.cardTitle, {name: "AnimalDex"}, locale));
    const lines = row.caption && row.caption !== name && row.caption !== title ? [row.caption] : [];
    return {title, kindLabel, lines, powerLine: null, arkHref: null, description: trimText(lines.join(" · ") || title, 200)};
}

// ---- metadata

export type VideoPageMetaInput = {
    title: string;
    description: string;
    /** The site's origin, "https://animaldex.app". */
    siteUrl: string;
    /** The canonical path: `/videos/ark-moment/<id>`. */
    path: string;
    /** The mp4 a link preview may play; null for a private-bucket file (its signed URL expires). */
    publicVideoUrl: string | null;
    /** The poster a link preview may show; a signed URL is left out the same way. */
    publicPosterUrl: string | null;
    robots?: Metadata["robots"];
};

/** Title, description, canonical, OpenGraph `video.other` and the Twitter player tags of one video page. */
export function videoPageMetadata(input: VideoPageMetaInput): Metadata {
    const url = new URL(input.path, input.siteUrl).toString();
    const images = input.publicPosterUrl ? [{url: input.publicPosterUrl, alt: input.title}] : undefined;
    const video = input.publicVideoUrl;
    return {
        title: templateSafeTitle(input.title),
        description: input.description,
        alternates: {canonical: url},
        ...(input.robots ? {robots: input.robots} : {}),
        openGraph: {
            type: video ? "video.other" : "website",
            title: input.title,
            description: input.description,
            url,
            siteName: "AnimalDex",
            images,
            videos: video ? [{url: video, secureUrl: video, type: "video/mp4"}] : undefined
        },
        twitter: video
            ? {card: "player", title: input.title, description: input.description, images: images?.map((image) => image.url), players: {playerUrl: url, streamUrl: video, width: 360, height: 640}}
            : {card: images ? "summary_large_image" : "summary", title: input.title, description: input.description, images: images?.map((image) => image.url)}
    };
}

/** schema.org VideoObject of a public clip (Google needs a thumbnail; without one there is none). */
export function videoObjectJsonLd(input: {name: string; description: string; pageUrl: string; videoUrl: string; posterUrl: string | null; uploadDate: string | null; seconds: number | null}) {
    if (!input.posterUrl) return null;
    return {
        "@context": "https://schema.org",
        "@type": "VideoObject",
        name: input.name,
        description: input.description,
        thumbnailUrl: [input.posterUrl],
        contentUrl: input.videoUrl,
        url: input.pageUrl,
        ...(input.uploadDate ? {uploadDate: input.uploadDate} : {}),
        ...(input.seconds ? {duration: `PT${Math.max(1, Math.round(input.seconds))}S`} : {}),
        isFamilyFriendly: true,
        publisher: {"@type": "Organization", name: "AnimalDex"}
    };
}

// ---- the video sitemap's moments

/** One row of `ark_moments` the sitemap reads (public tier, published, with a clip). */
export type ArkMomentClipRow = {
    id: unknown;
    kind: unknown;
    happened_at: unknown;
    published_at: unknown;
    ark_day: unknown;
    facts: unknown;
    video_url: unknown;
    poster_url: unknown;
    video_seconds: unknown;
};

export type SitemapVideoEntry = {
    /** The watch page's path: `/videos/ark-moment/<id>`. */
    path: string;
    title: string;
    description: string;
    videoUrl: string;
    posterUrl: string;
    durationSeconds: number | null;
    publishedAt: string;
};

const SITEMAP_TITLE_MAX = 100;

/**
 * A published public moment clip as a video sitemap entry, in English (the sitemap's pages are the English ones). Null
 * without a thumbnail (Google needs one), a clip URL, a publication date or a valid id. A species-less moment (the
 * Ark's own total) is titled by its sentence.
 */
export function arkMomentSitemapEntry(row: ArkMomentClipRow, speciesName: string | null, momentWords: ArkMomentWords): SitemapVideoEntry | null {
    const id = videoIdOf(row.id);
    const videoUrl = httpsUrl(row.video_url);
    const posterUrl = httpsUrl(row.poster_url);
    const publishedAt = str(row.published_at) ?? str(row.happened_at);
    if (!id || !videoUrl || !posterUrl || !publishedAt || !Number.isFinite(Date.parse(publishedAt))) return null;
    const species = str(speciesName);
    const moment = parseArkMoment({
        moment_id: id,
        kind: row.kind,
        ark_day: typeof row.ark_day === "number" ? Math.floor(row.ark_day) : typeof row.ark_day === "string" ? Math.floor(Number(row.ark_day)) : null,
        species_name: species,
        facts: row.facts,
        happened_at: row.happened_at
    });
    const caption = moment ? arkMomentCaption(moment, momentWords, "en") : null;
    const words = ARK_VIDEOPAGE_WORDS_EN;
    const title = species ? fillPluralWords(words.momentTitle, {species}) : (caption?.title ?? "AnimalDex Ark");
    const description = caption ? `${caption.title}. ${caption.facts}` : title;
    const seconds = typeof row.video_seconds === "string" ? Number(row.video_seconds) : row.video_seconds;
    return {
        path: arkMomentVideoPath(id),
        title: title.slice(0, SITEMAP_TITLE_MAX),
        description: description.slice(0, 2000),
        videoUrl,
        posterUrl,
        durationSeconds: typeof seconds === "number" && Number.isFinite(seconds) && seconds > 0 ? seconds : null,
        publishedAt: new Date(publishedAt).toISOString()
    };
}

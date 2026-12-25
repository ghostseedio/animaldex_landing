import "server-only";
import {publicFileIsThere, arkMomentSitemapEntry, captureVideoRowFromRpc, captureVideoSource, videoIdOf, type ArkMomentClipRow, type CaptureVideoRow, type SitemapVideoEntry} from "@/lib/capture-video-page";
import {ARK_MOMENT_ENGLISH} from "@/lib/ark-moments";
import {createSignedStorageUrl} from "@/lib/capture-storage-image";
import {createSupabasePublicClient, createSupabaseServerClient, createSupabaseServiceClient} from "@/lib/supabase/server";
import {getDiscoverPostById} from "@/data/discover-timeline";

/**
 * 3.4 Phase 2 P3c: the server reads behind the video pages (migration 20270121110000_capture_videos.sql).
 * `capture_video_public_v1` (anon: one public video) and `capture_video_v1` (signed in: the card's owner only) are the
 * access check; a private-bucket file is signed with the service client only for a row one of them returned.
 */

/** A signed URL lives this long: long enough to watch the video once the page has opened. */
const SIGNED_SECONDS = 60 * 60 * 6;

type RpcError = {code?: string | null; message?: string | null};

/** A failed read throws (a server error is never cached as a 404); no row is null. */
function rowOrThrow(name: string, data: unknown, error: RpcError | null): CaptureVideoRow | null {
    if (error) throw new Error(`${name} failed: ${error.code ?? ""} ${error.message ?? ""}`.trim());
    return captureVideoRowFromRpc(data);
}

/** One public video by id (a published public moment clip, or a non-story video of a public card); null when none. */
export async function getPublicCaptureVideo(rawId: string): Promise<CaptureVideoRow | null> {
    const id = videoIdOf(rawId);
    if (!id) return null;
    const supabase = createSupabasePublicClient();
    if (!supabase) throw new Error("capture_video_public_v1: no database client");
    const {data, error} = await supabase.rpc("capture_video_public_v1", {p_video_id: id});
    const row = rowOrThrow("capture_video_public_v1", data, error);
    if (row?.kind === "moment" && row.videoUrl && !await publicFileIsThere(row.videoUrl)) return null;
    return row;
}

/** One video of the signed-in viewer's own card; null for anyone else (the RPC returns no row). Never cached: per viewer. */
export async function getOwnedCaptureVideo(rawId: string): Promise<CaptureVideoRow | null> {
    const id = videoIdOf(rawId);
    if (!id) return null;
    const supabase = createSupabaseServerClient();
    if (!supabase) throw new Error("capture_video_v1: no database client");
    const {data, error} = await supabase.rpc("capture_video_v1", {p_video_id: id});
    return rowOrThrow("capture_video_v1", data, error);
}

export type PlayableVideo = {videoUrl: string; posterUrl: string | null; /** True when the URL is a public one a link preview may carry. */ isPublicUrl: boolean};

/**
 * The URLs that play a row the caller has already been given by the access RPC: its own public URL, or a signed URL
 * of its file in a private bucket. Null when the row has no playable file.
 */
export async function playableVideo(row: CaptureVideoRow): Promise<PlayableVideo | null> {
    const source = captureVideoSource(row);
    if (!source) return null;
    if (source.mode === "public") return {videoUrl: source.url, posterUrl: source.posterUrl, isPublicUrl: true};
    const [videoUrl, posterUrl] = await Promise.all([
        createSignedStorageUrl(source.bucket, source.path, SIGNED_SECONDS),
        source.posterBucket && source.posterPath ? createSignedStorageUrl(source.posterBucket, source.posterPath, SIGNED_SECONDS) : null
    ]);
    return videoUrl ? {videoUrl, posterUrl, isPublicUrl: false} : null;
}

export type PublicVideoPageData = {row: CaptureVideoRow; playable: PlayableVideo | null};

const PAGE_DATA_TTL_MS = 10_000;
const pageData = new Map<string, {expiresAt: number; value: Promise<PublicVideoPageData | null>}>();

/**
 * A public video and its playable URLs, for a public page and its metadata, which both ask in one render: read once
 * (a few seconds' memo, public data only; a failed read is not remembered). `publicFileOnly`: a page that is itself kept
 * and shared never gets a link to a private file; such a video is then not playable there.
 */
export function getPublicVideoPageData(rawId: string, {publicFileOnly = false} = {}): Promise<PublicVideoPageData | null> {
    const id = videoIdOf(rawId);
    if (!id) return Promise.resolve(null);
    const now = Date.now();
    const key = publicFileOnly ? `${id}|public` : id;
    const hit = pageData.get(key);
    if (hit && hit.expiresAt > now) return hit.value;
    const value = (async () => {
        const row = await getPublicCaptureVideo(id);
        if (!row) return null;
        const playable = publicFileOnly && captureVideoSource(row)?.mode !== "public" ? null : await playableVideo(row);
        return {row, playable};
    })();
    pageData.set(key, {expiresAt: now + PAGE_DATA_TTL_MS, value});
    value.catch(() => pageData.delete(key));
    if (pageData.size > 64) pageData.forEach((entry, old) => entry.expiresAt <= now && pageData.delete(old));
    return value;
}

/**
 * A public card's page (`/p/<capture id>`) and the animal's name on it, when the card is on Discover; null when it has
 * no public page (the page then names no card and links nowhere).
 */
export async function getPublicCardPage(captureId: string | null): Promise<{href: string; name: string | null} | null> {
    const id = videoIdOf(captureId);
    if (!id) return null;
    try {
        const post = await getDiscoverPostById(`capture-${id}`);
        if (!post) return null;
        const name = typeof (post as {animalName?: unknown}).animalName === "string" ? (post as {animalName: string}).animalName.trim() : "";
        return {href: `/p/${id}`, name: name || null};
    } catch {
        return null;
    }
}

const SITEMAP_MOMENTS = 500;
const NAME_CHUNK = 100;

/**
 * The newest published public Ark moment clips for the video sitemap (`ark_moments`: tier public, published, with a clip
 * and its poster), each with its species' name. Service role (the table has no client policy). Empty when the database
 * cannot be read: the sitemap simply lacks them.
 */
export async function listArkMomentSitemapVideos(limit = SITEMAP_MOMENTS): Promise<SitemapVideoEntry[]> {
    const service = createSupabaseServiceClient();
    if (!service) return [];
    try {
        const {data, error} = await service
            .from("ark_moments")
            .select("id, kind, happened_at, published_at, ark_day, facts, video_url, poster_url, video_seconds, species_profile_id")
            .eq("tier", "public")
            .not("published_at", "is", null)
            .not("video_url", "is", null)
            .not("poster_url", "is", null)
            .order("published_at", {ascending: false})
            .limit(Math.max(1, Math.min(limit, SITEMAP_MOMENTS)));
        if (error || !Array.isArray(data)) return [];
        const rows = data as unknown as Array<ArkMomentClipRow & {species_profile_id: unknown}>;
        const speciesIds = Array.from(new Set(rows.map((row) => videoIdOf(row.species_profile_id)).filter((id): id is string => id !== null)));
        const names = new Map<string, string>();
        for (let i = 0; i < speciesIds.length; i += NAME_CHUNK) {
            const {data: species} = await service
                .from("species_profiles")
                .select("id, display_name, animal_name")
                .in("id", speciesIds.slice(i, i + NAME_CHUNK));
            for (const profile of (species ?? []) as Array<{id: string; display_name: string | null; animal_name: string | null}>) {
                const name = profile.display_name?.trim() || profile.animal_name?.trim();
                if (name) names.set(profile.id, name);
            }
        }
        const entries: SitemapVideoEntry[] = [];
        for (const row of rows) {
            const entry = arkMomentSitemapEntry(row, names.get(String(row.species_profile_id)) ?? null, ARK_MOMENT_ENGLISH);
            if (entry) entries.push(entry);
        }
        const there = await Promise.all(entries.map(async (entry) => await publicFileIsThere(entry.videoUrl) && await publicFileIsThere(entry.posterUrl ?? entry.videoUrl)));
        return entries.filter((_, index) => there[index]);
    } catch {
        return [];
    }
}

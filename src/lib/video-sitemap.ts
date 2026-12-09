import {isVideoSourceType, type VideoSourceType} from "@/lib/content-video/plan";
import {sourcePath} from "@/lib/content-video/source-paths";
import type {PublishedContentVideoListing} from "@/lib/content-video/store";
import type {SitemapVideoEntry} from "@/lib/capture-video-page";

// Google video sitemap (https://developers.google.com/search/docs/appearance/video#sitemaps)
// for the page videos in admin_content_videos. Each video is listed on its
// watch page (/videos/<type>/<slug>), where it is the main content: Google
// skipped videos listed on their articles as "Video isn't on a watch page"
// (Oct 2026). The article keeps its own VideoObject markup too.

const MAX_TEXT = 2000;

function escapeXml(value: string) {
    return value
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&apos;");
}

/** The canonical (English, unprefixed) page a video lives on. */
export function videoPageUrl(siteUrl: string, type: VideoSourceType, slug: string) {
    return new URL(sourcePath(type, slug), siteUrl).toString();
}

/** The video's own watch page path. */
export function videoWatchPath(type: VideoSourceType, slug: string) {
    return `/videos/${type}/${slug}`;
}

export function videoWatchUrl(siteUrl: string, type: VideoSourceType, slug: string) {
    return new URL(videoWatchPath(type, slug), siteUrl).toString();
}

type SitemapUrl = {
    page: string;
    title: string;
    description: string;
    posterUrl: string;
    videoUrl: string;
    durationSeconds: number | null;
    publishedAt: string;
};

function urlElement(entry: SitemapUrl) {
    const duration = entry.durationSeconds ? `<video:duration>${Math.max(1, Math.round(entry.durationSeconds))}</video:duration>` : "";
    return `<url><loc>${escapeXml(entry.page)}</loc><video:video>`
        + `<video:thumbnail_loc>${escapeXml(entry.posterUrl)}</video:thumbnail_loc>`
        + `<video:title>${escapeXml(entry.title)}</video:title>`
        + `<video:description>${escapeXml(entry.description)}</video:description>`
        + `<video:content_loc>${escapeXml(entry.videoUrl)}</video:content_loc>`
        + duration
        + `<video:publication_date>${new Date(entry.publishedAt).toISOString()}</video:publication_date>`
        + `<video:family_friendly>yes</video:family_friendly>`
        + `</video:video></url>`;
}

/**
 * `extra`: videos that are not page videos, each on its own watch page (3.4 P3c: the published public Ark moment clips,
 * `/videos/ark-moment/<id>`). A page already listed is not listed twice.
 */
export function serializeVideoSitemapXml(siteUrl: string, videos: PublishedContentVideoListing[], extra: readonly SitemapVideoEntry[] = []) {
    // A thumbnail is required by Google; a video without a poster is left out.
    const byPage = new Map<string, SitemapUrl>();
    for (const video of videos) {
        if (!video.posterUrl) continue;
        // Only a video whose watch page exists: /videos/<type>/<slug> 404s for
        // a source type the route does not know, and the <loc> is never the
        // article the video came from (Google: "not on a watch page").
        if (!isVideoSourceType(video.type)) continue;
        const page = videoWatchUrl(siteUrl, video.type, video.slug);
        if (byPage.has(page)) continue;
        byPage.set(page, {
            page,
            title: (video.title || video.hookText).slice(0, 100),
            description: (video.hookText ? `${video.hookText}. ${video.title}` : video.title).slice(0, MAX_TEXT),
            posterUrl: video.posterUrl,
            videoUrl: video.videoUrl,
            durationSeconds: video.durationSeconds,
            publishedAt: video.publishedAt
        });
    }
    for (const video of extra) {
        if (!video.posterUrl) continue;
        const page = new URL(video.path, siteUrl).toString();
        if (byPage.has(page)) continue;
        byPage.set(page, {page, title: video.title, description: video.description, posterUrl: video.posterUrl, videoUrl: video.videoUrl, durationSeconds: video.durationSeconds, publishedAt: video.publishedAt});
    }
    const urls = Array.from(byPage.values()).map(urlElement);
    return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:video="http://www.google.com/schemas/sitemap-video/1.1">\n${urls.join("\n")}\n</urlset>\n`;
}

import type {TimelineEntry} from "@/lib/content-video/plan";
import type {PublishedContentVideo} from "@/lib/content-video/store";

export type PageVideoCopy = {kicker: string; blurb: string; footnote: string};

/** Key moments for the player: the beats with an on-screen label, never the winner reveal (that would spoil it). */
export function pageVideoChapters(timeline: TimelineEntry[]) {
    return timeline
        .filter((entry) => entry.kind === "scene" && entry.overlay && entry.overlayStyle !== "winner")
        .slice(0, 6)
        .map((entry) => ({start: entry.start, label: entry.overlay}));
}

const plainWords = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/**
 * Does a countdown ("#3 SAILFISH") still name the animal on each place it counts down? A list can be put in a new order
 * after its film was made, and a film must not say something else than the page it stands on.
 */
export function countdownFits(timeline: TimelineEntry[], order: readonly string[]) {
    return timeline.every(({overlay}) => {
        const [, place, said] = overlay?.match(/^#(\d+)\s+(.+)$/) ?? [];
        if (!place) return true;
        const now = plainWords(order[Number(place) - 1] ?? ""), then = plainWords(said);
        return now !== "" && (now.includes(then) || then.includes(now));
    });
}

export type PageVideoPage = {pageTitle: string; pageDescription: string; pageUrl: string};

/** schema.org VideoObject for a page video, shared by the build snapshot and the browser fallback. */
export function pageVideoSchema(video: PublishedContentVideo, {pageTitle, pageDescription, pageUrl}: PageVideoPage) {
    return {
        "@context": "https://schema.org",
        "@type": "VideoObject",
        name: video.title || pageTitle,
        description: video.hookText ? `${video.hookText}. ${pageDescription}` : pageDescription,
        thumbnailUrl: video.posterUrl ?? undefined,
        uploadDate: video.publishedAt,
        contentUrl: video.videoUrl,
        inLanguage: "en",
        ...(video.durationSeconds ? {duration: `PT${Math.round(video.durationSeconds)}S`} : {}),
        isPartOf: {"@type": "WebPage", "@id": pageUrl},
        publisher: {"@type": "Organization", name: "AnimalDex"}
    };
}

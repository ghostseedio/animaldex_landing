// Schema.org VideoObject builders for the story videos on /animals/[slug].
//
// The species page already fetches each animal's story media (a narrated story
// video, a silent "hook" loop, and Trial scene loops) but emitted no video
// structured data, so Google could not index them as videos. Each video here
// gets a stable, unique `@id` anchored to the species page URL — the same
// "one addressable item per clip" idea as the Discover feed's `/p/<id>` posts —
// so Video rich results and Google's video index can find each one.

import type {JsonLd} from "@/lib/seo/structured-data";
import type {SpeciesStoryMedia, StoryMediaItem} from "@/lib/species-story-media";

export type SpeciesVideoSchemaInput = {
    /** Absolute canonical URL of the species page the videos live on. */
    pageUrl: string;
    speciesName: string;
    /** One-line species summary, used when a clip has no narration of its own. */
    speciesSummary: string;
    /** Page publish date, used when a clip carries no `created_at`. */
    fallbackUploadDate: string;
};

type VideoScene = {
    item: StoryMediaItem;
    /** URL-fragment id that makes each clip individually addressable. */
    anchor: string;
    name: string;
    description: string;
    /** Narration/caption text, surfaced to search as a transcript. */
    transcript?: string;
};

/** `92.4` → `PT92S`. Returns null for missing/invalid durations. */
function toIso8601Duration(seconds: number | null | undefined): string | null {
    if (seconds == null || !Number.isFinite(seconds) || seconds <= 0) return null;
    return `PT${Math.round(seconds)}S`;
}

/** Google asks for the time zone of an upload date; the page's own dates have only the day. */
function withTimeZone(date: string): string {
    return /^\d{4}-\d{2}-\d{2}$/.test(date) ? `${date}T00:00:00Z` : date;
}

/** How the narration opens: enough to say what the video is about. The whole of it is the transcript. */
function opening(script: string): string {
    const text = script.replace(/\s+/g, " ").trim();
    if (text.length <= 220) return text;
    const cut = text.slice(0, 220);
    const sentenceEnd = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "));
    return sentenceEnd > 60 ? cut.slice(0, sentenceEnd + 1) : `${cut.slice(0, cut.lastIndexOf(" ")).replace(/[,;:\s]+$/, "")}…`;
}

/**
 * Collects every playable story video for a species into a flat list of scenes,
 * each with a unique anchor, a descriptive name and the best available text.
 */
function collectScenes(storyMedia: SpeciesStoryMedia, input: SpeciesVideoSchemaInput): VideoScene[] {
    const scenes: VideoScene[] = [];

    if (storyMedia.storyVideo) {
        const headline = storyMedia.storyVideo.hook?.trim();
        const script = storyMedia.storyVideo.script?.trim();
        scenes.push({
            item: storyMedia.storyVideo,
            anchor: "story-video",
            name: headline ? `${input.speciesName}: ${headline}` : `${input.speciesName} — story`,
            description: script ? opening(script) : input.speciesSummary,
            transcript: script || undefined
        });
    }

    if (storyMedia.hook) {
        const headline = storyMedia.hook.hook?.trim();
        scenes.push({
            item: storyMedia.hook,
            anchor: "hook",
            name: headline ? `${input.speciesName}: ${headline}` : `${input.speciesName} in motion`,
            description: storyMedia.hook.script?.trim() ? opening(storyMedia.hook.script) : input.speciesSummary
        });
    }

    storyMedia.trialScenes.forEach((item, index) => {
        scenes.push({
            item,
            anchor: `trial-scene-${index + 1}`,
            name: `${input.speciesName} — Trial scene ${index + 1}`,
            description: item.script?.trim() ? opening(item.script) : `${input.speciesName} Trial scene from AnimalDex.`
        });
    });

    return scenes;
}

/**
 * Builds one schema.org VideoObject per story video, or `[]` when the species
 * has no playable video media or no picture from it (the page then emits no video schema at all): a share card or
 * artwork does not show the video, and Google rejects such thumbnails. They are nodes for the page's graph
 * (seo/species-graph.ts), which says whose they are and what they are about.
 */
export function buildSpeciesVideoSchemas(
    storyMedia: SpeciesStoryMedia | null | undefined,
    input: SpeciesVideoSchemaInput
): JsonLd[] {
    const thumbnailUrl = storyMedia?.stills[0]?.stable_url;
    if (!storyMedia || !thumbnailUrl) return [];

    return collectScenes(storyMedia, input)
        .filter((scene) => scene.item.media_type === "video" && Boolean(scene.item.stable_url))
        .map((scene) => {
            const duration = toIso8601Duration(scene.item.duration_seconds);
            return {
                "@type": "VideoObject",
                "@id": `${input.pageUrl}#${scene.anchor}`,
                name: scene.name,
                description: scene.description,
                thumbnailUrl: [thumbnailUrl],
                uploadDate: withTimeZone(scene.item.created_at || input.fallbackUploadDate),
                contentUrl: scene.item.stable_url,
                ...(duration ? {duration} : {}),
                ...(scene.transcript ? {transcript: scene.transcript} : {}),
                isFamilyFriendly: true,
                inLanguage: scene.item.locale || "en"
            };
        });
}

/** The raw video URLs for a species, for `openGraph.videos` in page metadata. */
export function collectSpeciesVideoUrls(storyMedia: SpeciesStoryMedia | null | undefined): string[] {
    if (!storyMedia) return [];
    const items = [storyMedia.storyVideo, storyMedia.hook, ...storyMedia.trialScenes];
    return items
        .filter((item): item is StoryMediaItem => Boolean(item && item.media_type === "video" && item.stable_url))
        .map((item) => item.stable_url);
}

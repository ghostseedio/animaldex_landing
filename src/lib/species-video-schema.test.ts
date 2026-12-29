import {strict as assert} from "node:assert";
import {test} from "node:test";
import {buildSpeciesVideoSchemas, collectSpeciesVideoUrls} from "./species-video-schema";
import type {SpeciesStoryMedia, StoryMediaItem} from "./species-story-media";

function video(partial: Partial<StoryMediaItem>): StoryMediaItem {
    return {
        kind: "story_video",
        media_type: "video",
        stable_url: "https://cdn.example/story.mp4",
        duration_seconds: 80,
        loop: false,
        capture_id: null,
        created_at: "2026-10-01T00:00:00.000Z",
        ...partial
    };
}

const input = {
    pageUrl: "https://animaldex.app/animals/peregrine-falcon",
    speciesName: "Peregrine Falcon",
    speciesSummary: "The fastest animal on Earth.",
    fallbackUploadDate: "2026-09-01T00:00:00.000Z"
};

test("returns no schema when there is no story media", () => {
    assert.deepEqual(buildSpeciesVideoSchemas(null, input), []);
    const empty: SpeciesStoryMedia = {storyVideo: null, hook: null, trialScenes: [], stills: []};
    assert.deepEqual(buildSpeciesVideoSchemas(empty, input), []);
});

test("builds one VideoObject per video with unique anchored @id and ISO duration", () => {
    const storyMedia: SpeciesStoryMedia = {
        storyVideo: video({hook: "The Falling Sky Arrow", script: "Full narration.", duration_seconds: 80}),
        hook: video({kind: "hook", stable_url: "https://cdn.example/hook.mp4", script: null, duration_seconds: 12}),
        trialScenes: [video({kind: "trial_scene", stable_url: "https://cdn.example/trial1.mp4", duration_seconds: 6})],
        stills: [video({kind: "still", media_type: "image", stable_url: "https://cdn.example/still.webp"})]
    };

    const schemas = buildSpeciesVideoSchemas(storyMedia, input);
    assert.equal(schemas.length, 3, "story video + hook + 1 trial scene");

    const ids = schemas.map((s) => s["@id"]);
    assert.deepEqual(ids, [
        "https://animaldex.app/animals/peregrine-falcon#story-video",
        "https://animaldex.app/animals/peregrine-falcon#hook",
        "https://animaldex.app/animals/peregrine-falcon#trial-scene-1"
    ]);
    assert.equal(new Set(ids).size, ids.length, "@id values are unique");

    const story = schemas[0];
    assert.equal(story["@type"], "VideoObject");
    assert.equal(story.name, "Peregrine Falcon: The Falling Sky Arrow");
    assert.equal(story.contentUrl, "https://cdn.example/story.mp4");
    assert.equal(story.duration, "PT80S");
    assert.equal(story.transcript, "Full narration.");
    assert.deepEqual(story.thumbnailUrl, ["https://cdn.example/still.webp"]);
});

test("a long narration is the transcript once; the description is how it opens", () => {
    const still = video({kind: "still", media_type: "image", stable_url: "https://cdn.example/still.webp"});
    const script = `${"The falcon climbs high above the cliffs and waits for its moment. ".repeat(3)}Then it folds its wings and falls. ${"It is the fastest animal on Earth. ".repeat(20)}`.trim();
    const [story] = buildSpeciesVideoSchemas({storyVideo: video({script}), hook: null, trialScenes: [], stills: [still]}, input);
    const description = String(story.description);
    assert.equal(story.transcript, script);
    assert.ok(description.length <= 221 && script.startsWith(description) && description.endsWith("."), description);
});

test("an upload date has a time zone, also when only the page's day is known", () => {
    const still = video({kind: "still", media_type: "image", stable_url: "https://cdn.example/still.webp"});
    const media: SpeciesStoryMedia = {storyVideo: video({created_at: undefined}), hook: null, trialScenes: [], stills: [still]};
    assert.equal(buildSpeciesVideoSchemas(media, {...input, fallbackUploadDate: "2026-09-01"})[0].uploadDate, "2026-09-01T00:00:00Z");
    assert.equal(buildSpeciesVideoSchemas(media, input)[0].uploadDate, "2026-09-01T00:00:00.000Z");
});

test("no VideoObject without a picture from the video", () => {
    assert.deepEqual(buildSpeciesVideoSchemas({storyVideo: video({}), hook: null, trialScenes: [], stills: []}, input), []);
});

test("falls back to species summary and omits duration when unknown", () => {
    const storyMedia: SpeciesStoryMedia = {
        storyVideo: null,
        hook: video({kind: "hook", hook: null, script: null, duration_seconds: null}),
        trialScenes: [],
        stills: [video({kind: "still", media_type: "image", stable_url: "https://cdn.example/still.webp"})]
    };
    const [hook] = buildSpeciesVideoSchemas(storyMedia, input);
    assert.equal(hook.name, "Peregrine Falcon in motion");
    assert.equal(hook.description, "The fastest animal on Earth.");
    assert.equal("duration" in hook, false);
    assert.deepEqual(hook.thumbnailUrl, ["https://cdn.example/still.webp"]);
});

test("collectSpeciesVideoUrls returns only playable video urls", () => {
    const storyMedia: SpeciesStoryMedia = {
        storyVideo: video({}),
        hook: null,
        trialScenes: [video({kind: "trial_scene", stable_url: "https://cdn.example/t.mp4"})],
        stills: [video({kind: "still", media_type: "image"})]
    };
    assert.deepEqual(collectSpeciesVideoUrls(storyMedia), [
        "https://cdn.example/story.mp4",
        "https://cdn.example/t.mp4"
    ]);
});

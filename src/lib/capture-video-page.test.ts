import assert from "node:assert/strict";
import {test} from "node:test";
import {ARK_MOMENT_ENGLISH} from "./ark-moments";
import {ARK_PHASE2_WORDS_EN, phase2WordsOf} from "./ark-phase2-words";
import {
    arkMomentSitemapEntry,
    arkMomentVideoPath,
    captureVideoRowFromRpc,
    captureVideoSource,
    isPublishedMomentRow,
    parseCaptureVideoRow,
    videoIdOf,
    videoObjectJsonLd,
    videoPageContent,
    videoPageMetadata,
    type CaptureVideoRow
} from "./capture-video-page";
import type {PublishedContentVideoListing} from "./content-video/store";
import {serializeVideoSitemapXml} from "./video-sitemap";

const MOMENT_ID = "0b6d7a51-3c1e-4f0a-9d2b-000000000001";
const CARD_ID = "7a1d0c2e-5b4f-4e60-8a31-0000000000aa";
const ANIMAL_ID = "5b0f2a9e-0f6e-4c1a-9a43-3a2d4f1b7c11";
const CLIP = "https://abc.supabase.co/storage/v1/object/public/ark-moment-clips/m.mp4";
const POSTER = "https://abc.supabase.co/storage/v1/object/public/ark-moment-clips/m.jpg";

const momentRow = (detail: Record<string, unknown> = {}, overrides: Record<string, unknown> = {}) => ({
    id: MOMENT_ID,
    kind: "moment",
    capture_id: null,
    video_url: CLIP,
    poster_url: POSTER,
    storage_bucket: null,
    storage_path: null,
    poster_bucket: null,
    poster_path: null,
    seconds: "12.5",
    created_at: "2026-12-09T03:00:00Z",
    caption: null,
    detail: {
        moment_id: MOMENT_ID,
        kind: "first_young",
        tier: "public",
        happened_at: "2026-12-08T01:00:00Z",
        ark_day: 41,
        species_profile_id: "1c2d3e4f-0000-4000-8000-000000000001",
        species_name: "Song Sparrow",
        species_slug: "song-sparrow",
        model_slug: "song-sparrow",
        zone: "wetland",
        focus_animal_id: ANIMAL_ID,
        facts: {young: 2, from_egg: true},
        credit: {display_name: "A Person", handle: "person"},
        video_url: CLIP,
        poster_url: POSTER,
        video_seconds: 12.5,
        power_name: "Early Song",
        power_line: "Start before the others.",
        page_url: `https://animaldex.app/videos/ark-moment/${MOMENT_ID}`,
        ...detail
    },
    share_url: `https://animaldex.app/videos/ark-moment/${MOMENT_ID}`,
    is_public: true,
    ...overrides
});

const lessonRow = (overrides: Record<string, unknown> = {}) => ({
    id: "9d3c1b2a-0000-4000-8000-0000000000b1",
    kind: "lesson",
    capture_id: CARD_ID,
    video_url: null,
    poster_url: null,
    storage_bucket: "species-explainer-clips",
    storage_path: "lessons/fox/abc.mp4",
    poster_bucket: null,
    poster_path: null,
    seconds: 21,
    created_at: "2026-12-01T00:00:00Z",
    caption: "Foxes listen before they pounce",
    detail: {locale: "en"},
    share_url: "https://animaldex.app/videos/card-video/9d3c1b2a-0000-4000-8000-0000000000b1",
    is_public: true,
    ...overrides
});

const parsed = (raw: unknown): CaptureVideoRow => {
    const row = parseCaptureVideoRow(raw);
    assert.ok(row, "row parses");
    return row;
};

const words = ARK_PHASE2_WORDS_EN;
const content = (row: CaptureVideoRow, extra: Partial<Parameters<typeof videoPageContent>[0]> = {}) =>
    videoPageContent({row, words: words.videoPage, kindWords: words.moments, momentWords: ARK_MOMENT_ENGLISH, locale: "en", ...extra});

test("a video row is read once, whatever shape its numbers and urls arrive in", () => {
    const row = parsed(momentRow());
    assert.equal(row.kind, "moment");
    assert.equal(row.seconds, 12.5);
    assert.equal(row.videoUrl, CLIP);
    assert.equal(row.isPublic, true);
    assert.equal(row.captureId, null);
    assert.equal(parseCaptureVideoRow(momentRow({}, {kind: "podcast"})), null);
    assert.equal(parseCaptureVideoRow(momentRow({}, {id: "not-a-uuid"})), null);
    assert.equal(parseCaptureVideoRow(null), null);
    // only https urls play; is_public is true only when it says true
    const odd = parsed(momentRow({}, {video_url: "http://x/y.mp4", is_public: "yes", capture_id: "nope"}));
    assert.equal(odd.videoUrl, null);
    assert.equal(odd.isPublic, false);
    assert.equal(odd.captureId, null);
    assert.equal(videoIdOf(` ${MOMENT_ID.toUpperCase()} `), MOMENT_ID);
    assert.equal(videoIdOf("../../etc"), null);
});

test("an rpc answer is its first row, or none", () => {
    assert.equal(captureVideoRowFromRpc([])?.id, undefined);
    assert.equal(captureVideoRowFromRpc(null), null);
    assert.equal(captureVideoRowFromRpc([momentRow()])?.id, MOMENT_ID);
    assert.equal(captureVideoRowFromRpc(momentRow())?.id, MOMENT_ID);
});

test("a moment plays from its public url; a lesson or an upload from a signable private file; nothing else", () => {
    assert.deepEqual(captureVideoSource(parsed(momentRow())), {mode: "public", url: CLIP, posterUrl: POSTER});
    assert.deepEqual(captureVideoSource(parsed(lessonRow())), {mode: "private", bucket: "species-explainer-clips", path: "lessons/fox/abc.mp4", posterBucket: null, posterPath: null});
    const upload = captureVideoSource(parsed(lessonRow({kind: "upload", storage_bucket: "capture-media", storage_path: "u/1/v.mov", poster_bucket: "capture-media", poster_path: "u/1/p.jpg"})));
    assert.deepEqual(upload, {mode: "private", bucket: "capture-media", path: "u/1/v.mov", posterBucket: "capture-media", posterPath: "u/1/p.jpg"});
    // a bucket the pages do not sign, a path that climbs out, an absolute path, an unsafe poster
    assert.equal(captureVideoSource(parsed(lessonRow({storage_bucket: "private-keys"}))), null);
    assert.equal(captureVideoSource(parsed(lessonRow({storage_path: "../secrets/x.mp4"}))), null);
    assert.equal(captureVideoSource(parsed(lessonRow({storage_path: "/lessons/x.mp4"}))), null);
    assert.equal(captureVideoSource(parsed(lessonRow({storage_path: null}))), null);
    const badPoster = captureVideoSource(parsed(lessonRow({kind: "upload", storage_bucket: "capture-media", storage_path: "u/v.mov", poster_bucket: "avatars", poster_path: "p.jpg"})));
    assert.deepEqual(badPoster, {mode: "private", bucket: "capture-media", path: "u/v.mov", posterBucket: null, posterPath: null});
});

test("only a published public moment is an ark-moment page", () => {
    assert.equal(isPublishedMomentRow(parsed(momentRow())), true);
    assert.equal(isPublishedMomentRow(parsed(momentRow({tier: "own", page_url: null}, {share_url: "https://animaldex.app/videos/card-video/x"}))), false);
    assert.equal(isPublishedMomentRow(parsed(lessonRow())), false);
});

test("a moment page says the species in the Ark, the moment's own sentence, the Power line and where to see it", () => {
    const page = content(parsed(momentRow()));
    assert.equal(page.title, "Song Sparrow in the Ark");
    assert.equal(page.kindLabel, "In the Ark");
    assert.deepEqual(page.lines, ["First Song Sparrow young hatched on the Ark", "2 young hatched · Ark day 41"]);
    assert.equal(page.powerLine, "Early Song: Start before the others.");
    assert.equal(page.arkHref, `/ark?focus=${ANIMAL_ID}`);
    assert.match(page.description, /^First Song Sparrow young hatched on the Ark/);
    // no credit: the page never names the person who brought the animal aboard
    assert.doesNotMatch(JSON.stringify(page), /A Person|person/);
});

test("a moment without a living animal or a Power opens the plain Ark and has no Power line", () => {
    const page = content(parsed(momentRow({kind: "extinction", focus_animal_id: ANIMAL_ID, power_name: null, power_line: null, facts: {first_ark_day: 3}})));
    assert.equal(page.title, "Song Sparrow in the Ark");
    assert.equal(page.arkHref, "/ark");
    assert.equal(page.powerLine, null);
    assert.equal(page.lines[0], "The last Song Sparrow on the Ark has died");
    // a Power with no line is its name alone
    assert.equal(content(parsed(momentRow({power_line: null}))).powerLine, "Early Song");
    // a moment the Discover parser cannot read still gets a title from its species name
    const unreadable = content(parsed(momentRow({ark_day: null})));
    assert.equal(unreadable.title, "Song Sparrow in the Ark");
    assert.deepEqual(unreadable.lines, []);
    assert.equal(unreadable.arkHref, `/ark?focus=${ANIMAL_ID}`);
});

test("a lesson video is titled by its card's name and says its caption; an upload's caption is its card's title", () => {
    const lesson = content(parsed(lessonRow()), {cardName: "Red Fox"});
    assert.equal(lesson.title, "Red Fox on AnimalDex");
    assert.equal(lesson.kindLabel, "Lesson video");
    assert.deepEqual(lesson.lines, ["Foxes listen before they pounce"]);
    assert.equal(lesson.arkHref, null);
    assert.equal(lesson.powerLine, null);
    const bare = content(parsed(lessonRow()));
    assert.equal(bare.title, "Foxes listen before they pounce");
    assert.deepEqual(bare.lines, []);
    const upload = content(parsed(lessonRow({kind: "upload", caption: "Red Fox"})));
    assert.equal(upload.title, "Red Fox on AnimalDex");
    assert.equal(upload.kindLabel, null);
    assert.deepEqual(upload.lines, []);
});

test("the page's words follow the reader's language, English key by key where a bundle lacks one", () => {
    const id = phase2WordsOf({videoPage: {momentTitle: "{species} di Ark", seeInArk: "  "}, moments: {kindMoment: "Di Ark"}});
    const page = videoPageContent({row: parsed(momentRow()), words: id.videoPage, kindWords: id.moments, momentWords: ARK_MOMENT_ENGLISH, locale: "id"});
    assert.equal(page.title, "Song Sparrow di Ark");
    assert.equal(page.kindLabel, "Di Ark");
    assert.equal(id.videoPage.seeInArk, "See it in the Ark");
    assert.equal(id.videoPage.getApp, "Get the app");
});

test("link previews carry the clip only when its url is public", () => {
    const base = {title: "Song Sparrow in the Ark", description: "First young.", siteUrl: "https://animaldex.app", path: arkMomentVideoPath(MOMENT_ID)};
    const meta = videoPageMetadata({...base, publicVideoUrl: CLIP, publicPosterUrl: POSTER});
    assert.equal(meta.alternates?.canonical, `https://animaldex.app/videos/ark-moment/${MOMENT_ID}`);
    assert.equal(meta.description, "First young.");
    const og = meta.openGraph as {type: string; url: string; images: Array<{url: string}>; videos: Array<{url: string; type: string}>};
    assert.equal(og.type, "video.other");
    assert.equal(og.url, `https://animaldex.app/videos/ark-moment/${MOMENT_ID}`);
    assert.equal(og.images[0].url, POSTER);
    assert.deepEqual([og.videos[0].url, og.videos[0].type], [CLIP, "video/mp4"]);
    const tw = meta.twitter as {card: string; players: {streamUrl: string}};
    assert.equal(tw.card, "player");
    assert.equal(tw.players.streamUrl, CLIP);
    assert.equal(meta.robots, undefined);

    const signed = videoPageMetadata({...base, path: "/videos/card-video/x", publicVideoUrl: null, publicPosterUrl: null, robots: {index: false, follow: true}});
    const ogSigned = signed.openGraph as {type: string; videos?: unknown; images?: unknown};
    assert.equal(ogSigned.type, "website");
    assert.equal(ogSigned.videos, undefined);
    assert.equal(ogSigned.images, undefined);
    assert.equal((signed.twitter as {card: string}).card, "summary");
    assert.deepEqual(signed.robots, {index: false, follow: true});
});

test("a VideoObject needs a thumbnail", () => {
    const input = {name: "Song Sparrow in the Ark", description: "d", pageUrl: "https://animaldex.app/videos/ark-moment/x", videoUrl: CLIP, posterUrl: POSTER, uploadDate: "2026-12-09T03:00:00Z", seconds: 12.5};
    const ld = videoObjectJsonLd(input) as Record<string, unknown>;
    assert.equal(ld["@type"], "VideoObject");
    assert.equal(ld.duration, "PT13S");
    assert.deepEqual(ld.thumbnailUrl, [POSTER]);
    assert.equal(videoObjectJsonLd({...input, posterUrl: null}), null);
});

test("the video sitemap lists a published moment clip on its own page, once, in English", () => {
    const row = {id: MOMENT_ID, kind: "first_young", happened_at: "2026-12-08T01:00:00Z", published_at: "2026-12-08T02:00:00Z", ark_day: 41, facts: {young: 2, from_egg: false}, video_url: CLIP, poster_url: POSTER, video_seconds: "12.5"};
    const entry = arkMomentSitemapEntry(row, "Song Sparrow", ARK_MOMENT_ENGLISH);
    assert.ok(entry);
    assert.equal(entry.path, `/videos/ark-moment/${MOMENT_ID}`);
    assert.equal(entry.title, "Song Sparrow in the Ark");
    assert.equal(entry.description, "First Song Sparrow young born on the Ark. 2 young born · Ark day 41");
    assert.equal(entry.durationSeconds, 12.5);
    assert.equal(entry.publishedAt, "2026-12-08T02:00:00.000Z");
    // no thumbnail, no clip, a bad id: not listed
    assert.equal(arkMomentSitemapEntry({...row, poster_url: null}, "Song Sparrow", ARK_MOMENT_ENGLISH), null);
    assert.equal(arkMomentSitemapEntry({...row, video_url: "http://x/y.mp4"}, "Song Sparrow", ARK_MOMENT_ENGLISH), null);
    assert.equal(arkMomentSitemapEntry({...row, id: "x"}, "Song Sparrow", ARK_MOMENT_ENGLISH), null);
    // the Ark's own total has no species: titled by its sentence
    const total = arkMomentSitemapEntry({...row, kind: "ark_milestone", facts: {mark: 1000}}, null, ARK_MOMENT_ENGLISH);
    assert.equal(total?.title, "1,000 animals now aboard the Ark");

    const video: PublishedContentVideoListing = {
        type: "comparison", slug: "tiger-vs-lion", videoUrl: "https://example.supabase.co/a.mp4", posterUrl: "https://example.supabase.co/a.jpg", durationSeconds: 41.6,
        title: "Tiger vs Lion", hookText: "", timeline: [], publishedAt: "2026-10-10T07:04:24Z", sourceTitle: "Tiger vs Lion"
    };
    const xml = serializeVideoSitemapXml("https://animaldex.app", [video], [entry, entry]);
    assert.equal(xml.match(/<url>/g)?.length, 2);
    assert.match(xml, new RegExp(`<loc>https://animaldex\\.app/videos/ark-moment/${MOMENT_ID}</loc>`));
    assert.match(xml, /<video:title>Song Sparrow in the Ark<\/video:title>/);
    assert.match(xml, /<video:content_loc>https:\/\/abc\.supabase\.co\/storage\/v1\/object\/public\/ark-moment-clips\/m\.mp4<\/video:content_loc>/);
    assert.match(xml, /<video:duration>13<\/video:duration>/);
    assert.match(xml, /\/videos\/comparison\/tiger-vs-lion/);
});

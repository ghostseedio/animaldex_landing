import assert from "node:assert/strict";
import test from "node:test";
import {ARK_MOMENTS_WORDS_EN} from "@/lib/ark-phase2-words";
import {
    captureVideoAccess,
    captureVideoFromRow,
    captureVideoKindLabel,
    captureVideoSignTargets,
    captureVideoText,
    decodeCaptureVideoRow,
    decodeCaptureVideosBody,
    formatClipSeconds,
    isCaptureVideoCaptureId,
    isCaptureVideosNotSignedIn,
    isMissingCaptureVideosFunction,
    publicVideoLink,
    sortCaptureVideoRows
} from "@/lib/capture-videos";

const CARD = "6f1c2b9e-1111-4a6b-8c3d-0123456789ab";
const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const CLIPS = "https://wwhsdzpczekgdlobwaej.supabase.co/storage/v1/object/public/ark-moment-clips";
const SIGNED = "https://wwhsdzpczekgdlobwaej.supabase.co/storage/v1/object/sign";

/** A `capture_videos_v1` row in the server's shape; kinds override what differs. */
function row(over: Record<string, unknown> = {}) {
    return {
        id: ID(1), kind: "moment", capture_id: CARD, video_url: `${CLIPS}/m1.mp4`, poster_url: `${CLIPS}/m1.jpg`,
        storage_bucket: null, storage_path: null, poster_bucket: null, poster_path: null, seconds: "12.5",
        created_at: "2026-12-09T10:00:00+00:00", caption: null,
        detail: {moment_id: ID(1), kind: "first_hunt", species_name: "Red Fox", power_name: "Pounce Sense", power_line: "Listen, then leap.", video_url: `${CLIPS}/m1.mp4`, poster_url: `${CLIPS}/m1.jpg`},
        share_url: "https://animaldex.app/videos/ark-moment/00000000-0000-4000-8000-000000000001", is_public: true,
        ...over
    };
}

const lesson = (over: Record<string, unknown> = {}) => row({
    id: ID(2), kind: "lesson", video_url: null, poster_url: null, storage_bucket: "species-explainer-clips", storage_path: `${CARD}/en.mp4`,
    seconds: 41, created_at: "2026-12-08T10:00:00Z", caption: "The fox that learned to wait", detail: {locale: "en"},
    share_url: "https://animaldex.app/app/videos/00000000-0000-4000-8000-000000000002", is_public: false, ...over
});

const upload = (over: Record<string, unknown> = {}) => row({
    id: ID(3), kind: "upload", video_url: null, poster_url: null, storage_bucket: "capture-media", storage_path: `u/${CARD}/clip.mp4`,
    poster_bucket: "capture-media", poster_path: `u/${CARD}/clip.jpg`, seconds: 8, created_at: "2026-12-07T10:00:00Z", caption: "Red Fox", detail: {},
    share_url: null, is_public: false, ...over
});

test("a moment row decodes with its numeric seconds, public URLs and share link", () => {
    const decoded = decodeCaptureVideoRow(row());
    assert.ok(decoded);
    assert.equal(decoded.kind, "moment");
    assert.equal(decoded.seconds, 12.5);
    assert.equal(decoded.videoUrl, `${CLIPS}/m1.mp4`);
    assert.equal(decoded.captureId, CARD);
    assert.equal(decoded.isPublic, true);
    assert.equal(decoded.shareUrl, "https://animaldex.app/videos/ark-moment/00000000-0000-4000-8000-000000000001");
});

test("junk rows are dropped: no id, an unknown kind, no date; non-https URLs are not kept", () => {
    assert.equal(decodeCaptureVideoRow(null), null);
    assert.equal(decodeCaptureVideoRow([]), null);
    assert.equal(decodeCaptureVideoRow(row({id: "nope"})), null);
    assert.equal(decodeCaptureVideoRow(row({kind: "reel"})), null);
    assert.equal(decodeCaptureVideoRow(row({created_at: null})), null);
    assert.equal(decodeCaptureVideoRow(row({created_at: "yesterday"})), null);
    const insecure = decodeCaptureVideoRow(row({video_url: "http://x.test/a.mp4", poster_url: "javascript:alert(1)", detail: null, share_url: "ftp://x"}));
    assert.equal(insecure?.videoUrl, null);
    assert.equal(insecure?.posterUrl, null);
    assert.equal(insecure?.shareUrl, null);
});

test("a moment's URLs fall back to its detail's; a story keeps its message as the caption", () => {
    const moment = decodeCaptureVideoRow(row({video_url: null, poster_url: null}));
    assert.equal(moment?.videoUrl, `${CLIPS}/m1.mp4`);
    assert.equal(moment?.posterUrl, `${CLIPS}/m1.jpg`);
    const story = decodeCaptureVideoRow(row({id: ID(4), kind: "story", caption: "I found the burrow at last.", detail: {worth: "milestone"}}));
    assert.equal(story?.caption, "I found the burrow at last.");
});

test("lesson and upload rows name exactly what to sign, in their own bucket only", () => {
    const l = decodeCaptureVideoRow(lesson())!;
    assert.deepEqual(captureVideoSignTargets(l), {play: {bucket: "species-explainer-clips", path: `${CARD}/en.mp4`}, poster: null});
    const u = decodeCaptureVideoRow(upload())!;
    assert.deepEqual(captureVideoSignTargets(u), {
        play: {bucket: "capture-media", path: `u/${CARD}/clip.mp4`},
        poster: {bucket: "capture-media", path: `u/${CARD}/clip.jpg`}
    });
    // A poster-less upload signs only the video.
    assert.equal(captureVideoSignTargets(decodeCaptureVideoRow(upload({poster_bucket: null, poster_path: null}))!).poster, null);
    // Public rows sign nothing.
    assert.deepEqual(captureVideoSignTargets(decodeCaptureVideoRow(row())!), {play: null, poster: null});
    assert.deepEqual(captureVideoSignTargets(decodeCaptureVideoRow(row({id: ID(4), kind: "story", detail: {}}))!), {play: null, poster: null});
});

test("another bucket, a traversal or an absolute path is never signed", () => {
    assert.equal(captureVideoSignTargets(decodeCaptureVideoRow(lesson({storage_bucket: "captures"}))!).play, null);
    assert.equal(captureVideoSignTargets(decodeCaptureVideoRow(upload({storage_bucket: "species-explainer-clips"}))!).play, null);
    assert.equal(captureVideoSignTargets(decodeCaptureVideoRow(lesson({storage_path: "../secret/a.mp4"}))!).play, null);
    assert.equal(captureVideoSignTargets(decodeCaptureVideoRow(lesson({storage_path: "/a.mp4"}))!).play, null);
    assert.equal(captureVideoSignTargets(decodeCaptureVideoRow(upload({poster_path: "a/../../b.jpg"}))!).poster, null);
    assert.equal(captureVideoSignTargets(decodeCaptureVideoRow(lesson({storage_path: null}))!).play, null);
});

test("a video is built from the row and its signed URLs; no URL, no video", () => {
    const l = decodeCaptureVideoRow(lesson())!;
    assert.equal(captureVideoFromRow(l), null);
    assert.equal(captureVideoFromRow(l, {playUrl: "not a url"}), null);
    const video = captureVideoFromRow(l, {playUrl: `${SIGNED}/species-explainer-clips/a.mp4?token=t`});
    assert.ok(video);
    assert.equal(video.playUrl, `${SIGNED}/species-explainer-clips/a.mp4?token=t`);
    assert.equal(video.posterUrl, null);
    assert.equal(video.caption, "The fox that learned to wait");
    assert.equal(video.speciesName, null);
    const u = captureVideoFromRow(decodeCaptureVideoRow(upload())!, {playUrl: `${SIGNED}/capture-media/c.mp4?token=t`, posterUrl: `${SIGNED}/capture-media/c.jpg?token=t`});
    assert.equal(u?.posterUrl, `${SIGNED}/capture-media/c.jpg?token=t`);
});

test("a video offers a link only when somebody else can open it", () => {
    const moment = `https://animaldex.app/videos/ark-moment/${ID(1)}`;
    const card = `https://animaldex.app/videos/card-video/${ID(1)}`;
    const own = `https://animaldex.app/app/videos/${ID(1)}`;
    // A published moment has its own page. One that is not published has none, whatever address the database names.
    assert.equal(publicVideoLink({kind: "moment", shareUrl: moment, isPublic: true}), moment);
    assert.equal(publicVideoLink({kind: "moment", shareUrl: card, isPublic: true}), null);
    assert.equal(publicVideoLink({kind: "moment", shareUrl: null, isPublic: false}), null);
    // A public card's lesson and upload; a private card's open for their owner only.
    assert.equal(publicVideoLink({kind: "lesson", shareUrl: card, isPublic: true}), card);
    assert.equal(publicVideoLink({kind: "upload", shareUrl: own, isPublic: false}), null);
    const unpublished = captureVideoFromRow(decodeCaptureVideoRow(row({share_url: card, is_public: true}))!)!;
    assert.deepEqual([unpublished.shareUrl, unpublished.isPublic], [null, false]);
    const published = captureVideoFromRow(decodeCaptureVideoRow(row({share_url: moment, is_public: true}))!)!;
    assert.deepEqual([published.shareUrl, published.isPublic], [moment, true]);
});

test("a moment's words come from its detail, never from a caption", () => {
    const m = captureVideoFromRow(decodeCaptureVideoRow(row())!)!;
    assert.equal(m.caption, null);
    assert.equal(m.speciesName, "Red Fox");
    assert.equal(m.powerName, "Pounce Sense");
    assert.equal(m.powerLine, "Listen, then leap.");
    assert.deepEqual(captureVideoText(m, ARK_MOMENTS_WORDS_EN), {title: "Red Fox", line: "Pounce Sense: Listen, then leap."});
    assert.deepEqual(captureVideoText({...m, powerLine: null}, ARK_MOMENTS_WORDS_EN), {title: "Red Fox", line: "Pounce Sense"});
    assert.deepEqual(captureVideoText({...m, powerName: null, powerLine: null, speciesName: null}, ARK_MOMENTS_WORDS_EN), {title: "In the Ark", line: null});
});

test("story, lesson and upload say their caption, else the kind's label", () => {
    const l = captureVideoFromRow(decodeCaptureVideoRow(lesson())!, {playUrl: `${SIGNED}/species-explainer-clips/a.mp4?t=1`})!;
    assert.deepEqual(captureVideoText(l, ARK_MOMENTS_WORDS_EN), {title: "The fox that learned to wait", line: null});
    assert.deepEqual(captureVideoText({...l, caption: null}, ARK_MOMENTS_WORDS_EN), {title: "Lesson video", line: null});
    assert.deepEqual(captureVideoText({...l, kind: "story", caption: null}, ARK_MOMENTS_WORDS_EN), {title: "Its story", line: null});
    assert.equal(captureVideoKindLabel("upload", ARK_MOMENTS_WORDS_EN), "Your video");
    assert.equal(captureVideoKindLabel("moment", ARK_MOMENTS_WORDS_EN), "In the Ark");
});

test("the rule: the newest plays for everyone, older clips need a verified Pro", () => {
    assert.equal(captureVideoAccess(0, false), "play");
    assert.equal(captureVideoAccess(0, null), "play");
    assert.equal(captureVideoAccess(0, true), "play");
    assert.equal(captureVideoAccess(1, false), "pro");
    assert.equal(captureVideoAccess(1, null), "pro");
    assert.equal(captureVideoAccess(7, null), "pro");
    assert.equal(captureVideoAccess(1, true), "play");
    assert.equal(captureVideoAccess(7, true), "play");
});

test("rows sort newest first, equal dates by id", () => {
    const a = {id: "a", createdAt: "2026-12-01T00:00:00Z"};
    const b = {id: "b", createdAt: "2026-12-05T00:00:00Z"};
    const c = {id: "c", createdAt: "2026-12-05T00:00:00Z"};
    assert.deepEqual(sortCaptureVideoRows([a, c, b]).map((x) => x.id), ["b", "c", "a"]);
});

test("the API's answer decodes; an unavailable or malformed one hides the strip", () => {
    const video = captureVideoFromRow(decodeCaptureVideoRow(row())!)!;
    const older = {...video, id: ID(9), createdAt: "2026-11-01T00:00:00Z"};
    const body = decodeCaptureVideosBody({available: true, videos: [older, video, {junk: true}, {...video, playUrl: "http://x"}]});
    assert.equal(body.available, true);
    assert.deepEqual(body.videos.map((x) => x.id), [video.id, older.id]);
    assert.deepEqual(decodeCaptureVideosBody({available: false, videos: []}), {available: false, videos: []});
    assert.deepEqual(decodeCaptureVideosBody({available: true}), {available: false, videos: []});
    assert.deepEqual(decodeCaptureVideosBody(null), {available: false, videos: []});
    assert.deepEqual(decodeCaptureVideosBody({available: true, videos: []}), {available: true, videos: []});
});

test("a missing function (PGRST202) and a signed-out answer are told apart from a failure", () => {
    assert.equal(isMissingCaptureVideosFunction({code: "PGRST202", message: "Could not find the function public.capture_videos_v1(p_capture_id) in the schema cache"}), true);
    assert.equal(isMissingCaptureVideosFunction({code: "42883", message: "function capture_videos_v1(uuid) does not exist"}), true);
    assert.equal(isMissingCaptureVideosFunction({code: "57014", message: "canceling statement due to statement timeout"}), false);
    assert.equal(isMissingCaptureVideosFunction(null), false);
    assert.equal(isCaptureVideosNotSignedIn({code: "28000", message: "not_authenticated"}), true);
    assert.equal(isCaptureVideosNotSignedIn({code: "57014", message: "timeout"}), false);
    assert.equal(isCaptureVideosNotSignedIn(null), false);
});

test("capture ids and clip lengths", () => {
    assert.equal(isCaptureVideoCaptureId(CARD), true);
    assert.equal(isCaptureVideoCaptureId("nope"), false);
    assert.equal(isCaptureVideoCaptureId(null), false);
    assert.equal(formatClipSeconds(12.4), "0:12");
    assert.equal(formatClipSeconds(41), "0:41");
    assert.equal(formatClipSeconds(75), "1:15");
    assert.equal(formatClipSeconds(0.2), "0:01");
    assert.equal(formatClipSeconds(null), null);
    assert.equal(formatClipSeconds(0), null);
});

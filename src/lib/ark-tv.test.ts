import assert from "node:assert/strict";
import {readFileSync, readdirSync} from "node:fs";
import path from "node:path";
import test from "node:test";
import {
    ARK_TV_WORDS_EN,
    animalsAt,
    arkTvAnimalSlug,
    arkTvPlayerWordsOf,
    arkTvWordsOf,
    chapterAt,
    cueAt,
    decodeArkTvConfig,
    decodeArkTvSidecar,
    formatArkTvTime,
    isLiveDuration,
    parseVtt,
    sidecarHasAnimals,
    youtubeEmbedUrl
} from "./ark-tv";

const CLIP = "https://wwhsdzpczekgdlobwaej.supabase.co/storage/v1/object/public/ark-moment-clips/2026-12-21/fcf17f25-e229-4c76-a4ab-bcf3053ffb14-b6d3feeb";

// The seed row of migration 20270284100000_ark_tv.sql, as ark_tv_config_v1() answers it.
const SEED_ANSWER = {
    ok: true,
    enabled: true,
    kind: "mp4",
    url: `${CLIP}.mp4`,
    title: "Ark TV (test clip)",
    captions_url: `${CLIP}.vtt`,
    sidecar: {
        version: 1,
        chapters: [
            {start: 0, end: 4.2, title: "Keeping watch", animals: [{speciesId: "4d02364b-30ba-4f45-8280-1ce36c5ed26a", slug: "great-egret", name: "Great Egret", role: "lead"}]},
            {start: 4.2, end: 10, title: "Thank you", animals: [
                {speciesId: "573fd013-27a2-4559-851a-2760d63bdd51", slug: "australian-wood-duck", name: "Australian Wood Duck", role: "ally"},
                {speciesId: "4d02364b-30ba-4f45-8280-1ce36c5ed26a", slug: "great-egret", name: "Great Egret", role: "lead"}
            ]}
        ]
    },
    updated_at: "2026-12-22T00:30:00Z"
};

test("config: off, not for this account and anything unreadable all read as no Ark TV", () => {
    assert.equal(decodeArkTvConfig({ok: true, enabled: false}), null);
    assert.equal(decodeArkTvConfig({ok: true}), null);
    assert.equal(decodeArkTvConfig({ok: false, enabled: true, kind: "mp4", url: "https://a.b/c.mp4"}), null);
    assert.equal(decodeArkTvConfig({ok: true, enabled: "true", kind: "mp4", url: "https://a.b/c.mp4"}), null);
    assert.equal(decodeArkTvConfig(null), null);
    assert.equal(decodeArkTvConfig("nope"), null);
    assert.equal(decodeArkTvConfig([]), null);
    assert.equal(decodeArkTvConfig({code: "PGRST202", message: "Could not find the function"}), null);
    assert.equal(decodeArkTvConfig({ok: true, enabled: true, kind: "dash", url: "https://a.b/c.mpd"}), null, "an unknown kind");
    assert.equal(decodeArkTvConfig({ok: true, enabled: true, kind: "mp4", url: "http://a.b/c.mp4"}), null, "https only");
    assert.equal(decodeArkTvConfig({ok: true, enabled: true, kind: "mp4", url: "javascript:alert(1)"}), null);
    assert.equal(decodeArkTvConfig({ok: true, enabled: true, kind: "mp4"}), null);
});

test("config: the seed answer decodes; null optional fields are dropped, a non-https optional url is ignored", () => {
    const config = decodeArkTvConfig(SEED_ANSWER);
    assert.ok(config);
    assert.equal(config.kind, "mp4");
    assert.equal(config.url, `${CLIP}.mp4`);
    assert.equal(config.title, "Ark TV (test clip)");
    assert.equal(config.captionsUrl, `${CLIP}.vtt`);
    assert.equal(config.posterUrl, null);
    assert.equal(config.sidecarUrl, null);
    assert.ok(config.sidecar);
    const bare = decodeArkTvConfig({ok: true, enabled: true, kind: "hls", url: "https://cdn.example/live.m3u8", title: "  ", poster_url: "http://insecure/x.jpg", captions_url: 7});
    assert.ok(bare);
    assert.equal(bare.title, "Ark TV");
    assert.equal(bare.posterUrl, null);
    assert.equal(bare.captionsUrl, null);
});

test("YouTube: the id from v=, youtu.be, /live/ and /embed/, and a channel's live_stream embed", () => {
    const id = "dQw4w9WgXcQ";
    const want = `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&playsinline=1&rel=0&modestbranding=1&cc_load_policy=1`;
    assert.equal(youtubeEmbedUrl(`https://www.youtube.com/watch?v=${id}`), want);
    assert.equal(youtubeEmbedUrl(`https://www.youtube.com/watch?v=${id}&t=30s`), want);
    assert.equal(youtubeEmbedUrl(`https://youtu.be/${id}?si=abc`), want);
    assert.equal(youtubeEmbedUrl(`https://www.youtube.com/live/${id}`), want);
    assert.equal(youtubeEmbedUrl(`https://www.youtube.com/embed/${id}`), want);
    assert.equal(youtubeEmbedUrl(`https://www.youtube-nocookie.com/embed/${id}?rel=1`), want);
    assert.equal(
        youtubeEmbedUrl("https://www.youtube.com/embed/live_stream?channel=UCabc_DEF-123"),
        "https://www.youtube-nocookie.com/embed/live_stream?channel=UCabc_DEF-123&autoplay=1&playsinline=1&rel=0&modestbranding=1&cc_load_policy=1"
    );
});

test("YouTube: anything that is not a YouTube video with an 11-character id is refused", () => {
    assert.equal(youtubeEmbedUrl("https://example.com/watch?v=dQw4w9WgXcQ"), null);
    assert.equal(youtubeEmbedUrl("https://evil-youtube.com/embed/dQw4w9WgXcQ"), null);
    assert.equal(youtubeEmbedUrl("http://www.youtube.com/watch?v=dQw4w9WgXcQ"), null);
    assert.equal(youtubeEmbedUrl("https://www.youtube.com/watch?v=short"), null);
    assert.equal(youtubeEmbedUrl("https://www.youtube.com/watch"), null);
    assert.equal(youtubeEmbedUrl("https://www.youtube.com/embed/live_stream?channel=a b"), null);
    assert.equal(youtubeEmbedUrl("https://www.youtube.com/embed/live_stream"), null);
    assert.equal(youtubeEmbedUrl("not a url"), null);
});

const VTT = `WEBVTT

NOTE a note block
that is skipped

1
00:00:00.450 --> 00:00:03.886
<v Great Egret>You must stay back, little duck! I see a giant python creeping nearby.

2
00:00:04.486 --> 00:00:09.139 align:center
<v Australian Wood Duck>Your loud call scared him away.</v>
<v Great Egret><i>Any time</i> &amp; always.

STYLE
::cue { color: red }

01:02:03.500 --> 01:02:05.000
Plain line, no id, hours form.

00:10.000 --> 00:12.000
Minutes form.

00:20.000 --> 00:19.000
end before start is skipped
`;

test("WebVTT: ids, settings, voice tags, other tags, entities, hours and minute-only times", () => {
    const cues = parseVtt(VTT);
    assert.deepEqual(cues.map((cue) => [cue.start, cue.end]), [[0.45, 3.886], [4.486, 9.139], [10, 12], [3723.5, 3725]]);
    assert.equal(cues[0].text, "Great Egret: You must stay back, little duck! I see a giant python creeping nearby.");
    assert.equal(cues[1].text, "Australian Wood Duck: Your loud call scared him away.\nGreat Egret: Any time & always.");
    assert.equal(cues[2].text, "Minutes form.");
    assert.equal(cues[3].text, "Plain line, no id, hours form.");
    assert.deepEqual(parseVtt(""), []);
    assert.deepEqual(parseVtt("WEBVTT\n\n"), []);
    assert.deepEqual(parseVtt("not a caption file"), []);
    assert.equal(parseVtt("\uFEFFWEBVTT\r\n\r\n1\r\n00:00:01.000 --> 00:00:02.000\r\nHi\r\n").length, 1, "a BOM and CRLF");
});

test("WebVTT: the cue under the playhead, between cues, and overlapping cues", () => {
    const cues = parseVtt(VTT);
    assert.equal(cueAt(cues, 0.2), null, "before the first");
    assert.equal(cueAt(cues, 0.45)?.text.startsWith("Great Egret: You must"), true);
    assert.equal(cueAt(cues, 3.886), null, "a cue's end is exclusive");
    assert.equal(cueAt(cues, 4), null, "between cues");
    assert.equal(cueAt(cues, 5)?.text.startsWith("Australian Wood Duck"), true);
    assert.equal(cueAt(cues, 11)?.text, "Minutes form.");
    assert.equal(cueAt(cues, 99999), null);
    assert.equal(cueAt([], 1), null);
    const overlap = parseVtt("WEBVTT\n\n00:00:00.000 --> 00:00:10.000\nlong\n\n00:00:02.000 --> 00:00:03.000\nshort\n");
    assert.equal(cueAt(overlap, 2.5)?.text, "short", "the one that started last");
    assert.equal(cueAt(overlap, 5)?.text, "long", "the long one again after the short one ends");
});

test("WebVTT: the seed clip's real captions file shape (voice tags, no ids needed)", () => {
    const cues = parseVtt("WEBVTT\n\n1\n00:00:00.450 --> 00:00:03.886\n<v Great Egret>You must stay back, little duck! I see a giant python creeping nearby.\n\n2\n00:00:04.486 --> 00:00:09.139\n<v Australian Wood Duck>Your loud call scared him away. Thank you for keeping watch tonight, egret.\n");
    assert.equal(cues.length, 2);
    assert.equal(cueAt(cues, 5)?.text.startsWith("Australian Wood Duck: Your loud call"), true);
});

test("sidecar: the seed's chapters decode; the animals at a time are the chapter's, once each", () => {
    const sidecar = decodeArkTvSidecar(SEED_ANSWER.sidecar);
    assert.ok(sidecar);
    assert.equal(sidecar.chapters.length, 2);
    assert.equal(sidecarHasAnimals(sidecar), true);
    assert.equal(chapterAt(sidecar, 1)?.title, "Keeping watch");
    assert.equal(chapterAt(sidecar, 4.2)?.title, "Thank you", "a chapter's end is exclusive, the next one's start is inclusive");
    assert.equal(chapterAt(sidecar, 10), null, "after the last chapter");
    assert.equal(chapterAt(null, 1), null);
    assert.deepEqual(animalsAt(sidecar, 1).map((animal) => animal.name), ["Great Egret"]);
    assert.deepEqual(animalsAt(sidecar, 6).map((animal) => animal.name), ["Australian Wood Duck", "Great Egret"]);
    assert.deepEqual(animalsAt(sidecar, 50), []);
    assert.deepEqual(animalsAt(null, 1), []);
});

test("sidecar: permissive decoding (snake_case ids, JSON text, unknown keys) and what it skips", () => {
    const decoded = decodeArkTvSidecar(JSON.stringify({
        version: 9,
        extra: true,
        chapters: [
            {start: 30, end: 60, animals: [{species_id: "s1", animal_id: "a1", name: "Lapwing", future: 1}, {name: "No ids at all"}, "junk", null, {slug: "mugger-crocodile"}]},
            {start: 0, end: 30, title: "First", animals: []},
            {start: "0", end: 10, animals: [{slug: "x"}]},
            {start: 5, end: 5, animals: [{slug: "x"}]},
            {start: 20, end: 10, animals: [{slug: "x"}]},
            {start: -3, end: 10, animals: [{slug: "x"}]},
            "junk"
        ]
    }));
    assert.ok(decoded);
    assert.deepEqual(decoded.chapters.map((chapter) => [chapter.start, chapter.end]), [[0, 30], [30, 60]], "sorted, bad chapters skipped");
    const [first, second] = decoded.chapters;
    assert.equal(first.title, "First");
    assert.deepEqual(first.animals, []);
    assert.deepEqual(second.animals, [
        {animalId: "a1", speciesId: "s1", slug: null, name: "Lapwing", role: null},
        {animalId: null, speciesId: null, slug: "mugger-crocodile", name: "Mugger Crocodile", role: null}
    ]);
    assert.equal(sidecarHasAnimals(decoded), true);
    assert.equal(sidecarHasAnimals({chapters: [first]}), false, "a chapter with nobody named is no Who's this");
});

test("sidecar: nothing usable reads as none", () => {
    assert.equal(decodeArkTvSidecar(null), null);
    assert.equal(decodeArkTvSidecar("{not json"), null);
    assert.equal(decodeArkTvSidecar({}), null);
    assert.equal(decodeArkTvSidecar({chapters: []}), null);
    assert.equal(decodeArkTvSidecar({chapters: [{start: "a", end: "b"}]}), null);
    assert.equal(decodeArkTvSidecar([1, 2]), null);
    assert.equal(sidecarHasAnimals(null), false);
});

test("species slug for the card and chat paths: the sidecar's own, else made from the name", () => {
    assert.equal(arkTvAnimalSlug({animalId: null, speciesId: null, slug: "great-egret", name: "x", role: null}), "great-egret");
    assert.equal(arkTvAnimalSlug({animalId: null, speciesId: "s", slug: null, name: "Australian Wood Duck", role: null}), "australian-wood-duck");
    assert.equal(arkTvAnimalSlug({animalId: null, speciesId: "s", slug: "../../etc", name: "Saffron Finch", role: null}), "saffron-finch", "an unsafe slug is not used");
    assert.equal(arkTvAnimalSlug({animalId: null, speciesId: "s", slug: null, name: "", role: null}), null);
});

test("live: youtube_live always, hls when the duration is not finite, mp4 never; times print as m:ss", () => {
    assert.equal(isLiveDuration("youtube_live", 10), true);
    assert.equal(isLiveDuration("hls", Infinity), true);
    assert.equal(isLiveDuration("hls", NaN), true);
    assert.equal(isLiveDuration("hls", 120), false);
    assert.equal(isLiveDuration("mp4", Infinity), false);
    assert.equal(formatArkTvTime(0), "0:00");
    assert.equal(formatArkTvTime(65.9), "1:05");
    assert.equal(formatArkTvTime(3723), "1:02:03");
    assert.equal(formatArkTvTime(NaN), "0:00");
});

test("words: English key by key where a bundle lacks one, and every language file has all ten Ark TV words", () => {
    assert.deepEqual(arkTvWordsOf(undefined), ARK_TV_WORDS_EN);
    assert.equal(arkTvWordsOf({watch: "Ver Ark TV", subtitle: "  "}).watch, "Ver Ark TV");
    assert.equal(arkTvWordsOf({watch: "Ver Ark TV", subtitle: "  "}).subtitle, ARK_TV_WORDS_EN.subtitle);
    const dir = path.join(process.cwd(), "src/data/locales");
    const files = [path.join(dir, "en.json"), path.join(dir, "id.json"), ...readdirSync(path.join(dir, "ark")).filter((name) => name.endsWith(".json")).map((name) => path.join(dir, "ark", name))];
    assert.equal(files.length, 45);
    const keys = Object.keys(ARK_TV_WORDS_EN).sort();
    for (const file of files) {
        const tv = ((JSON.parse(readFileSync(file, "utf8")).ark as {tv?: Record<string, unknown>}).tv ?? {}) as Record<string, unknown>;
        assert.deepEqual(Object.keys(tv).sort(), keys, `${path.basename(file)}: ark.tv keys`);
        for (const key of keys) assert.ok(typeof tv[key] === "string" && (tv[key] as string).trim(), `${path.basename(file)}: ark.tv.${key}`);
    }
    const en = JSON.parse(readFileSync(path.join(dir, "en.json"), "utf8")).ark.tv;
    assert.deepEqual(en, ARK_TV_WORDS_EN, "en.json is the code's English");
});

test("the player's words: all from the Ark's own namespace, in every language, English where one is missing", () => {
    const empty = arkTvPlayerWordsOf(undefined);
    assert.equal(empty.play, "Play");
    assert.equal(empty.fullscreen, "Full screen");
    assert.equal(empty.tv.watch, "Watch Ark TV");
    const dir = path.join(process.cwd(), "src/data/locales");
    const english = arkTvPlayerWordsOf(JSON.parse(readFileSync(path.join(dir, "en.json"), "utf8")).ark);
    assert.deepEqual(english, {...empty, tv: ARK_TV_WORDS_EN}, "en.json says what the code's fallbacks say");
    for (const name of readdirSync(path.join(dir, "ark")).filter((file) => file.endsWith(".json"))) {
        const words = arkTvPlayerWordsOf(JSON.parse(readFileSync(path.join(dir, "ark", name), "utf8")).ark);
        for (const [key, value] of Object.entries(words)) {
            if (key !== "tv") assert.ok(typeof value === "string" && value.trim(), `${name} ${key}`);
        }
    }
});

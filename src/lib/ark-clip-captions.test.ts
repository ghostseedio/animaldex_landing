import assert from "node:assert/strict";
import test from "node:test";
import {
    activeCaptionIndex,
    activeWordIndex,
    arkClipCaptionUrls,
    captionChunks,
    isEmphaticWord,
    parseClipCaptions,
    pictureRect,
    wordPopScale,
    wordsSaid
} from "@/lib/ark-clip-captions";
import {arkClipCaptionWordsFor, ARK_CLIP_CAPTION_WORDS} from "@/lib/ark-clip-caption-words";

/** CLIP-CAPTIONS-UI: the clip's caption files, the films' chunking (golden vectors from compose.py) and the toggle's words. */

const BASE = "https://abc.supabase.co/storage/v1/object/public/ark-moment-clips";

/** A real voiced clip's `words.json` (a Glossy Ibis warns a Common Moorhen), reduced to what the captions read. */
const SAMPLE = {lines: [{"speaker": {"role": "helper", "name": "Glossy Ibis"}, "words": [{"w": "Hide,", "t0": 0.45, "t1": 0.717}, {"w": "moorhen,", "t0": 0.856, "t1": 1.262}, {"w": "that", "t0": 1.4, "t1": 1.667}, {"w": "big", "t0": 1.667, "t1": 1.889}, {"w": "python", "t0": 1.889, "t1": 2.249}, {"w": "is", "t0": 2.249, "t1": 2.424}, {"w": "creeping", "t0": 2.424, "t1": 2.876}, {"w": "toward", "t0": 2.876, "t1": 3.235}, {"w": "the", "t0": 3.235, "t1": 3.457}, {"w": "reeds!", "t0": 3.457, "t1": 3.77}]}, {"speaker": {"role": "helped", "name": "Common Moorhen"}, "words": [{"w": "Your", "t0": 4.693, "t1": 4.866}, {"w": "warning", "t0": 4.866, "t1": 5.128}, {"w": "scared", "t0": 5.128, "t1": 5.361}, {"w": "him", "t0": 5.361, "t1": 5.504}, {"w": "away,", "t0": 5.504, "t1": 5.676}, {"w": "my", "t0": 5.766, "t1": 5.879}, {"w": "friend.", "t0": 5.879, "t1": 6.111}]}, {"speaker": {"role": "helper", "name": "Glossy Ibis"}, "words": [{"w": "We", "t0": 6.92, "t1": 7.1}, {"w": "are", "t0": 7.1, "t1": 7.328}, {"w": "always", "t0": 7.328, "t1": 7.698}, {"w": "safer", "t0": 7.698, "t1": 8.02}, {"w": "together.", "t0": 8.02, "t1": 8.485}]}]};

/** `caption_chunks` of compose.py on each line of SAMPLE (rounded to 3 decimals). */
const GOLDEN: {t0: number; t1: number; words: string[]}[][] = [[{"t0": 0.41, "t1": 0.856, "words": ["Hide,"]}, {"t0": 0.816, "t1": 1.4, "words": ["moorhen,"]}, {"t0": 1.36, "t1": 2.424, "words": ["that", "big", "python", "is"]}, {"t0": 2.384, "t1": 3.235, "words": ["creeping", "toward"]}, {"t0": 3.195, "t1": 4.07, "words": ["the", "reeds!"]}], [{"t0": 4.653, "t1": 5.504, "words": ["Your", "warning", "scared", "him"]}, {"t0": 5.464, "t1": 5.766, "words": ["away,"]}, {"t0": 5.726, "t1": 6.411, "words": ["my", "friend."]}], [{"t0": 6.88, "t1": 8.02, "words": ["We", "are", "always", "safer"]}, {"t0": 7.98, "t1": 8.785, "words": ["together."]}]];

test("the sidecar files sit beside the clip, only in the Ark clips' buckets (moment clips and chat snaps)", () => {
    assert.deepEqual(arkClipCaptionUrls(`${BASE}/2026-12-21/ce5ca43d-1a2b3c.mp4`), {
        words: `${BASE}/2026-12-21/ce5ca43d-1a2b3c.words.json`,
        vtt: `${BASE}/2026-12-21/ce5ca43d-1a2b3c.vtt`
    });
    // A query or a fragment (a poster-frame hint) does not change the stem.
    assert.equal(arkClipCaptionUrls(`${BASE}/d/x-1.mp4#t=0.5`)?.words, `${BASE}/d/x-1.words.json`);
    assert.equal(arkClipCaptionUrls(`${BASE}/d/x-1.mp4?v=2`)?.vtt, `${BASE}/d/x-1.vtt`);
    // A chat snap's film is in its own bucket and has its files the same way.
    assert.equal(arkClipCaptionUrls("https://abc.supabase.co/storage/v1/object/public/ark-snaps/2026-12-21/a-1.mp4")?.words, "https://abc.supabase.co/storage/v1/object/public/ark-snaps/2026-12-21/a-1.words.json");
    // Other buckets, other files, no URL: no captions and no request.
    assert.equal(arkClipCaptionUrls("https://abc.supabase.co/storage/v1/object/public/story-videos/a.mp4"), null);
    assert.equal(arkClipCaptionUrls(`${BASE}/d/x-1.jpg`), null);
    assert.equal(arkClipCaptionUrls("http://abc.supabase.co/storage/v1/object/public/ark-moment-clips/d/x.mp4"), null);
    assert.equal(arkClipCaptionUrls("/images/home/ark/talk-komodo.mp4"), null);
    assert.equal(arkClipCaptionUrls(null), null);
    assert.equal(arkClipCaptionUrls(undefined), null);
});

test("the chunks are the films' (golden vectors from compose.py caption_chunks)", () => {
    SAMPLE.lines.forEach((line, index) => {
        const chunks = captionChunks(line.words, 0);
        assert.deepEqual(chunks.map((c) => ({t0: c.t0, t1: c.t1, words: c.words.map((w) => w.w)})), GOLDEN[index], `line ${index + 1}`);
    });
});

test("1 to 4 words, a break after a stop or a pause and before a conjunction", () => {
    const at = (text: string) => text.split(" ").map((w, i) => ({w, t0: i, t1: i + 0.9}));
    const rows = (words: {w: string; t0: number; t1: number}[]) => captionChunks(words).map((c) => c.words.map((w) => w.w).join(" "));
    assert.deepEqual(rows(at("one two three four five six seven")), ["one two three four", "five six seven"]);
    assert.deepEqual(rows(at("we ran home and he slept")), ["we ran home", "and he slept"]);
    assert.deepEqual(rows(at("no, wait! stop")), ["no,", "wait!", "stop"]);
    // A pause longer than 0.35 s ends a chunk.
    const paused = [{w: "a", t0: 0, t1: 0.2}, {w: "b", t0: 1, t1: 1.2}];
    assert.equal(captionChunks(paused).length, 2);
    assert.deepEqual(captionChunks([]), []);
});

test("words.json: lines in order, speakers coloured by first line, a hunter warm, malformed parts left out", () => {
    const captions = parseClipCaptions({
        lines: [
            {speaker: {role: "helper", name: "Glossy Ibis"}, words: [{w: "Hide,", t0: 0.5, t1: 0.9}, {w: "", t0: 1, t1: 1.2}, {w: "now", t0: 1.5, t1: 1.3}, {w: "run!", t0: "x", t1: 2}]},
            {speaker: {role: "hunter", name: "Python"}, words: [{w: "Ssss", t0: 2, t1: 2.5}]},
            {speaker: {role: "helped", name: null}, words: [{w: "Thanks", t0: 3, t1: 3.4}]},
            {speaker: {role: "helper", name: "Glossy Ibis"}, words: [{w: "Anytime", t0: 4, t1: 4.4}]},
            {words: "nope"},
            null
        ]
    });
    assert.ok(captions);
    assert.deepEqual(captions.chunks.map((c) => c.words.map((w) => w.w)), [["Hide,"], ["Ssss"], ["Thanks"], ["Anytime"]]);
    assert.deepEqual(captions.speakers.map((s) => s.name), ["Glossy Ibis", "Python", null]);
    assert.deepEqual(captions.chunks.map((c) => c.speaker), [0, 1, 2, 0]);
    assert.equal(captions.speakers[0].colour, "rgb(255,214,102)");
    assert.equal(captions.speakers[1].colour, "rgb(255,128,96)");
    assert.equal(captions.speakers[2].colour, "rgb(140,220,255)");
});

test("no usable word, no captions (never an error)", () => {
    assert.equal(parseClipCaptions(null), null);
    assert.equal(parseClipCaptions("text"), null);
    assert.equal(parseClipCaptions({}), null);
    assert.equal(parseClipCaptions({lines: []}), null);
    assert.equal(parseClipCaptions({lines: [{words: [{w: "x", t0: 2, t1: 1}]}]}), null);
});

test("the caption on screen is the last chunk that has started; the word said, the pop, the words said so far", () => {
    const captions = parseClipCaptions({lines: SAMPLE.lines});
    assert.ok(captions);
    assert.equal(activeCaptionIndex(captions, 0.1), -1);
    const first = activeCaptionIndex(captions, 0.5);
    assert.deepEqual(captions.chunks[first].words.map((w) => w.w), ["Hide,"]);
    // The 0.04 s overlap of two chunks: the later one wins.
    assert.deepEqual(captions.chunks[activeCaptionIndex(captions, 0.83)].words.map((w) => w.w), ["moorhen,"]);
    const chunk = captions.chunks[activeCaptionIndex(captions, 1.7)];
    assert.deepEqual(chunk.words.map((w) => w.w), ["that", "big", "python", "is"]);
    assert.equal(activeWordIndex(chunk, 1.7), 1);
    assert.equal(wordsSaid(chunk, 1.7), 1);
    assert.equal(activeWordIndex(chunk, 10), -1);
    // The pop eases up over 0.09 s: nothing at the start, full at the end (a bigger one for an emphatic word).
    assert.equal(wordPopScale({w: "that", t0: 1, t1: 2}, 1), 1);
    assert.ok(Math.abs(wordPopScale({w: "that", t0: 1, t1: 2}, 1.09) - 1.16) < 1e-9);
    assert.ok(Math.abs(wordPopScale({w: "never", t0: 1, t1: 2}, 5) - 1.3) < 1e-9);
});

test("emphatic words: the film's list, ALL CAPS, an exclamation", () => {
    assert.equal(isEmphaticWord("Never,"), true);
    assert.equal(isEmphaticWord("STOP"), true);
    assert.equal(isEmphaticWord("reeds!"), true);
    assert.equal(isEmphaticWord("python"), false);
    assert.equal(isEmphaticWord("I"), false);
});

test("a letterboxed clip's frame, a cropped clip's whole box", () => {
    assert.deepEqual(pictureRect(400, 400, 1080, 1920, "contain"), {left: 87.5, top: 0, width: 225, height: 400});
    assert.deepEqual(pictureRect(400, 400, 1080, 1920, "cover"), {left: 0, top: 0, width: 400, height: 400});
    // No size known yet: the box.
    assert.deepEqual(pictureRect(300, 500, 0, 0, "contain"), {left: 0, top: 0, width: 300, height: 500});
});

test("the toggle's words: both in all 45 languages, English under a language that is missing", () => {
    const languages = Object.keys(ARK_CLIP_CAPTION_WORDS);
    assert.equal(languages.length, 45);
    for (const language of languages) {
        assert.ok(ARK_CLIP_CAPTION_WORDS[language].captionsOn.trim(), `${language} captionsOn`);
        assert.ok(ARK_CLIP_CAPTION_WORDS[language].captionsOff.trim(), `${language} captionsOff`);
        assert.notEqual(ARK_CLIP_CAPTION_WORDS[language].captionsOn, ARK_CLIP_CAPTION_WORDS[language].captionsOff, language);
    }
    assert.equal(arkClipCaptionWordsFor("en").captionsOff, "Turn captions off");
    assert.equal(arkClipCaptionWordsFor("de").captionsOn, "Untertitel einschalten");
    assert.equal(arkClipCaptionWordsFor("zh-Hant").captionsOn, "開啟字幕");
    // A region of a language falls to the language; an unknown one to English.
    assert.equal(arkClipCaptionWordsFor("pt-BR").captionsOn, "Ativar legendas");
    assert.equal(arkClipCaptionWordsFor("zh-TW").captionsOn, "開啟字幕");
    assert.equal(arkClipCaptionWordsFor("xx").captionsOn, "Turn captions on");
});

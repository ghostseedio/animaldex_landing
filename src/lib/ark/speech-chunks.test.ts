import assert from "node:assert/strict";
import test from "node:test";
import {
    SPEECH_CHUNK_CHARS, SPEECH_CHUNK_WORDS, SPEECH_SILENT_LINE_HOLD, SPEECH_SILENT_PHRASE_SECONDS, SPEECH_SILENT_WORDS_PER_SECOND,
    speechChunkAt, speechChunkHold, speechChunks, speechSilentDuration, speechSilentLineSeconds, speechSilentTimeline, speechSilentWordSeconds,
    speechText, speechWords, speechWordSeconds
} from "@/lib/ark/speech-chunks";

const pieces = (text: string) => {
    const words = speechWords(text);
    return speechChunks(words).map(({from, to}) => words.slice(from, to).join(" "));
};

test("a short sentence is one piece", () => {
    assert.deepEqual(pieces("Hello there, friend!"), ["Hello there, friend!"]);
});

test("pieces end at a sentence's end, and at a comma once they have a few words", () => {
    assert.deepEqual(pieces("I dig all night. The soil is soft and full of tasty beetles, so I eat well."), [
        "I dig all night.",
        "The soil is soft and full",
        "of tasty beetles,",
        "so I eat well."
    ]);
});

test("a piece reaches a pause just ahead rather than cutting a phrase", () => {
    assert.deepEqual(pieces("Oh, I love sweet grass at dawn, when it is still wet with dew."), ["Oh, I love sweet grass at dawn,", "when it is still wet with dew."]);
});

test("no piece runs past the word or character cap, and every word is in exactly one piece", () => {
    const text = "Persistence means that valuable things are often buried deep beneath the ground where nobody thinks to look for them at all";
    const words = speechWords(text);
    const chunks = speechChunks(words);
    assert.equal(chunks[0].from, 0);
    assert.equal(chunks[chunks.length - 1].to, words.length);
    for (let i = 1; i < chunks.length; i++) assert.equal(chunks[i].from, chunks[i - 1].to);
    for (const chunk of chunks) {
        assert.ok(chunk.to - chunk.from <= SPEECH_CHUNK_WORDS + 2);
        assert.ok(words.slice(chunk.from, chunk.to).join(" ").length <= SPEECH_CHUNK_CHARS + 10);
    }
});

test("a sentence's last word is never left alone", () => {
    const got = pieces("One two three four five six seven. Next");
    assert.equal(got[0], "One two three four five six seven.");
});

test("markdown marks and drawings are not shown", () => {
    assert.equal(speechText("**Hi!** I'm a [fox](https://x.y).\n```\n/\\_/\\\n```\n- I *run* fast"), "Hi! I'm a fox. I run fast");
});

test("text with no spaces is cut into short runs", () => {
    const words = speechWords("我在夜里挖洞。土壤很软，里面有很多好吃的甲虫，所以我吃得很好。");
    assert.ok(words.length >= 3);
    assert.ok(words.every((word) => Array.from(word).length <= 14));
});

test("the piece for a word", () => {
    const chunks = [{from: 0, to: 3}, {from: 3, to: 5}];
    assert.equal(speechChunkAt(chunks, -1), 0);
    assert.equal(speechChunkAt(chunks, 2), 0);
    assert.equal(speechChunkAt(chunks, 3), 1);
    assert.equal(speechChunkAt(chunks, 9), 1);
    assert.equal(speechChunkAt([], 0), -1);
});

test("a word's time follows its syllables and its pause", () => {
    assert.ok(speechWordSeconds("caterpillar") > speechWordSeconds("cat"));
    assert.ok(speechWordSeconds("night.") > speechWordSeconds("night"));
    assert.ok(speechWordSeconds("夜里挖洞") > 0.2);
});

test("a piece is held long enough to read", () => {
    assert.equal(speechChunkHold(1), 1);
    assert.ok(speechChunkHold(6) > speechChunkHold(3));
    assert.ok(speechChunkHold(40) <= 2.6);
});

// -- Silent lines (owner 2026-12-21: "these dialogues are going too fast to read") ---------------------------------------------------

const SAMPLE = "Whenever you whistle, I answer from the tall grass. Then we both go quiet and listen to the river, until the evening comes.";

test("a silent word takes at least 0.4 s, so never more than 2.5 words a second, and longer words take longer", () => {
    assert.equal(SPEECH_SILENT_WORDS_PER_SECOND, 2.5);
    for (const word of ["I", "go", "cat", "night.", "whistle,", "caterpillar", "夜里挖洞"]) assert.ok(speechSilentWordSeconds(word) >= 0.4 - 1e-9, word);
    assert.ok(speechSilentWordSeconds("extraordinarily") > speechSilentWordSeconds("go"));
});

test("a silent line is said at 2.5 words a second at most, from its first word to its last", () => {
    const words = speechWords(SAMPLE);
    const {starts, ends} = speechSilentTimeline(words, speechChunks(words));
    assert.equal(starts.length, words.length);
    assert.equal(starts[0], 0);
    for (let i = 1; i < words.length; i += 1) assert.ok(starts[i] >= ends[i - 1] - 1e-9, "a word starts after the one before is said");
    assert.ok(words.length / ends[ends.length - 1] <= SPEECH_SILENT_WORDS_PER_SECOND + 1e-9, `${words.length} words in ${ends[ends.length - 1]} s`);
});

test("every piece stays up at least 1.2 s from its first word, however short", () => {
    for (const text of [SAMPLE, "Hi. Yes. No. Okay. Fine.", "Oh, I love sweet grass at dawn, when it is still wet with dew."]) {
        const words = speechWords(text);
        const chunks = speechChunks(words);
        const {starts} = speechSilentTimeline(words, chunks);
        for (let i = 1; i < chunks.length; i += 1) {
            assert.ok(starts[chunks[i].from] - starts[chunks[i - 1].from] >= SPEECH_SILENT_PHRASE_SECONDS - 1e-9, `${text}: piece ${i}`);
        }
    }
    // A one-word piece is the worst case.
    const words = speechWords("Hi. Yes. No.");
    const {starts} = speechSilentTimeline(words, speechChunks(words));
    assert.deepEqual(starts.map((start) => Math.round(start * 100) / 100), [0, 1.2, 2.4]);
});

test("the whole line is held at least 2.5 s after its last word before the next line", () => {
    const words = speechWords(SAMPLE);
    assert.ok(speechSilentLineSeconds(SAMPLE) >= speechSilentDuration(SAMPLE) + SPEECH_SILENT_LINE_HOLD - 1e-9);
    assert.equal(speechSilentLineSeconds(""), 0);
    assert.ok(words.length > 0);
});

test("a streaming line keeps the times it has and the words that come later start no earlier than now", () => {
    const first = speechWords("Whenever you whistle, I answer");
    const timed = speechSilentTimeline(first, speechChunks(first), 0);
    const all = speechWords("Whenever you whistle, I answer from the tall grass. Then we listen.");
    const grown = speechSilentTimeline(all, speechChunks(all), 30, timed);
    assert.deepEqual(grown.starts.slice(0, first.length), timed.starts);
    assert.ok(grown.starts[first.length] >= 30, "the text came late: its words begin from now");
});

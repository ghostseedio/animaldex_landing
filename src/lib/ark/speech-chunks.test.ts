import assert from "node:assert/strict";
import test from "node:test";
import {SPEECH_CHUNK_CHARS, SPEECH_CHUNK_WORDS, speechChunkAt, speechChunkHold, speechChunks, speechText, speechWords, speechWordSeconds} from "@/lib/ark/speech-chunks";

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

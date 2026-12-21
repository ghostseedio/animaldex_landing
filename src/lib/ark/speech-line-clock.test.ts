import assert from "node:assert/strict";
import test from "node:test";
import {
    SPEECH_VOICE_GRACE,
    SPEECH_VOICE_WAIT,
    SPEECH_VOICE_WAIT_MAX,
    SpeechLineClock
} from "@/lib/ark/speech-line-clock";

// VOICE-WAIT (owner 2026-12-21: "when i send a message, the dialogue starts straight away before the voice starts, then it
// resets"): a reply that will be spoken waits for its voice; it never starts on the silent clock and restarts on the voiced one.

const REPLY = "Hello there friend. I am a fox, and I like the morning very much.";
const SPOKEN = "Hello there friend. I am a fox, and I like the morning very much.";

/** The reply as the chat streams it: word by word, a space after each. */
function stream(clock: SpeechLineClock, text: string, from: number, step = 0.12): number {
    let at = from;
    for (const word of text.split(" ")) {
        clock.feed(`${word} `, at);
        at += step;
    }
    return at;
}

test("a voiced reply waits for its voice: dots, nothing lit, nothing advancing, however long the text takes", () => {
    const clock = new SpeechLineClock();
    clock.awaitVoice(0);
    const end = stream(clock, REPLY, 0);
    clock.end(end);
    for (const now of [0, 0.5, 1, 2, 3, end + 1]) {
        const view = clock.view(now);
        assert.ok(view, `${now}`);
        assert.equal(view!.waiting, true, `${now}`);
        assert.deepEqual(view!.words, ["…"]);
        assert.equal(view!.current, -1, "nothing lit");
        assert.equal(view!.saying, false);
    }
});

test("voice arrives late: it follows the voice from word one, with no restart", () => {
    const clock = new SpeechLineClock();
    clock.awaitVoice(0);
    const end = stream(clock, REPLY, 0);
    clock.end(end);
    // 3 s in (long after the silent clock would have lit word 5): still waiting.
    assert.equal(clock.view(3)?.waiting, true);
    // The voice's first word.
    clock.voice(0, SPOKEN, 3.2);
    const first = clock.view(3.2)!;
    assert.equal(first.waiting, false);
    assert.equal(first.current, 0, "from the first word, not from where a silent clock would be");
    assert.equal(first.chunkIndex, 0);
    assert.equal(first.words[0], "Hello");
    assert.equal(first.saying, true);
    // And it goes on with the voice.
    clock.voice(1, SPOKEN, 3.6);
    assert.equal(clock.view(3.6)!.current, 1);
    clock.voice(4, SPOKEN, 4.4);
    const later = clock.view(4.4)!;
    assert.equal(later.current, 4);
    assert.equal(later.words[4], "am");
    assert.equal(clock.isReleased, false, "the silent clock never ran");
});

test("a reply that is not going to be heard is read at once on the silent clock, as before", () => {
    const clock = new SpeechLineClock();
    stream(clock, REPLY, 10);
    const view = clock.view(10.5);
    assert.ok(view);
    assert.equal(view!.waiting, false);
    assert.ok(view!.current >= 0);
    assert.equal(view!.words[0], "Hello");
});

test("no voice starts: after the text is complete and the wait, the line is read on the silent clock, once, from word one", () => {
    const clock = new SpeechLineClock();
    clock.awaitVoice(0);
    const end = stream(clock, REPLY, 0);
    clock.end(end);
    // (Still inside the wait.)
    assert.equal(clock.view(end + SPEECH_VOICE_WAIT - 0.1)?.waiting, true);
    const release = end + SPEECH_VOICE_WAIT + 0.1;
    const view = clock.view(release)!;
    assert.equal(view.waiting, false);
    assert.equal(clock.isReleased, true);
    assert.equal(view.words[0], "Hello");
    assert.equal(view.current, 0, "the silent clock starts at the release, not seconds ahead");
    assert.equal(view.chunkIndex, 0);
    // A voice that comes after that does not restart it (once): the line is exactly where the silent clock alone has it.
    const control = new SpeechLineClock();
    control.awaitVoice(0);
    stream(control, REPLY, 0);
    control.end(end);
    control.view(release);
    clock.voice(0, SPOKEN, release + 1);
    const after = clock.view(release + 1)!;
    const expected = control.view(release + 1)!;
    assert.equal(after.waiting, false);
    assert.equal(after.current, expected.current);
    assert.equal(after.chunkIndex, expected.chunkIndex);
    assert.ok(after.current >= 1, "it has moved on with the clock; a voice's word 0 would have set it back");
    assert.equal(clock.hasVoice, false);
});

test("the voice failed or none is asked for: released after a short grace, never at once (its clip may only be about to be asked)", () => {
    const clock = new SpeechLineClock();
    clock.awaitVoice(0);
    const end = stream(clock, REPLY, 0);
    clock.end(end);
    // The text is typed out, nothing is loading yet: a moment's grace.
    clock.voiceAwaited(false, 2);
    assert.equal(clock.view(2 + SPEECH_VOICE_GRACE - 0.1)?.waiting, true);
    // Its clip is asked for within the grace: waiting goes on.
    clock.voiceAwaited(true, 2.5);
    assert.equal(clock.view(2 + SPEECH_VOICE_GRACE + 0.5)?.waiting, true);
    // It failed.
    clock.voiceAwaited(false, 3);
    assert.equal(clock.view(3 + SPEECH_VOICE_GRACE + 0.01)?.waiting, false);
    assert.equal(clock.isReleased, true);
});

test("a reply that never completes does not wait for ever", () => {
    const clock = new SpeechLineClock();
    clock.awaitVoice(5);
    clock.feed("Hello there friend ", 5);
    assert.equal(clock.view(5 + SPEECH_VOICE_WAIT_MAX - 1)?.waiting, true);
    assert.equal(clock.view(5 + SPEECH_VOICE_WAIT_MAX + 0.1)?.waiting, false);
});

test("asking to wait again while waiting keeps the first wait's start (no extra seconds)", () => {
    const clock = new SpeechLineClock();
    clock.awaitVoice(0);
    clock.awaitVoice(20);
    clock.feed("Hi there ", 0);
    assert.equal(clock.view(SPEECH_VOICE_WAIT_MAX + 0.1)?.waiting, false);
});

test("a voice word beyond the first is followed as it is (a clip that began a little late)", () => {
    const clock = new SpeechLineClock();
    clock.awaitVoice(0);
    const end = stream(clock, REPLY, 0);
    clock.end(end);
    clock.voice(2, SPOKEN, 2);
    const view = clock.view(2)!;
    assert.equal(view.waiting, false);
    assert.equal(view.current, 2);
});

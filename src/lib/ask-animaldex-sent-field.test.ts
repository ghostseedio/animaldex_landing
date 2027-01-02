import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";

import {afterSentEcho, leftAfterSend} from "./ask-animaldex/sent-field";

const echo = (sent: string, value: string, more: {before?: string; inputType?: string; now?: number} = {}) =>
    afterSentEcho({sent, sentAt: 1000, before: "", value, now: 1200, ...more});

test("the keyboard writing the sent message back leaves the field empty", () => {
    assert.equal(echo("Explain your lesson", "Explain your lesson"), "");
    assert.equal(echo("Explain your lessn", "Explain your lesson", {inputType: "insertReplacementText"}), "", "its last word corrected");
    assert.equal(echo("Explain your lesson to me", "explain your lesson"), "", "its dictation begins again");
    assert.equal(echo("Explain your lesson", "Explain your lesson. And why"), "And why", "what is new stays");
});

test("what a person types, picks, pastes or brings back is theirs", () => {
    assert.equal(echo("Explain your lesson", "E"), null);
    assert.equal(echo("yes", "yesterday"), null);
    assert.equal(echo("Why do you sing", "Why"), null, "one word from the keyboard's row");
    assert.equal(echo("Why do you sing", "Why not"), null);
    assert.equal(echo("Explain your lesson", "Explain your lesson", {inputType: "insertFromPaste"}), null);
    assert.equal(echo("Explain your lesson", "Explain your lesson", {inputType: "historyUndo"}), null);
    assert.equal(echo("Explain your lesson", "Explain your lesson", {now: 9000}), null, "later on");
    assert.equal(echo("ab", "ab", {before: "a"}), null, "typed letter by letter");
});

test("words typed while the send waited for the consent stay", () => {
    assert.equal(leftAfterSend("Hello robin ", "Hello robin"), "");
    assert.equal(leftAfterSend("Hello robin and you", "Hello robin"), "and you");
    assert.equal(leftAfterSend("Something else", "Hello robin"), "Something else");
});

test("sending ends the dictation for good, and Enter never sends half a composed word", () => {
    const chat = readFileSync("src/components/ask-animaldex/ask-conversation.tsx", "utf8");
    const bar = readFileSync("src/components/ark/ark-talk-bar.tsx", "utf8");
    const dictation = readFileSync("src/components/ask-animaldex/use-dictation.ts", "utf8");
    assert.match(chat, /dictationFinish\(\);\s+if \(source === "form" && awareHearRef/);
    assert.match(bar, /dictation\.finish\(\);/);
    assert.match(dictation, /recognition\.onresult = \(event\) => \{\s+if \(turnRef\.current !== turn\) return;/);
    assert.match(chat, /!event\.nativeEvent\.isComposing && event\.keyCode !== 229/);
});

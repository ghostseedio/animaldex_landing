import assert from "node:assert/strict";
import test from "node:test";

import {conversationCanBeShared, conversationText} from "./ask-animaldex/share-conversation";
import type {AskMessage} from "./ask-animaldex/thread";

const message = (role: AskMessage["role"], text: string, more: Partial<AskMessage> = {}): AskMessage =>
    ({id: text + role, role, text, status: "complete", followUpPrompts: [], createdAt: "2027-01-02T10:00:00.000Z", ...more});
const words = {me: "Me", picture: "picture", card: "card"};
const share = (messages: AskMessage[]) => conversationText({messages, name: "Luna", lesson: "Your Turn to Sing", url: "https://animaldex.app/animals/european-robin", words});

test("the whole conversation, in order, with who spoke and the link at the end", () => {
    assert.equal(share([
        message("user", "Explain your lesson"),
        message("assistant", "**Simple.** Take a turn.\n\n- one\n- two", {aiLine: "Replies are AI-generated"}),
        message("user", "Why?"),
        message("assistant", "In winter I sing alone.")
    ]), [
        "Luna\nYour Turn to Sing", "Me: Explain your lesson", "Luna: Simple. Take a turn.\n\n• one\n• two", "Me: Why?", "Luna: In winter I sing alone.",
        "https://animaldex.app/animals/european-robin"
    ].join("\n\n"));
});

test("cards and pictures are one word; failed and unfinished replies, dates and friends' notes are left out", () => {
    const text = share([
        message("user", "I did it", {stepReportThumb: "data:image/jpeg;base64,xx"}),
        message("assistant", "Look.\n\n```animaldex-visual\n{\"kind\":\"comparison\"", {arkCards: [{place: "Paris"}]}),
        message("assistant", "a friend wrote this", {arkMessage: {kind: "ark_post"} as AskMessage["arkMessage"]}),
        message("assistant", "no connection", {status: "failed"}),
        message("assistant", "half", {status: "streaming"})
    ]);
    assert.match(text, /Me: I did it\n\[picture\]/);
    assert.match(text, /Luna: Look\.\n\n\[card\]/);
    assert.match(text, /Luna: \[card\]/);
    assert.doesNotMatch(text, /friend wrote|no connection|half|base64|Paris|2027|animaldex-visual/);
});

test("there is something to share once one answer stands", () => {
    assert.equal(conversationCanBeShared([message("user", "Hi")]), false);
    assert.equal(conversationCanBeShared([message("user", "Hi"), message("assistant", "", {status: "thinking"})]), false);
    assert.equal(conversationCanBeShared([message("assistant", "Hello")]), true);
});

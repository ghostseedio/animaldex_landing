// TALK-WEB-HEAD: the head of the new Talk's chat with one's own animal: back, its name with its lesson, New conversation, the three dots.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import React, {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {ArkLifeTagView} from "@/components/ark/ark-life-tag";
import TalkHead from "@/components/ask-animaldex/talk-head";
import {ARK_LIFE_WORDS_EN, decodeArkCaptureLife} from "@/lib/ark-capture-lives";

(globalThis as {React?: typeof React}).React = React;

const chat = readFileSync("src/components/ask-animaldex/ask-conversation.tsx", "utf8");
const from = chat.indexOf("                    <TalkHead\n");
const head = chat.slice(from, chat.indexOf("                ) : (\n", from));
const nothing = () => undefined;
const base: Parameters<typeof TalkHead>[0] = {
    back: {label: "Your chats", onClick: nothing, icon: "back"}, name: "Luna", lesson: "Pack Signals",
    fresh: {label: "New conversation", onClick: nothing, disabled: false, icon: null}, menu: {label: "Chat options", items: [{label: "See its card", onSelect: nothing}]}
};
const draw = (over: Partial<typeof base> = {}) => renderToStaticMarkup(createElement(TalkHead, {...base, ...over}));
const buttons = (html: string) => [...html.matchAll(/<button[^>]*aria-label="([^"]*)"/g)].map((match) => match[1]);

test("the head is back, the name with its lesson under it, New conversation, the three dots, and nothing else", () => {
    const html = draw();
    assert.deepEqual(buttons(html), ["Your chats", "New conversation", "Chat options"]);
    assert.equal(html.replace(/<[^>]+>/g, "|").replace(/\|+/g, "|"), "|Luna|Pack Signals|");
    assert.ok(from > 0);
    assert.doesNotMatch(head, /AskChatSpeaker|AskChatOptions|AskAnimalFace|header-bond|chatUpkeepWarning/);
    assert.equal(head.match(/<ArkLifeTagView/g)?.length, 1);
    assert.match(head, /sign=\{deadChat && arkLife \? \(\s+<ArkLifeTagView [^>]*brokenHeart/, "the life sign only for an animal that is gone");
});

test("only the new Talk's own chat has it: off, a visit, a public chat and a Trial's chat keep theirs", () => {
    assert.match(chat, /const talkMenu = talk\.head;/);
    assert.match(chat, /enabled: ownerChat && messenger && !subject\.ark && !aboutTrial,/);
    assert.match(chat, /&& !resolvedSubject\.trialContext\n    \);/);
    // Today's two heads are still there, with what they held.
    assert.match(chat, /data-testid="chat-top-bar"/);
    assert.match(chat, /<AskChatOptions\n/);
});

test("nothing is lost: its card, reading aloud and the drawer's full page are in the menu; the Ark button goes only where the status line leads there", () => {
    assert.match(chat, /label: words\.ark\.talk\.seeCard,/);
    assert.match(chat, /voiceItems: AskMenuItem\[\] = \(rootSwitcher \|\| talkMenu\) && voicesOn \? /);
    assert.match(chat, /talkSettingsLead: AskMenuItem\[\] = talkMenu \? \[\.\.\.nameItems, \.\.\.voiceItems,/);
    assert.match(chat, /talkMenu && fullScreenHref \? \[\{label: labels\.fullScreen,/);
    assert.match(head, /\(talk\.phase !== "asking" \|\| talk\.unread\) && !talk\.read\?\.ark \? page\?\.headerAccessory/);
    assert.match(head, /page\?\.dockClose \? <ArkTalkHideButton \/>/);
});

test("the tab's root never has a head of its own: its bar floats, the thread runs under it, the name scrolls with the conversation", () => {
    // Asked first and by the root alone, so that nothing of the new Talk can take its place.
    assert.match(chat, /const rootBar = Boolean\(rootSwitcher\);/);
    const body = chat.slice(chat.indexOf("    const body = (\n        <>\n"));
    assert.match(body, /^    const body = \(\n        <>\n                \{rootBar && rootSwitcher \? \(\n/);
    assert.equal(chat.match(/<TalkHead\b/g)?.length, 1);
    assert.match(chat.slice(0, from), /\n                \) : talkMenu \? \(\n(?: +\/\/ .*\n)*$/, "the new head only in the choice after the root's");
    // The bar takes no room, has no ground and no line, and lets touches through beside its buttons.
    const bar = body.slice(0, body.indexOf(") : talkMenu ? ("));
    const top = bar.match(/<header\s+className="([^"]*)"/)?.[1].split(" ") ?? [];
    for (const needed of ["absolute", "inset-x-0", "top-0", "pointer-events-none"]) assert.ok(top.includes(needed), needed);
    assert.deepEqual(top.filter((name) => /^(?:border|bg-|shadow|backdrop)/.test(name)), []);
    assert.equal(bar.match(/<header\b/g)?.length, 1);
    assert.doesNotMatch(bar, /talk\.|talkMenu|TalkHead/, "the same bar for everybody");
    // The room for it is inside what scrolls, and so is the name with the lesson.
    assert.match(chat, /ref=\{scrollRef\}[^>]*>\s+\{onPage \? \(\s+<div className=\{`[^`]*\$\{rootBar \? "pt-\[4\.5rem\]" : "pt-4"\}`\}>\s+\{threadContent\}/);
    assert.ok(chat.indexOf("<AskAnimalHero") > chat.indexOf("const threadContent ="));
    // The shorter menu is there too.
    assert.match(bar, /items=\{rootMenuItems\} align="right"/);
});

test("a gone animal's sign is the broken heart, and still opens what the sign says", () => {
    const life = decodeArkCaptureLife({capture_id: "00000000-0000-4000-8000-000000000011", status: "gone", hearts: 0, hearts_max: 3, died_at: "2026-12-10T00:00:00Z", death_kind: "eaten"});
    assert.ok(life);
    const sign = (brokenHeart: boolean) => renderToStaticMarkup(createElement(ArkLifeTagView, {life, words: ARK_LIFE_WORDS_EN, locale: "en", compact: true, pill: true, brokenHeart}));
    assert.match(sign(true), /<button[^>]*aria-label="Gone[^>]*>.*ark-life-broken-heart/);
    assert.doesNotMatch(sign(false), /broken-heart/, "elsewhere the Ark's sign, as before");
});

test("long names take two lines and never run over the edge; right to left turns the arrow and the menu", () => {
    const html = draw({name: "Donaudampfschifffahrtsgesellschaftskapitän der Großohrfledermäuse", tag: createElement("i", null, "AI")});
    assert.match(html, /class="line-clamp-2 min-w-0 [^"]*\[overflow-wrap:anywhere\]" data-testid="talk-head-name"/);
    assert.match(html, /rtl:-scale-x-100/);
    assert.doesNotMatch(draw({back: {...base.back, icon: "close"}}), /rtl:-scale-x-100/, "a cross is not turned");
    assert.match(draw({back: {...base.back, narrowOnly: true}}), /lg:hidden/);
    assert.match(readFileSync("src/components/ask-animaldex/ask-messenger.tsx", "utf8"), /align === "end" \? "right-0 max-w-\[calc\(100vw-1rem\)\] rtl:left-0 rtl:right-auto"/);
});

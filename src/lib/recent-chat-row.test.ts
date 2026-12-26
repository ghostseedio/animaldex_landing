// A chat's row in the side menus (the owner, 2026-12-26): the newest message in place of the name, how long ago it was said, and no place chip, Ark glyph or dot.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import React, {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {RecentChatRowView} from "@/app/[locale]/(authenticated)/app/companions/recent-chat-row";
import {serverChatsByCard} from "@/components/companions/use-server-chats";
import {COMPANION_WORDS_EN} from "@/lib/companion-bond";
import {agoShort, rosterMessage, type RosterLocalLast} from "@/lib/companion-roster";
import {animalMessagePreviewText} from "@/lib/companion-rows";

(globalThis as {React?: typeof React}).React = React;

const NOW = Date.parse("2026-12-26T09:00:00Z");
const MINUTE = 60_000;
const ago = (minutes: number) => NOW - minutes * MINUTE;
const read = (path: string) => readFileSync(path, "utf8");

const row = (said: RosterLocalLast, over: {unreadCount?: number; muted?: boolean; now?: number | null; locale?: string} = {}) => renderToStaticMarkup(createElement(RecentChatRowView, {
    row: {displayName: "Luna the Gray Wolf", slug: "gray-wolf", unreadCount: over.unreadCount ?? 0, muted: over.muted ?? false},
    said, locale: over.locale ?? "en", words: COMPANION_WORDS_EN, onSelect: () => undefined, now: over.now === undefined ? NOW : over.now
}));
const label = (html: string) => /aria-label="([^"]*)"/.exec(html)?.[1];
const shown = (html: string) => html.replace(/<[^>]+>/g, "|").split("|").filter(Boolean);

test("the message is the newest of either side, wherever it was read; the animal's own while it is unread", () => {
    const wrote = {text: "Did you speak first?", at: ago(60)};
    const here = {text: "Will do.", at: ago(30)};
    const phone = {text: "It went well!", at: ago(5)};
    const quiet = {unreadCount: 0, lastMessage: wrote};
    assert.deepEqual(rosterMessage(quiet, [here, phone]), phone);
    assert.deepEqual(rosterMessage(quiet, [here, null]), here);
    assert.deepEqual(rosterMessage(quiet, [null, null]), wrote);
    assert.deepEqual(rosterMessage({unreadCount: 1, lastMessage: wrote}, [here, phone]), wrote, "unread");
    assert.deepEqual(rosterMessage({unreadCount: 1, lastMessage: null}, [here, null]), here);
    assert.equal(rosterMessage({unreadCount: 0, lastMessage: null}, [null, null]), null, "no message yet");
    // One line, and no formatting signs.
    assert.equal(animalMessagePreviewText("Rain again.\nI **stayed** under `the oak`."), "Rain again. I stayed under the oak.");
    const chat = {key: "capture:C1", serverKey: "capture:c1", slug: "koala", name: "Koala", captureId: "C1", preview: "A **warm**\nbranch", lastAt: ago(5)};
    assert.deepEqual([...serverChatsByCard([chat, {...chat, captureId: null}, {...chat, captureId: "c2", preview: ""}, {...chat, captureId: "c3", lastAt: 0}])], [["c1", {text: "A warm branch", at: ago(5)}]]);
});

test("how long ago: at least a minute, one short unit, in the reader's language", () => {
    const en = (minutes: number) => agoShort(ago(minutes), NOW, "en");
    assert.deepEqual([-3, 0, 1, 3, 59, 60, 125, 1439, 1440, 3 * 1440, 6.9 * 1440, 14 * 1440, 29 * 1440, 45 * 1440, 800 * 1440].map(en),
        ["1m ago", "1m ago", "1m ago", "3m ago", "59m ago", "1h ago", "2h ago", "23h ago", "1d ago", "3d ago", "6d ago", "2w ago", "4w ago", "1mo ago", "2y ago"]);
    assert.equal(agoShort(0, NOW, "en"), null, "a time nobody knows");
    for (const language of ["id", "de", "ar", "ja"]) assert.equal(agoShort(ago(3), NOW, language), new Intl.RelativeTimeFormat(language, {numeric: "always", style: "short"}).format(-3, "minute"), language);
    assert.equal(agoShort(ago(3), NOW, "not a language"), "3m ago");
});

test("the row: the message and its time; unread bold with a green time, quiet when muted; the name before the first message", () => {
    const said = {text: "Did you speak first?", at: ago(3)};
    const plain = row(said);
    assert.deepEqual(shown(plain), ["Did you speak first?", "3m ago"]);
    assert.equal(label(plain), "Luna the Gray Wolf, Did you speak first?, 3m ago", "the name is said first");
    assert.match(plain, /truncate[^"]*"[^>]*>Did you/);
    assert.match(plain, /shrink-0[^"]*whitespace-nowrap[^"]*"[^>]*>3m ago/);
    assert.doesNotMatch(plain, /font-bold text-white"|#A7F432/);
    const unread = row(said, {unreadCount: 2});
    assert.equal(label(unread), "Luna the Gray Wolf, 2 unread, Did you speak first?, 3m ago");
    assert.match(unread, /font-bold text-white"[^>]*>Did you/);
    assert.match(unread, /color:#A7F432[^>]*>3m ago/);
    const muted = row(said, {unreadCount: 2, muted: true});
    assert.match(muted, /font-bold text-white"/);
    assert.doesNotMatch(muted, /#A7F432/);
    const none = row(null);
    assert.deepEqual(shown(none), ["Luna the Gray Wolf"]);
    assert.equal(label(none), "Luna the Gray Wolf");
    // The server and the first paint write no time.
    assert.deepEqual(shown(row(said, {now: null})), ["Did you speak first?"]);
    for (const html of [plain, unread, muted, none]) assert.doesNotMatch(html, /ark-life|setting|h-2 w-2/);
});

test("both side menus, Gone and the search draw that row; a name or a message finds it", () => {
    const app = "src/app/[locale]/(authenticated)/app";
    const wide = read(`${app}/_components/side-menu.tsx`), chat = read(`${app}/companions/chat-side-menu.tsx`);
    assert.equal(wide.match(/<RecentChatRow /g)?.length, 2);
    assert.equal(chat.match(/<RecentChatRow\n/g)?.length, 1, "one row for its lists and its search");
    for (const menu of [wide, chat]) assert.doesNotMatch(menu, /CompanionRow |setting/);
    assert.match(wide, /\[row\.displayName, row\.animal, said\?\.text, line\.text\]\.some/);
    assert.match(read(`${app}/companions/chat-search-view.tsx`), /displayName: row\.displayName, animal: row\.animal, line: \[said\?\.text, line\.text\]/);
});

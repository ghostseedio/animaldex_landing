import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import test from "node:test";
import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {ArkReturnStack} from "@/components/ark/ark-return-stack";
import {ArkReturnStackDialog, ArkWhileAwayRow} from "@/components/ark/ark-return-stack-dialog";
import {decodeArkCard} from "@/lib/ark-cards/decode";
import {
    addSeenIds, allItemsSeen, itemIsAbout, itemsForChat, readSeenIds, recordShown, RETURN_SEEN_CAP, RETURN_SEEN_KEY, stackForAll, stackForChat, talkTargetFor,
    unseenItems, type SeenStorage
} from "@/lib/ark-cards/return-stack";
import type {ArkReturnStackCard, ArkStackItem} from "@/lib/ark-cards/types";

// STACK-FIX (owner, 2026-12-21: in the chat with his Cockroach the top showed a Brahminy Kite's order, "I did it. 3 hr. ago"): inside an
// animal's chat the return stack shows only that animal's items; what was seen is kept on the device; the server hears "seen" only when nothing
// of its card is left; the other animals' items wait in the drawer's "While you were away", whose cards each open their own animal's chat.

const COCKROACH = "c0c0c0c0-1111-4222-8333-444444444444";
const KITE = "b1b1b1b1-5555-4666-8777-888888888888";
const EGRET = "e9e9e9e9-9999-4aaa-8bbb-cccccccccccc";

function item(id: string, captureId: string | null, name: string | null, extra: Record<string, unknown> = {}) {
    return {
        id, kind: "order", kind_label: "Your order", text: `“Go and eat something” · Done. I did it. (${id})`, at: "2026-12-21T09:00:00Z",
        animal: captureId && name ? {capture_id: captureId, name, kind: "cockroach"} : null, a11y: `${name ?? "?"}: done`, ...extra
    };
}
function stack(items: unknown[]): ArkReturnStackCard {
    const card = decodeArkCard({
        v: 1, id: "return_stack:all", variant: "return_stack", placement: "header", seq: 1, a11y: "Good news about all of them", skip_label: "Skip",
        items, last: {text: "That's everything.", actions: [{type: "talk", label: "Talk to Luna"}]}
    });
    assert.ok(card && card.variant === "return_stack");
    return card;
}
const MIXED = () => stack([item("i1", KITE, "Brahminy Kite"), item("i2", COCKROACH.toUpperCase(), "Cockroach"), item("i3", null, null), item("i4", EGRET, "Great Egret")]);
const memory = (): SeenStorage & {data: Map<string, string>} => {
    const data = new Map<string, string>();
    return {data, getItem: (key) => data.get(key) ?? null, setItem: (key, value) => void data.set(key, value)};
};
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const noop = () => undefined;

test("in a chat only this animal's items show: its own (any case), never another's, never one with no animal id", () => {
    const card = MIXED();
    assert.deepEqual(card.items.map((entry) => entry.id), ["i1", "i2", "i3", "i4"]);
    assert.deepEqual(itemsForChat(card, COCKROACH, []).map((entry) => entry.id), ["i2"]);
    assert.deepEqual(itemsForChat(card, COCKROACH.toUpperCase(), []).map((entry) => entry.id), ["i2"], "the chat's id in any case");
    assert.deepEqual(itemsForChat(card, KITE, []).map((entry) => entry.id), ["i1"]);
    assert.deepEqual(itemsForChat(card, "00000000-0000-4000-8000-000000000000", []), [], "an animal with nothing to tell");
    assert.deepEqual(itemsForChat(card, null, []), [], "a chat with no capture shows nothing");
    assert.equal(itemIsAbout(card.items[2]!, COCKROACH), false, "an item with no animal id is never shown in a chat");
    const mine = stackForChat(card, COCKROACH, []);
    assert.deepEqual(mine?.items.map((entry) => entry.id), ["i2"]);
    assert.equal(mine?.a11y, "", "the sentence for the whole offer is dropped");
    assert.equal(mine?.last.text, "That's everything.");
    assert.equal(stackForChat(card, "00000000-0000-4000-8000-000000000000", []), null, "none left: nothing is drawn");
    assert.equal(stackForChat(null, COCKROACH, []), null);
});

test("the Cockroach's chat does not show the Kite's order, even as markup", () => {
    const own = stackForChat(MIXED(), COCKROACH, []);
    assert.ok(own);
    const html = renderToStaticMarkup(createElement(ArkReturnStack, {card: own, name: "Cockroach", onSeen: noop, onClose: noop, onTalk: noop, now: Date.parse("2026-12-21T12:00:00Z")}));
    assert.match(text(html), /Cockroach · 3 hr\. ago/);
    assert.equal(text(html).includes("Brahminy Kite"), false);
    assert.equal((html.match(/<i class=/g) ?? []).length, 2, "one segment for its item and one for the end");
    // An order's wording arrives whole and as the server wrote it ("Go and eat something" · Done. I did it.): nothing cut, nothing re-cased.
    assert.match(text(html), /“Go and eat something” · Done\. I did it\. \(i2\)/);
    assert.doesNotMatch(html, /<p[^>]*uppercase[^>]*>“Go and eat/, "the item's own words are not upper-cased");
});

test("seen on this device: kept, deduplicated, capped at 200, and filtered everywhere", () => {
    const storage = memory();
    assert.deepEqual(readSeenIds(storage), []);
    assert.deepEqual(addSeenIds(storage, ["i2", "i2", "i1"]), ["i2", "i1"]);
    assert.deepEqual(addSeenIds(storage, ["i1", "i9"]), ["i2", "i1", "i9"]);
    assert.deepEqual(JSON.parse(storage.data.get(RETURN_SEEN_KEY)!), ["i2", "i1", "i9"]);
    assert.equal(RETURN_SEEN_KEY, "animaldex.arkReturnSeen");

    const card = MIXED();
    const seen = readSeenIds(storage);
    assert.deepEqual(itemsForChat(card, COCKROACH, seen), [], "i2 was seen: this chat has nothing left");
    assert.equal(stackForChat(card, COCKROACH, seen), null);
    assert.deepEqual(unseenItems(card, seen).map((entry) => entry.id), ["i3", "i4"], "the drawer: everything not seen, any animal");
    assert.deepEqual(stackForAll(card, seen)?.items.map((entry) => entry.id), ["i3", "i4"]);
    assert.equal(stackForAll(card, ["i1", "i2", "i3", "i4"]), null, "all seen: no row");

    const many = Array.from({length: 250}, (_, index) => `id${index}`);
    const capped = addSeenIds(memory(), many);
    assert.equal(capped.length, RETURN_SEEN_CAP);
    assert.equal(capped[0], "id50");
    assert.equal(capped[199], "id249");
    // Junk in the store reads as none; a store that refuses writes still answers.
    const junk = memory();
    junk.data.set(RETURN_SEEN_KEY, "{not json");
    assert.deepEqual(readSeenIds(junk), []);
    junk.data.set(RETURN_SEEN_KEY, JSON.stringify([1, "ok", null, ""]));
    assert.deepEqual(readSeenIds(junk), ["ok"]);
    const full: SeenStorage = {getItem: () => null, setItem: () => {
        throw new Error("quota");
    }};
    assert.deepEqual(addSeenIds(full, ["a"]), ["a"]);
    assert.deepEqual(readSeenIds(null), []);
});

test("the server hears 'seen' only when every item of its card is seen on this device", () => {
    const card = MIXED();
    const storage = memory();
    // The Cockroach's chat finishes its one item: the Kite's, the egret's and the unnamed one are still to be seen.
    const chat = recordShown(card, itemsForChat(card, COCKROACH, []), storage);
    assert.deepEqual(chat, {seen: ["i2"], tellServer: false});
    assert.equal(allItemsSeen(card, chat.seen), false);
    // The Kite's chat next: still not everything.
    assert.equal(recordShown(card, itemsForChat(card, KITE, readSeenIds(storage)), storage).tellServer, false);
    // The drawer's stack: all that was left. Now nothing is unseen, so the server is told.
    const away = stackForAll(card, readSeenIds(storage));
    assert.deepEqual(away?.items.map((entry) => entry.id), ["i3", "i4"]);
    assert.deepEqual(recordShown(card, away!.items, storage), {seen: ["i2", "i1", "i3", "i4"], tellServer: true});
    // A person with a single animal whose chat holds everything: told at once.
    const one = stack([item("a", COCKROACH, "Cockroach"), item("b", COCKROACH, "Cockroach")]);
    assert.equal(recordShown(one, itemsForChat(one, COCKROACH, []), memory()).tellServer, true);
});

test("each card in the drawer's stack opens its own animal's chat; an animal that is not in the list has no button", () => {
    const entries = [
        {speciesProfileId: "sp-cockroach", captureId: COCKROACH, life: null as string | null},
        {speciesProfileId: "sp-kite", captureId: "other", life: KITE.toUpperCase()}
    ];
    const ids = (entry: (typeof entries)[number]) => [entry.captureId, entry.life];
    const card = MIXED();
    assert.equal(talkTargetFor(entries, ids, card.items[0]!)?.speciesProfileId, "sp-kite", "by the life card, any case");
    assert.equal(talkTargetFor(entries, ids, card.items[1]!)?.speciesProfileId, "sp-cockroach");
    assert.equal(talkTargetFor(entries, ids, card.items[2]!), null, "no animal id");
    assert.equal(talkTargetFor(entries, ids, card.items[3]!), null, "not one of the animals listed");
});

test("the drawer's stack: a dialog, each card naming its animal and carrying its own Talk to; no shared Talk to on the closing card", () => {
    const card = stackForAll(MIXED(), [])!;
    const can = (entry: ArkStackItem) => entry.animal?.captureId !== undefined && entry.animal?.captureId !== null && entry.animal.captureId !== EGRET;
    const talked: string[] = [];
    const draw = (startAt: number) => renderToStaticMarkup(createElement(ArkReturnStack, {
        card, name: "", onSeen: noop, onClose: noop, onTalk: noop, now: Date.parse("2026-12-21T12:00:00Z"), startAt, hideLastTalk: true, ariaLabel: "While you were away",
        itemTalk: {can, go: (entry) => void talked.push(entry.id)}
    }));
    const first = draw(0);
    assert.match(first, /aria-label="While you were away"/);
    assert.match(text(first), /Brahminy Kite · 3 hr\. ago/);
    assert.match(text(first), /Talk to Brahminy Kite/);
    assert.match(first, /data-testid="return-item-talk"/);
    assert.match(text(draw(1)), /Talk to Cockroach/);
    assert.equal(draw(2).includes("return-item-talk"), false, "an item with no animal has no button");
    assert.equal(draw(3).includes("return-item-talk"), false, "an animal that is not in the list has no button (never a dead one)");
    const closing = draw(4);
    assert.match(text(closing), /That's everything\./);
    assert.equal(closing.includes("return-talk"), false, "the closing card has no shared Talk to");
    assert.match(closing, /data-testid="return-skip"/);
    // The same stack in a chat keeps the closing card's "Talk to {the chat's animal}".
    const inChat = renderToStaticMarkup(createElement(ArkReturnStack, {card, name: "Luna", onSeen: noop, onClose: noop, onTalk: noop, startAt: 4}));
    assert.match(inChat, /data-testid="return-talk"/);
    assert.equal(inChat.includes("return-item-talk"), false);

    const dialog = renderToStaticMarkup(createElement(ArkReturnStackDialog, {card, canTalk: can, onTalk: noop, onSeen: noop, onClose: noop}));
    assert.match(dialog, /role="dialog" aria-modal="true" aria-label="While you were away"/);
    assert.match(dialog, /data-testid="return-away-backdrop"/);
    assert.match(text(dialog), /Brahminy Kite/);
});

test("the drawer's row: only while unseen items exist, the first one's animal and a count", () => {
    const card = stackForAll(MIXED(), ["i1"])!;
    const row = renderToStaticMarkup(createElement(ArkWhileAwayRow, {card, onOpen: noop}));
    assert.match(row, /data-testid="chat-menu-away"/);
    assert.match(row, /aria-haspopup="dialog"/);
    assert.match(text(row), /While you were away/);
    assert.match(row, /data-testid="chat-menu-away-count">3</);
    assert.equal(renderToStaticMarkup(createElement(ArkWhileAwayRow, {card: null, onOpen: noop})), "");
    assert.equal(renderToStaticMarkup(createElement(ArkWhileAwayRow, {card: {...card, items: []}, onOpen: noop})), "");
});

test("the wiring: the chat filters by its own capture; the drawer holds the row above Recents; the dialog traps focus and closes every way", () => {
    const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8");
    const hook = read("src/components/ark/use-ark-cards.ts");
    assert.match(hook, /useArkReturnStack\(\{locale, enabled, captureId\}/);
    assert.match(hook, /stackForChat\(answer\.card, captureId, readSeenIds\(window\.localStorage\)\)/);
    assert.match(hook, /if \(!report\.tellServer\) return;/, "the server is told only when nothing is left unseen");
    assert.match(read("src/components/ask-animaldex/ask-conversation.tsx"), /useArkReturnStack\(\{locale, enabled: Boolean\(arkCardCaptureId\), captureId: arkCardCaptureId\}\)/);
    const menu = read("src/app/[locale]/(authenticated)/app/companions/chat-side-menu.tsx");
    assert.ok(menu.indexOf("<ArkWhileAwayRow") > 0 && menu.indexOf("<ArkWhileAwayRow") < menu.indexOf('data-testid="chat-menu-alive"'), "the row is above Recents");
    assert.match(menu, /onPick\(entry\.row\.speciesProfileId\)/, "a card's Talk to opens that animal's chat through the menu's own pick");
    const dialog = read("src/components/ark/ark-return-stack-dialog.tsx");
    assert.match(dialog, /role="dialog" aria-modal="true"/);
    assert.match(dialog, /panel\.current\?\.focus\(\)/);
    assert.match(dialog, /event\.key === "Escape"[^]*?dismiss\(\)/);
    assert.match(dialog, /event\.key !== "Tab"/);
    assert.match(dialog, /onClick=\{dismiss\}[^>]*data-testid="return-away-backdrop"/);
    assert.match(dialog, /itemTalk=\{\{/);
});

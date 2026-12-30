import assert from "node:assert/strict";
import test from "node:test";
import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import AnimalPostSheet from "@/components/ask-animaldex/animal-post-sheet";
import {AnimalPostSettingsRows, AnimalPostSwitch} from "@/components/ask-animaldex/animal-post-settings";
import {AnimalPostFriendIcon} from "@/components/ask-animaldex/animal-post-block";
import {ARK_POST_WORDS_EN} from "@/lib/ark-animal-post-words";
import type {AnimalPostFriendRow, AnimalPostFriends, AnimalPostSettings} from "@/lib/ark-animal-post";

// The sending sheet and the settings rows as the browser first draws them (static markup): the switch first when it is off, the friends
// (a waiting one disabled), the empty list, and the day's count. The carried message's own block reads its meta from the page.

const noop = () => undefined;
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();

const settings = (extra: Partial<AnimalPostSettings> = {}): AnimalPostSettings => ({available: true, enabled: true, directOk: false, directAsked: false, interests: false, sentToday: 1, dailyLimit: 5, ...extra});
const friend = (n: number, extra: Partial<AnimalPostFriendRow> = {}): AnimalPostFriendRow => ({
    animalId: `aaaaaaaa-bbbb-4ccc-8ddd-${String(n).padStart(12, "0")}`, kind: "Great Egret", speciesProfileId: null, iconUrl: n === 1 ? "https://cdn.example/egret.png" : null,
    nickname: null, ownerName: n === 1 ? "Lenny" : null, waiting: false, ...extra
});
const sheet = (data: AnimalPostFriends) => renderToStaticMarkup(createElement(AnimalPostSheet, {
    captureId: "11111111-2222-4333-8444-555555555555", name: "Luna", words: ARK_POST_WORDS_EN, data, onSettings: noop, onSent: noop, onClose: noop, onOff: noop
}));

test("the sheet's first step, when carrying messages is off, is the switch", () => {
    const html = sheet({settings: settings({enabled: false}), animalId: null, friends: [friend(1)]});
    assert.match(html, /data-testid="animal-post-sheet"/);
    assert.match(html, /aria-label="Send a message through Luna"/);
    assert.match(html, /data-testid="animal-post-enable"/);
    assert.match(text(html), /Animals can carry messages for me/);
    assert.match(html, /role="switch"/);
    assert.equal(html.includes("animal-post-friend-row"), false, "no friends until the switch is on");
});

test("the friends: icon and who they belong to, a waiting one disabled with why, and the day's count", () => {
    const html = sheet({settings: settings(), animalId: null, friends: [friend(1), friend(2, {waiting: true})]});
    assert.match(text(html), /Who is it for\?/);
    assert.match(text(html), /Lenny's Great Egret/);
    assert.match(text(html), /a Great Egret friend/);
    assert.match(html, /<img [^>]*src="https:\/\/cdn\.example\/egret\.png"/);
    const rows = html.split("animal-post-friend-row").length - 1;
    assert.equal(rows, 2);
    assert.equal((html.match(/disabled=""/g) ?? []).length, 1, "only the waiting friend is disabled");
    assert.match(text(html), /Waiting for them to read your last one/);
    assert.match(text(html), /Your last message hasn't been read yet\./);
    assert.match(html, /data-testid="animal-post-left"/);
    assert.match(text(html), /4 left today/);
});

test("no friends yet says so kindly; no notes left today says that, and the friends cannot be picked", () => {
    const none = sheet({settings: settings(), animalId: null, friends: []});
    assert.match(none, /data-testid="animal-post-no-friends"/);
    assert.match(text(none), /None of Luna's friends can get messages yet\./);
    const spent = sheet({settings: settings({sentToday: 5}), animalId: null, friends: [friend(1)]});
    assert.match(text(spent), /That's today's messages\. Come back tomorrow\./);
    assert.equal((spent.match(/disabled=""/g) ?? []).length, 1);
});

test("the switch row is labelled, and shows its state", () => {
    const on = renderToStaticMarkup(createElement(AnimalPostSwitch, {title: "Animals can carry messages for me", detail: "d", value: true, disabled: false, onChange: noop}));
    assert.match(on, /role="switch"/);
    assert.match(on, /checked=""/);
    assert.match(text(on), /Animals can carry messages for me d/);
    const off = renderToStaticMarkup(createElement(AnimalPostSwitch, {title: "t", detail: null, value: false, disabled: true, onChange: noop}));
    assert.equal(off.includes('checked=""'), false);
    assert.match(off, /disabled=""/);
});

test("the settings rows draw nothing until the server says the feature is theirs", () => {
    assert.equal(renderToStaticMarkup(createElement(AnimalPostSettingsRows, {words: ARK_POST_WORDS_EN})), "");
});

test("a friend with no icon is a plain disc, never a broken picture", () => {
    const html = renderToStaticMarkup(createElement(AnimalPostFriendIcon, {friend: {iconUrl: null}}));
    assert.equal(html.includes("<img"), false);
    assert.match(html, /aria-hidden="true"/);
});

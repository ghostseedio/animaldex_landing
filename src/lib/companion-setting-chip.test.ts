import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import test from "node:test";
import React, {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {CompanionRow} from "@/app/[locale]/(authenticated)/app/companions/companion-row";
import {COMPANION_WORDS_EN} from "@/lib/companion-bond";
import {companionSettingOf, decodeCompanionCards, type CompanionSetting} from "@/lib/companion-cards";
import type {CompanionTabRow} from "@/lib/companion-rows";
import {rosterLine} from "@/lib/companion-roster";

// The side menu's Recents: a Wild, Zoo, Pet or Farm chip after each animal's name (owner 2026-12-21 and 2026-12-25, "why do some animals show zoo chip
// and some show nothing"; iOS CompanionRowView.setting): Wild in neon on a neon 12% capsule, the others in secondary text on a white 8% capsule; only an
// animal nobody could place has none.

(globalThis as {React?: typeof React}).React = React;

const WOLF = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8");

const row: CompanionTabRow = {
    speciesProfileId: WOLF, captureId: "c1", animal: "Gray Wolf", displayName: "Luna the Gray Wolf", slug: "gray-wolf", powerName: null, openStep: null,
    lastMessage: null, lastActivityAt: null, unreadCount: 0, muted: false, referralWaiting: false, referralId: null, hasConversation: false
};

function html(setting: CompanionSetting | null, over: Partial<CompanionTabRow> = {}): string {
    const r = {...row, ...over};
    return renderToStaticMarkup(createElement(CompanionRow, {row: r, href: null, line: rosterLine(r, null, COMPANION_WORDS_EN), time: null, locale: "en", words: COMPANION_WORDS_EN, onSelect: () => undefined, compact: true, setting}));
}

test("a card's setting comes from the server as one of the four words, and a row takes the one of the card it names", () => {
    const cards = decodeCompanionCards([
        {capture_id: "c1", species_profile_id: WOLF, animal: "Gray Wolf", setting: "wild"},
        {capture_id: "c2", species_profile_id: WOLF, animal: "Gray Wolf", setting: "zoo"},
        {capture_id: "c3", species_profile_id: WOLF, animal: "Gray Wolf", setting: "somewhere"},
        {capture_id: "c4", species_profile_id: WOLF, animal: "Gray Wolf"},
        {capture_id: "c5", species_profile_id: WOLF, animal: "Gray Wolf", setting: "pet"},
        {capture_id: "c6", species_profile_id: WOLF, animal: "Gray Wolf", setting: "farm"}
    ]);
    assert.deepEqual(cards.map((card) => card.setting), ["wild", "zoo", null, null, "pet", "farm"]);
    assert.equal(companionSettingOf(cards, "C1"), "wild");
    assert.equal(companionSettingOf(cards, "c2"), "zoo");
    assert.equal(companionSettingOf(cards, "c3"), null);
    assert.equal(companionSettingOf(cards, "nope"), null);
    assert.equal(companionSettingOf(cards, null), null);
});

test("the compact row says Wild in neon and Zoo, Pet and Farm quiet after the name, and nothing where nobody knows", () => {
    const wild = html("wild");
    assert.match(wild, /data-testid="companion-row-setting" data-setting="wild"/);
    assert.match(wild, /color:#A7F432;background-color:rgb\(167 244 50 \/ 0\.12\)/);
    assert.ok(wild.indexOf("Luna the Gray Wolf") < wild.indexOf("companion-row-setting"), "after the name");
    assert.match(wild, />Wild</);
    const zoo = html("zoo");
    assert.match(zoo, /data-setting="zoo"/);
    assert.match(zoo, /bg-white\/\[0\.08\][^"]*text-white\/65|text-white\/65[^"]*bg-white\/\[0\.08\]/);
    assert.match(zoo, />Zoo</);
    assert.match(html("pet"), /data-setting="pet"[^>]*>Pet</);
    assert.match(html("farm"), /data-setting="farm"[^>]*>Farm</);
    assert.doesNotMatch(html(null), /companion-row-setting/);
});

test("the side menu's lists hand each row its setting", () => {
    assert.match(read("src/app/[locale]/(authenticated)/app/_components/side-menu.tsx"), /setting=\{setting \?\? null\}/);
    assert.match(read("src/app/[locale]/(authenticated)/app/companions/chat-side-menu.tsx"), /setting=\{entry\.setting \?\? null\}/);
    assert.match(read("src/components/companions/use-companion-roster.ts"), /setting: companionSettingOf\(cards, row\.captureId\)/);
    assert.match(read("src/app/api/app/companions/cards/route.ts"), /zoo_or_wild, human_context/);
});

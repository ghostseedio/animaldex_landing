import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import React, {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {ArkLifeTagView} from "@/components/ark/ark-life-tag";
import {ARK_LIFE_WORDS_EN, decodeArkCaptureLife} from "@/lib/ark-capture-lives";
import {chatListMatches, splitChatList} from "@/lib/chat-list-order";

// Cards polish, web (2026-12-18): the chat's top bar with no fill, the ••• at the left and New conversation at the right, the one
// side menu (options on top, their animals' chats under them, those that are gone last), the pill with the glyph and the hearts
// alone, and the cards' smaller corner.

// The components are written for Next's automatic JSX runtime; the test runner's transform wants React in scope.
(globalThis as {React?: typeof React}).React = React;

const read = (path: string) => readFileSync(path, "utf8");
const CHAT = read("src/components/ask-animaldex/ask-conversation.tsx");
const MENU = read("src/app/[locale]/(authenticated)/app/companions/chat-side-menu.tsx");
const COMPANIONS_CHAT = read("src/app/[locale]/(authenticated)/app/companions/companions-chat.tsx");
const SHEET = read("src/components/ark/ark-life-sheet.tsx");

const ID = "00000000-0000-4000-8000-000000000011";
const life = (over: Record<string, unknown> = {}) => {
    const decoded = decodeArkCaptureLife({
        capture_id: ID, animal_id: ID, status: "alive", hearts: 2, hearts_max: 3, ark_day_age: 800, died_at: null, death_kind: null,
        killer_species_profile_id: null, killer_species_name: null, revivable_by_heart: false, revive_heart_cost_credits: 5, recatch_eligible: false,
        recatch_reason_if_not: "not_gone", revived_at: null, revived_by: null, revived_by_capture_id: null, revived_by_captured_at: null,
        recover_cause: null, returns_at: null, species_profile_id: null, sort_at: "2026-11-20 09:00:00+00", ...over
    });
    assert.ok(decoded);
    return decoded;
};
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();

test("the list: animals still here first, the gone ones last, each group in the roster's order", () => {
    const rows = [
        {name: "Luna", status: "alive" as const},
        {name: "Mo", status: "gone" as const},
        {name: "Fox", status: "recovering" as const},
        {name: "Cheetah", status: "not_aboard" as const},
        {name: "Bee", status: "gone" as const},
        {name: "Owl", status: undefined},
        {name: "Pip", status: null}
    ];
    const {alive, gone} = splitChatList(rows, (row) => row.status);
    assert.deepEqual(alive.map((row) => row.name), ["Luna", "Fox", "Cheetah", "Owl", "Pip"], "an unknown life counts as here, never hidden below a header");
    assert.deepEqual(gone.map((row) => row.name), ["Mo", "Bee"]);
    assert.deepEqual(splitChatList([], () => "gone"), {alive: [], gone: []});
});

test("the menu's search matches the name, the kind and the last line", () => {
    const luna = {displayName: "Luna the Gray Wolf", animal: "Gray Wolf", line: "Did you speak first in the meeting?"};
    assert.equal(chatListMatches("", luna), true);
    assert.equal(chatListMatches("  LUNA ", luna), true);
    assert.equal(chatListMatches("wolf", luna), true);
    assert.equal(chatListMatches("meeting", luna), true);
    assert.equal(chatListMatches("fox", luna), false);
    assert.equal(chatListMatches("fox", {...luna, line: null}), false);
});

test("the pill: the glyph and the hearts, no words; the full line is its label; an amber dot only when an upkeep is due soon", () => {
    const quiet = renderToStaticMarkup(createElement(ArkLifeTagView, {life: life(), words: ARK_LIFE_WORDS_EN, locale: "en", compact: true, pill: true, name: "Luna", kind: "Gray Wolf"}));
    assert.match(quiet, /data-pill="1"/);
    assert.match(quiet, /<svg /, "the Ark glyph");
    assert.match(quiet, /role="img" aria-label="[^"]*2[^"]*"/, "the hearts keep their label");
    assert.match(quiet, /aria-label="Alive in the Ark/, "the whole meaning is the button's label");
    assert.doesNotMatch(text(quiet.replace(/aria-label="[^"]*"/g, "").replace(/title="[^"]*"/g, "")), /Alive|Ark/, "no visible words in the bar");
    assert.doesNotMatch(quiet, /data-testid="ark-life-warn"/);
    const warned = renderToStaticMarkup(createElement(ArkLifeTagView, {
        life: life(), words: ARK_LIFE_WORDS_EN, locale: "en", compact: true, pill: true, name: "Luna", kind: "Gray Wolf",
        tile: {text: "Upkeep in 2 days", warns: true}
    }));
    assert.match(warned, /data-testid="ark-life-warn"/);
    assert.match(warned, /aria-label="[^"]*Upkeep in 2 days"/, "the dot is said, not only drawn");
    // Gone: the glyph alone (no hearts), still labelled.
    const gone = renderToStaticMarkup(createElement(ArkLifeTagView, {life: life({status: "gone", hearts: 0, died_at: "2026-12-10T00:00:00Z", death_kind: "eaten"}), words: ARK_LIFE_WORDS_EN, locale: "en", compact: true, pill: true}));
    assert.match(gone, /aria-label="Gone/);
    assert.doesNotMatch(gone, /♥/);
});

test("the sheet the pill opens carries the level and the zoo / upkeep line (nothing lost from the bar)", () => {
    assert.match(SHEET, /chatRows\?: \{levelActions\?: Partial<LevelActions>\}/);
    assert.match(SHEET, /data-testid="ark-life-sheet-level"/);
    assert.match(SHEET, /<LevelChip captureId=\{life\.captureId\}/);
    assert.match(SHEET, /arkPlaceLine\(place, words, locale, "dated"\)/);
    assert.match(SHEET, /data-testid="ark-life-sheet-place-line"/);
    // The bar no longer holds either.
    assert.doesNotMatch(CHAT, /<LevelChip\b/);
    assert.doesNotMatch(CHAT, /<ArkPlaceLine\b/);
});

test("the root bar: no fill or border, the ••• at the left, New conversation its own button at the right, no animal-swap button", () => {
    // The root header floats over the thread; only the other presentations keep their rule under it.
    assert.match(CHAT, /const rootBar = Boolean\(rootSwitcher\);/);
    assert.match(CHAT, /"pointer-events-none absolute inset-x-0 top-0 z-20 flex items-center gap-2 px-3 py-3 \[&>\*\]:pointer-events-auto"/);
    assert.match(CHAT, /onPage \? "border-b border-white\/10 py-3"/);
    // The soft fade shows only once something has scrolled under it, and eases only with motion allowed.
    assert.match(CHAT, /data-testid="chat-top-fade"/);
    assert.match(CHAT, /style=\{\{opacity: scrolledUnder \? 1 : 0\}\}/);
    assert.match(CHAT, /transition-opacity duration-200 motion-reduce:transition-none/);
    // The ••• is the first control, the speaker and New conversation come after the Ark button.
    const dots = CHAT.indexOf('data-testid="talk-menu"');
    const ark = CHAT.indexOf("page?.headerAccessory ? page.headerAccessory");
    const fresh = CHAT.indexOf('data-testid="chat-new-conversation"');
    assert.ok(dots > 0 && ark > dots && fresh > ark, "••• first, the Ark button, then New conversation last");
    assert.match(CHAT, /onClick=\{page\.switcher\.onOpen\}\s+aria-label=\{labels\.chatOptions\}/);
    assert.doesNotMatch(CHAT, /SwitchAnimalsIcon/, "the swap-animals button is gone: the menu lists the animals");
    // At the root New conversation is no row of the menu (it is the button); elsewhere it is.
    assert.match(CHAT, /\.\.\.\(rootSwitcher \? \[\] : \[\{\s+label: labels\.newConversation/);
    // The call (voice to voice) and the mic stay in the composer for a signed-in owner.
    assert.match(CHAT, /messenger && animalName && !arkTalk && askCallsOffered\(context\?\.signedIn === true\)[^?]*\? \(\s+[^]*?<AskVoiceCallButton/);
    assert.match(CHAT, /messenger && dictation\.available && !debateEdit && !showStop \? \(\s+<DictationButton/);
});

test("one side menu: the options on top, then Recents, then Gone; the animals' switcher and the ••• dropdown are not separate any more", () => {
    assert.match(COMPANIONS_CHAT, /<ChatSideMenu/);
    assert.doesNotMatch(COMPANIONS_CHAT, /AnimalSwitcher/);
    assert.match(COMPANIONS_CHAT, /menu: \{open: switcherOpen, render: renderMenu\}/);
    // Order in the panel: the chat's options, Settings, a rule, Recents (alive), Gone.
    const options = MENU.indexOf('data-testid="chat-menu-options"');
    const alive = MENU.indexOf('data-testid="chat-menu-alive"');
    const gone = MENU.indexOf('data-testid="chat-menu-gone"');
    assert.ok(options > 0 && alive > options && gone > alive);
    assert.match(MENU, /splitChatList\(shown, \(entry\) => lifeStatus\(lifeCaptureIdFor\(entry\)\)\)/);
    assert.match(MENU, /words\.ark\.lives\.goneShort/, "the Gone header is the Ark life's own, already translated word");
    // A switch keeps the menu open; anything else closes it, and what it opens opens once it has gone.
    assert.match(MENU, /item\.keepsOpen \|\| item\.checked !== undefined/);
    assert.match(MENU, /window\.setTimeout\(item\.onSelect, 0\)/);
});

test("the side menu is a modal dialog: focus in, Tab kept inside, Escape closes (the search first), focus returns, no slide with reduced motion", () => {
    assert.match(MENU, /role="dialog" aria-modal="true"/);
    assert.match(MENU, /panelRef\.current\?\.focus\(\)/);
    assert.match(MENU, /previous\?\.focus\?\.\(\)/);
    assert.match(MENU, /event\.key === "Escape"[^]*?if \(searchOpen\) closeSearch\(\);\s+else onClose\(\);/);
    assert.match(MENU, /event\.key !== "Tab"/);
    assert.match(MENU, /event\.shiftKey && \(active === first/);
    assert.match(MENU, /dx <= -CLOSE_SWIPE_PX/, "a swipe left closes it");
    const css = read("src/app/[locale]/_assets/globals.css");
    assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\s+\.side-menu-in, \.side-menu-scrim-in, \.side-menu-search-in \{ animation: none; \}/);
});

test("search: no field until the icon is pressed; it unfolds above the list", () => {
    assert.match(MENU, /\{searchOpen \? \(\s+<div id=\{searchId\}/);
    assert.match(MENU, /aria-expanded=\{searchOpen\}/);
    assert.doesNotMatch(MENU, /SEARCH_FROM/, "no always-visible search bar once there are many animals");
});

test("an edge swipe pulls the menu out, never while it is open or the Ark panel is over the chat, never from a scroll", () => {
    assert.match(CHAT, /const MENU_EDGE_PX = 28;/);
    assert.match(CHAT, /rootSwitcher && !rootSwitcher\.menu\?\.open && !arkPanel\?\.open \? rootSwitcher\.onOpen : null/);
    assert.match(CHAT, /dx >= MENU_SWIPE_PX && Math\.abs\(dy\) < dx \* 0\.6/);
    assert.match(CHAT, /node\.addEventListener\("touchstart", onStart, \{passive: true\}\)/);
});

test("the cards in the conversation take the inline radius (10), not the panel's", () => {
    const files = [
        "src/components/ask-animaldex/order-card.tsx",
        "src/components/ask-animaldex/order-replay.tsx",
        "src/components/ask-animaldex/ark-story-card.tsx",
        "src/components/ask-animaldex/ark-snap-frame.tsx",
        "src/components/ask-animaldex/ark-snap-clip.tsx",
        "src/components/ask-animaldex/animal-chat-blocks.tsx",
        "src/components/ark/ark-circle.tsx",
        "src/components/ark/ark-return-stack.tsx"
    ];
    for (const file of files) {
        const source = read(file);
        assert.match(source, /var\(--r-inline\)/, file);
        assert.doesNotMatch(source, /var\(--r-(panel|card|bubble)\)/, file);
    }
    // The step, Trial and Warmup cards (the special message's shell, its media and its choices).
    assert.match(read("src/components/ask-animaldex/ask-messenger.tsx"), /borderRadius: "var\(--r-inline\)"\}\}\s+data-testid=\{testId\}/);
    const special = read("src/components/ask-animaldex/ask-special.tsx");
    assert.match(special, /const MEDIA_RADIUS: CSSProperties = \{borderRadius: "var\(--r-inline\)"\};/);
    assert.match(special, /const CHOICE_RADIUS: CSSProperties = \{borderRadius: "var\(--r-inline\)"\};/);
    assert.match(read("src/app/[locale]/_assets/globals.css"), /--r-inline: 10px;/);
});

test("/ark: full screen is its own icon button on the toolbar (labelled, a switch), in the More toolbar and in the apps' one", () => {
    const tools = read("src/app/[locale]/(composited)/ark/ark-world-tools.tsx");
    const button = tools.slice(tools.indexOf("const fullscreenButton"), tools.indexOf("    if (more) {"));
    assert.match(button, /data-testid="ark-fullscreen"/);
    assert.match(button, /<IconSwitch on=\{fullscreen\.on\} label=\{fullscreen\.label\}/);
    assert.match(button, /<FullscreenIcon on=\{fullscreen\.on\} \/>/);
    assert.equal(tools.split("{fullscreenButton}").length - 1, 2, "once in each toolbar");
    assert.doesNotMatch(read("src/app/[locale]/(composited)/ark/ark-more-panel.tsx"), /fullscreen/i);
    // The labels flip with the state ("Full screen" / "Exit full screen"); the page keeps its Fullscreen API and Esc.
    assert.match(read("src/app/[locale]/(composited)/ark/ark-view.tsx"), /label: full \? words\.fullscreen\?\.exit \?\? "Exit full screen" : words\.fullscreen\?\.label \?\? "Full screen"/);
});

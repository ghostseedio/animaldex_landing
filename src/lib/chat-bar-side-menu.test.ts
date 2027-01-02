import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import React, {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {ArkLifeTagView} from "@/components/ark/ark-life-tag";
import {ARK_LIFE_WORDS_EN, decodeArkCaptureLife} from "@/lib/ark-capture-lives";
import {CHAT_LIST_LIMIT, chatListMatches, chatListShown, chatSearchEntries, foldChatText, newestSaidFirst, rankChatSearch, splitChatList} from "@/lib/chat-list-order";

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

test("the list runs by the time its rows show, newest first; no message yet comes last (the owner's screenshot, 26 December)", () => {
    const at = (minutesAgo: number) => ({text: "Hello", at: 1_800_000_000_000 - minutesAgo * 60_000});
    const rows = [
        {name: "Bulbul", said: at(600)}, {name: "Cockroach", said: at(1440)}, {name: "Sea Star", said: at(1)},
        {name: "Triggerfish", said: null}, {name: "Cardinal", said: null}, {name: "Egret", said: at(180)}
    ];
    assert.deepEqual(newestSaidFirst(rows).map((row) => row.name), ["Sea Star", "Egret", "Bulbul", "Cockroach", "Triggerfish", "Cardinal"]);
    assert.equal(rows[0].name, "Bulbul", "the roster itself is untouched");
});

test("the menu's search matches the name, the kind and the last line, accents and case ignored", () => {
    const luna = {displayName: "Luna the Gray Wolf", animal: "Gray Wolf", line: "Did you speak first in the meeting?"};
    assert.equal(chatListMatches("", luna), true);
    assert.equal(chatListMatches("  LUNA ", luna), true);
    assert.equal(chatListMatches("wolf", luna), true);
    assert.equal(chatListMatches("meeting", luna), true);
    assert.equal(chatListMatches("fox", luna), false);
    assert.equal(chatListMatches("fox", {...luna, line: null}), false);
    assert.equal(chatListMatches("zoe", {displayName: "Zo\u00eb", animal: "Fox", line: null}), true, "an accent does not hide it");
    assert.equal(foldChatText("\u00c9clair"), "eclair");
});

test("the search ranks as iOS's SideMenuSearchRanking: name starts, a word of the name, inside the name, kind, line; ten at most; ties in roster order", () => {
    const rows = [
        {id: "line", displayName: "Rex", animal: "Dog", line: "we talked about wolf packs"},
        {id: "kindInside", displayName: "Mo", animal: "Gray Wolf", line: null},
        {id: "inside", displayName: "Bowler", animal: "Cat", line: null},
        {id: "word", displayName: "Little Owl", animal: "Owl", line: null},
        {id: "prefix", displayName: "Owlet", animal: "Owl", line: null},
        {id: "kindPrefix", displayName: "Zed", animal: "Owl Monkey", line: null}
    ];
    const index = chatSearchEntries(rows, (row) => row);
    assert.deepEqual(rankChatSearch(index, "owl").map((row) => row.id), ["prefix", "word", "inside", "kindPrefix"], "name starts, a word of the name, inside the name, then the kind");
    assert.deepEqual(rankChatSearch(index, "wolf").map((row) => row.id), ["kindInside", "line"], "the kind before the last line");
    assert.deepEqual(rankChatSearch(index, "  "), [], "nothing typed, nothing matched");
    const many = Array.from({length: 40}, (_, index) => ({id: `a${index}`, displayName: `Ant ${index}`, animal: "Ant", line: null}));
    const found = rankChatSearch(chatSearchEntries(many, (row) => row), "ant");
    assert.equal(found.length, CHAT_LIST_LIMIT, "never more than ten rows");
    assert.deepEqual(found.map((row) => row.id), many.slice(0, 10).map((row) => row.id), "ties keep the roster's order, newest first");
});
test("Show more: ten, twenty, then all, and the button goes with the last of them", () => {
    const many = Array.from({length: 23}, (_, index) => index);
    const seen = [0, 1, 2, 3].map((taps) => chatListShown(many, taps));
    assert.deepEqual(seen.map(({rows, more}) => [rows.length, more]), [[10, true], [20, true], [23, false], [23, false]]);
    assert.deepEqual(seen[1].rows, many.slice(0, 20), "the same list, in its order");
    assert.deepEqual([0, 9, 10, 11].map((length) => chatListShown(many.slice(0, length), 0).more), [false, false, false, true], "no button that adds nothing");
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

test("the profile's own tile, as on the phones: the glyph and one word at the bottom left; the age is only its title", () => {
    const tile = (over: Record<string, unknown>, word: string) => renderToStaticMarkup(createElement(ArkLifeTagView, {life: life(over), words: ARK_LIFE_WORDS_EN, locale: "en", compact: true, interactive: false, showHearts: false, word}));
    const alive = tile({}, "Alive");
    assert.match(alive, /<svg /, "the Ark glyph");
    assert.equal(text(alive).trim(), "Alive", "one word, no age: the level, the stars and it share a third of a phone");
    assert.match(alive, /title="Alive in the Ark/, "the whole line stays its title");
    const ashore = tile({status: "not_aboard"}, "");
    assert.equal(text(ashore).trim(), "");
    assert.match(ashore, /role="img" aria-label="[^"]+"/, "the glyph alone still says what it means");
    const grid = readFileSync("src/app/[locale]/(composited)/u/[handle]/profile-content.tsx", "utf8");
    assert.doesNotMatch(grid, /<ArkLifeTag(View)? [^\n]*className=[{"`]+absolute /, "the tag's own look is `relative`: without `!` it moves to the top, under the level");
});

test("the sheet the pill opens carries Right now, the level and the zoo / upkeep line (nothing lost from the bar)", () => {
    assert.match(SHEET, /chatRows\?: \{[^}]*levelActions\?: Partial<LevelActions>;/);
    assert.match(SHEET, /rightNow\?: \{card: ArkNeedsCard \| null; stale: boolean; words: ArkCardWords; title: string\}/);
    assert.match(SHEET, /<ArkRightNow\b/, "Right now comes first, above the level");
    assert.ok(SHEET.indexOf("<ArkRightNow") < SHEET.indexOf('data-testid="ark-life-sheet-level"'));
    assert.match(SHEET, /data-testid="ark-life-sheet-level"/);
    assert.match(SHEET, /<LevelChip captureId=\{life\.captureId\}/);
    assert.match(SHEET, /arkPlaceLine\(place, words, locale, "dated"\)/);
    assert.match(SHEET, /data-testid="ark-life-sheet-place-line"/);
    assert.match(SHEET, /data-testid="ark-life-sheet-see-in-ark"/, "See it in the Ark");
    // The bar no longer holds either.
    assert.doesNotMatch(CHAT, /<LevelChip\b/);
    assert.doesNotMatch(CHAT, /<ArkPlaceLine\b/);
});
test("the root bar: no fill, border, avatar or AI tag; the hamburger left, the Ark pill centred, New conversation and the ⋯ at the right", () => {
    // The root header floats over the thread; only the other presentations keep their rule under it.
    assert.match(CHAT, /const rootBar = Boolean\(rootSwitcher\);/);
    assert.match(CHAT, /className="pointer-events-none absolute inset-x-0 top-0 z-20 grid grid-cols-\[1fr_auto_1fr\] items-center gap-2 px-3 py-3 \[&:has\(\[role=dialog\]\)\]:z-\[90\] \[&>\*\]:pointer-events-auto"/);
    assert.match(CHAT, /onPage \? "border-b border-white\/10 py-3"/);
    // No fade behind the icons any more (iOS: no background at all).
    assert.doesNotMatch(CHAT, /chat-top-fade/);
    assert.doesNotMatch(CHAT, /scrolledUnder/);
    // The bar's order: hamburger, the pill (or the Ark button where there is no pill), New conversation, the ⋯.
    const bar = CHAT.slice(CHAT.indexOf('data-testid="chat-top-bar"'), CHAT.indexOf("                ) : talkMenu ? ("));
    const dots = bar.indexOf('data-testid="talk-menu"');
    const pill = bar.indexOf("<ArkLifeTagView");
    const fallback = bar.indexOf("page?.headerAccessory ?? null");
    const fresh = bar.indexOf('data-testid="chat-new-conversation"');
    const options = bar.indexOf("<AskMenu label={labels.chatOptions}");
    assert.ok(dots > 0 && pill > dots && fallback > pill && fresh > fallback && options > fresh, "hamburger, pill, New conversation, ⋯");
    assert.doesNotMatch(bar, /<AskAnimalFace|<AiTag|<AskChatSpeaker/, "no avatar, AI tag or speaker in the bar");
    assert.match(bar, /<MenuIcon \/>/, "a hamburger, not the dots");
    assert.match(bar, /aria-label=\{page\?\.words\.openChats\}/);
    assert.doesNotMatch(CHAT, /SwitchAnimalsIcon/, "the swap-animals button is gone: the menu lists the animals");
    // At the root New conversation is no row of the menu (it is the button); elsewhere it is.
    assert.match(CHAT, /newConversationItems: AskMenuItem\[\] = rootSwitcher \|\| talkMenu \? \[\] : \[\{\s+label: labels\.newConversation/);
    // The voice switch is the first row of Settings (the bar has no speaker), and "See its card" is a row.
    assert.match(CHAT, /voiceItems: AskMenuItem\[\] = \(rootSwitcher \|\| talkMenu\) && voicesOn \? \[\{\s+label: speech\.autoplay \? labels\.voiceOff : labels\.voiceOn/);
    assert.match(CHAT, /label: labels\.openOnCard,\s+icon: <CardIcon \/>/);
    // The call (voice to voice) and the mic stay in the composer for a signed-in owner.
    // (WEB-ARK-VOICE: a visitor's chat with another person's Ark animal has it too, where that chat's voices are on.)
    assert.match(CHAT, /messenger && animalName && \(!arkTalk \|\| arkTalk\.voices\) && \(askCallsOffered\(context\?\.signedIn === true\) \|\| callSignIn\)[^?]*\? \(\s+[^]*?<AskVoiceCallButton/);
    assert.match(CHAT, /messenger && dictation\.available && !debateEdit && !showStop \? \(\s+<DictationButton/);
});
test("the side menu lists their animals' chats only: Recents (ten), then Gone (ten); the options are the ⋯ popover", () => {
    assert.match(COMPANIONS_CHAT, /<ChatSideMenu/);
    assert.doesNotMatch(COMPANIONS_CHAT, /AnimalSwitcher/);
    assert.match(COMPANIONS_CHAT, /menu: \{open: switcherOpen, render: renderMenu\}/);
    assert.doesNotMatch(MENU, /chat-menu-options|chat-menu-settings|OptionRow|AskMenuItem/, "the options left the menu");
    const alive = MENU.indexOf('data-testid="chat-menu-alive"');
    const gone = MENU.indexOf('data-testid="chat-menu-gone"');
    assert.ok(alive > 0 && gone > alive);
    assert.match(MENU, /splitChatList\(newestSaidFirst\(entries\), lifeStatusOf\)/);
    assert.match(MENU, /aliveShown\.rows\.map\(rowFor\)[\s\S]*aliveShown\.more \? <ShowMoreChats/);
    assert.match(MENU, /goneShown\.rows\.map\(rowFor\)[\s\S]*goneShown\.more \? <ShowMoreChats/);
    assert.match(MENU, /words\.ark\.lives\.goneShort/, "the Gone header is the Ark life's own, already translated word");
    assert.doesNotMatch(MENU, /<Link\b|href=\{"|href=\{`|\/app\/(collection|messages|capture)/, "no place rows");
    // The ⋯ popover is in the bar, beside New conversation, and builds the chat's options.
    assert.match(CHAT, /const rootMenuItems: AskMenuItem\[\] = rootMenu/);
    assert.match(CHAT, /<AskMenu label=\{labels\.chatOptions\} items=\{rootMenuItems\} align="right" buttonClassName=\{ROOT_ICON_BUTTON\}>/);
});

test("\"Ask another animal\": a row is the animal's name and its Ark glyph alone: no last line, no lesson, no step", () => {
    const row = read("src/app/[locale]/(authenticated)/app/companions/companion-row.tsx");
    const compact = row.slice(row.indexOf("if (compact && onSelect)"), row.indexOf("const needsYou"));
    assert.match(compact, /<ArkLifeTag captureId=\{lifeCaptureId\} locale=\{locale\} compact iconOnly interactive=\{false\} showHearts=\{false\} \/>/);
    assert.doesNotMatch(compact, /line\.text|AskWalkIcon|line\.kind/);
    assert.match(compact, /min-h-\[52px\]/);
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

test("search is a view of its own: the icon or a pull down opens it, a focused field, ten rows, accents ignored", () => {
    assert.match(MENU, /\{searchOpen \? \(\s+<ChatSearchView/);
    assert.match(MENU, /dy >= PULL_SEARCH_PX/);
    assert.doesNotMatch(MENU, /SEARCH_FROM/, "no always-visible search bar once there are many animals");
    const view = read("src/app/[locale]/(authenticated)/app/companions/chat-search-view.tsx");
    assert.match(view, /fieldRef\.current\?\.focus\(\)/);
    assert.match(view, /rankChatSearch\(index, settled\)/);
    assert.match(view, /recents\.slice\(0, CHAT_LIST_LIMIT\)/);
    assert.match(view, /window\.setTimeout\(\(\) => setSettled\(needle\), wait\)/, "a typed word waits a moment");
    assert.match(view, /const wait = settled \? 150 : 0;/, "the first letter at once, the rest after 150 ms");
    assert.match(view, /event\.key === "Escape"/);
});
test("a swipe right anywhere on the chat pulls the menu out: never while it is open or the Ark panel is over the chat, never from a scroll or a sideways scroller", () => {
    assert.doesNotMatch(CHAT, /MENU_EDGE_PX/, "not only from the edge");
    assert.match(CHAT, /rootSwitcher && !rootSwitcher\.menu\?\.open && !arkPanel\?\.open \? rootSwitcher\.onOpen : null/);
    assert.match(CHAT, /!startsInSideScroller\(event\.target, node\)/);
    assert.match(CHAT, /dx >= MENU_SWIPE_PX && Math\.abs\(dy\) < dx \* 0\.6/);
    assert.match(CHAT, /node\.addEventListener\("touchstart", onStart, \{passive: true\}\)/);
});
test("the cards in the conversation take the inline radius (8, the app's one corner), not the panel's", () => {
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
    // The owner's rules of 23 December 2026: everything inside a band has the corner 8 (docs/design/site-look.md).
    const styles = read("src/app/[locale]/_assets/globals.css");
    assert.match(styles, /--r-control: 8px;/);
    assert.match(styles, /--r-inline: var\(--r-control\);/);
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

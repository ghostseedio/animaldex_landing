/**
 * Owner 2026-12-15: ONE chat on the Ark. "Talk" used to open the animal's chat docked on the right of the Ark for some
 * animals and, for the rest (your own, a switch off, a herd, the 3D box's link, a step), a Talk page with its chat on the
 * left and a second Ark panel on its right: each time the side changed the Ark's scene was rebuilt. Now every Talk on the
 * web Ark opens the site's one chat panel (right-docked on a wide window, over the screen on a phone) and nothing about
 * the chat may mount, key or move the scene.
 *
 * The real browser proof (the scene's mount count and its canvas element's identity across open, switch and close, at
 * 1440 and 390 wide, from four entry points) is `tests/ark-one-chat/probe.mjs`; this file holds the contract CI can see.
 */
import assert from "node:assert/strict";
import test from "node:test";
import {existsSync, readFileSync} from "node:fs";
import React, {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import ArkTalkPanel from "@/components/ark/ark-talk-panel";
import {arkTalkNow, arkTalkTargetOf, closeArkTalk, openArkTalk, setArkTalkStage} from "@/components/ark/ark-talk-store";
import {arkTalkCollapsedNow, setArkTalkBubbles, setArkTalkCollapsed} from "@/components/ark/ark-talk-bubbles";
import {ARK_TALK_DOCK_MIN_WIDTH, ARK_TALK_DOCK_WIDTH, arkTalkPresentation, clampArkTalkDockWidth} from "./ark-talk-layout";

(globalThis as {React?: typeof React}).React = React;

const root = process.cwd();
const read = (file: string) => readFileSync(`${root}/${file}`, "utf8");
/** Source with comments removed: "this is deliberately not X" in a comment must not fail an assertion that X is absent. */
const code = (file: string) => read(file).replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const count = (haystack: string, needle: string | RegExp) => (typeof needle === "string" ? haystack.split(needle).length - 1 : (haystack.match(needle) ?? []).length);

const ARK = "src/app/[locale]/(composited)/ark";

test("one presentation: a wide window docks on the right, a narrow one lays it over the screen, the same panel either way", () => {
    assert.equal(ARK_TALK_DOCK_MIN_WIDTH, 1024);
    for (const width of [1024, 1280, 1440, 1920]) assert.equal(arkTalkPresentation(width), "dock", `${width}`);
    for (const width of [320, 390, 768, 1023]) assert.equal(arkTalkPresentation(width), "overlay", `${width}`);

    const chat = createElement("div", {id: "the-chat"}, "chat");
    const dock = renderToStaticMarkup(createElement(ArkTalkPanel, {label: "Plains Zebra", presentation: "dock"} as React.ComponentProps<typeof ArkTalkPanel>, chat));
    const overlay = renderToStaticMarkup(createElement(ArkTalkPanel, {label: "Plains Zebra", presentation: "overlay"} as React.ComponentProps<typeof ArkTalkPanel>, chat));
    // Exactly one panel element, with the chat inside it, in both.
    for (const html of [dock, overlay]) {
        assert.equal(count(html, "<aside"), 1);
        assert.equal(count(html, 'data-testid="ark-talk-panel"'), 1);
        assert.match(html, /<div id="the-chat">chat<\/div><\/aside>$/);
    }
    // Docked: on the right, the reader's width, a handle to change it. Over the screen: the whole screen, no handle.
    assert.match(dock, /data-presentation="dock"/);
    assert.match(dock, /inset-y-0 right-0/);
    assert.match(dock, /role="complementary"/);
    assert.match(dock, /role="separator"/);
    assert.match(dock, new RegExp(`style="width:${ARK_TALK_DOCK_WIDTH.initial}px"`));
    assert.match(overlay, /data-presentation="overlay"/);
    assert.match(overlay, /fixed inset-0/);
    assert.match(overlay, /role="dialog"/);
    assert.match(overlay, /aria-modal="true"/);
    assert.doesNotMatch(overlay, /role="separator"/);
    // Never on the left (the dock's only "left" is the handle on its own left edge, to drag it wider).
    for (const html of [dock, overlay]) assert.doesNotMatch(html, /\bleft-0|inset-y-0 left/);
    assert.equal(clampArkTalkDockWidth(100), ARK_TALK_DOCK_WIDTH.min);
    assert.equal(clampArkTalkDockWidth(9000), ARK_TALK_DOCK_WIDTH.max);
});

test("opening, switching animals and closing the chat never touch the Ark's stage", () => {
    const stage = {scene: () => null};
    setArkTalkStage(stage);
    const zebra = arkTalkTargetOf({id: "a1", name: "Plains Zebra", model_slug: "plains-zebra", mine: false});
    const fox = arkTalkTargetOf({id: "a2", name: "Arctic Fox", model_slug: "arctic-fox", mine: false});
    const mine = arkTalkTargetOf({id: "a3", name: "Red Fox", model_slug: "red-fox", mine: true});
    openArkTalk(zebra);
    assert.equal(arkTalkNow().target?.animalId, "a1");
    assert.equal(arkTalkNow().stage, stage, "open");
    openArkTalk(fox);
    assert.equal(arkTalkNow().target?.animalId, "a2", "switched in place, no close between");
    assert.equal(arkTalkNow().stage, stage, "switch");
    openArkTalk(mine);
    assert.equal(arkTalkNow().target?.own, true, "your own animal answers as its own card's chat, in the same panel");
    assert.equal(arkTalkNow().target?.kindOnly, undefined);
    assert.equal(arkTalkNow().stage, stage, "switch to your own");
    closeArkTalk();
    assert.equal(arkTalkNow().target, null);
    assert.equal(arkTalkNow().stage, stage, "close");
    setArkTalkStage(null);
});

test("SPEECH-BUBBLES: the chat hides into the Ark's bubbles and back, without touching the stage; closing shows it next time", () => {
    const stage = {scene: () => null};
    setArkTalkStage(stage);
    const words = {label: "Speech bubbles", hint: "", hide: "Hide chat", open: "Open chat", placeholder: "Say something to {name}…", send: "Send"};
    setArkTalkBubbles({words, on: true});
    setArkTalkCollapsed(true);
    assert.equal(arkTalkCollapsedNow(), false, "nothing to hide while no chat is open");
    const zebra = arkTalkTargetOf({id: "a1", name: "Plains Zebra", model_slug: "plains-zebra", mine: false});
    openArkTalk(zebra);
    setArkTalkCollapsed(true);
    assert.equal(arkTalkCollapsedNow(), true);
    assert.equal(arkTalkNow().stage, stage);
    setArkTalkCollapsed(false);
    assert.equal(arkTalkCollapsedNow(), false);
    setArkTalkCollapsed(true);
    openArkTalk(arkTalkTargetOf({id: "a2", name: "Arctic Fox", model_slug: "arctic-fox", mine: false}));
    assert.equal(arkTalkCollapsedNow(), false, "a Talk on another animal shows its chat");
    // Talk nearby opens straight into the bubbles (open, then hide, in one go).
    openArkTalk(zebra);
    setArkTalkCollapsed(true);
    assert.equal(arkTalkCollapsedNow(), true);
    closeArkTalk();
    assert.equal(arkTalkCollapsedNow(), false);
    openArkTalk(arkTalkTargetOf({id: "a1", name: "Plains Zebra", model_slug: "plains-zebra", mine: false}));
    assert.equal(arkTalkCollapsedNow(), false, "a Talk opens the chat");
    // The setting off: the chat is never hidden into bubbles.
    setArkTalkCollapsed(true);
    setArkTalkBubbles({words, on: false});
    assert.equal(arkTalkCollapsedNow(), false);
    setArkTalkCollapsed(true);
    assert.equal(arkTalkCollapsedNow(), false);
    closeArkTalk();
    setArkTalkBubbles(null);
    setArkTalkStage(null);
});

test("a target is made in one place: the animal itself unless it is yours (its own card's chat) or a kind is asked", () => {
    assert.deepEqual(arkTalkTargetOf({id: "a1", name: "Plains Zebra", model_slug: "plains-zebra", mine: false}), {animalId: "a1", name: "Plains Zebra", modelSlug: "plains-zebra"});
    // Yours: its own card's chat (Animal Bond's chips live there), found among your cards by its species.
    assert.deepEqual(
        arkTalkTargetOf({id: "a1", name: "Plains Zebra", model_slug: "plains-zebra", mine: true, species_profile_id: "AAA", kind_species_profile_id: "bbb"}),
        {animalId: "a1", name: "Plains Zebra", modelSlug: "plains-zebra", own: true, speciesProfileIds: ["aaa", "bbb"]}
    );
    assert.deepEqual(arkTalkTargetOf({id: "a1", name: "Plains Zebra", model_slug: "plains-zebra", mine: true}), {animalId: "a1", name: "Plains Zebra", modelSlug: "plains-zebra", own: true, speciesProfileIds: []});
    // Its kind's public chat is asked for explicitly (a herd's, a switch off), even for one of yours.
    assert.deepEqual(arkTalkTargetOf({id: "a1", name: "Plains Zebra", model_slug: "plains-zebra", mine: false}, true), {animalId: "a1", name: "Plains Zebra", modelSlug: "plains-zebra", kindOnly: true});
    assert.deepEqual(arkTalkTargetOf({id: "a1", name: "Plains Zebra", model_slug: "plains-zebra", mine: true}, true), {animalId: "a1", name: "Plains Zebra", modelSlug: "plains-zebra", kindOnly: true});
    // A species with no model has no slug to talk under (the panel then names it by its name).
    assert.equal(arkTalkTargetOf({id: "a4", name: "Okapi", model_slug: ""}).modelSlug, null);
});

test("there is one chat panel and one chat mount: the left variant's pieces are gone", () => {
    assert.equal(existsSync(`${root}/src/components/ark/ark-talk-dock.tsx`), false, "the dock was folded into the one panel");
    assert.equal(existsSync(`${root}/src/components/ark/ark-talk-sheet.tsx`), false, "the sheet was folded into the one panel");
    const host = code("src/components/ark/ark-talk-host.tsx");
    assert.equal(count(host, "<ArkTalkPanel"), 1);
    assert.equal(count(host, "<ArkTalkChat"), 1);
    assert.equal(count(host, "createPortal("), 1);
    assert.doesNotMatch(host, /ArkTalkDock|ArkTalkSheet/);
    // The panel's presentation is a prop, never a different component or a different place in the tree.
    assert.match(host, /presentation=\{presentation\}/);
    assert.doesNotMatch(host, /presentation \?|wide \?|\? <Ark/);
    // The chat's key is its animal (and kind): not the presentation, so a resize keeps the conversation.
    assert.match(host, /key=\{`\$\{target\.animalId\}:\$\{target\.kindOnly \? "kind" : target\.own \? "own" : "self"\}`\}/);
    const panel = code("src/components/ark/ark-talk-panel.tsx");
    assert.equal(count(panel, "<aside"), 1);
    // The site mounts the one host, and only that, for an Ark animal's chat.
    const surface = code("src/components/ask-animaldex/ask-animaldex-surface.tsx");
    assert.equal(count(surface, "<ArkTalkHost"), 1);
    // The panel hands the Ark's world its room by a CSS variable only (no prop, no key, no parent change for the scene).
    assert.match(code(`${ARK}/ark-view.tsx`), /w-\[calc\(100%-var\(--ark-talk-dock,0px\)\)\]/);
    assert.match(code("src/lib/ark-talk-layout.ts"), /ARK_TALK_DOCK_VAR = "--ark-talk-dock"/);
});

test("the Ark's scene is mounted once and the chat has no way to rebuild it", () => {
    const view = code(`${ARK}/ark-view.tsx`);
    // The scene's effect depends on the snapshot arriving and the 3D view being chosen: nothing of the chat.
    assert.equal(count(view, "}, [hasSnapshot, arkView]);"), 1);
    // The page does not even subscribe to the chat (no re-render, no new props, no key) ...
    assert.doesNotMatch(view, /useArkTalkTarget|useArkTalkStage/);
    // ... it only hands the chat a way to reach the scene's mouth, and opens and closes it by the store.
    assert.match(view, /setArkTalkStage\(\{scene: sceneOf\}\)/);
    assert.equal(count(view, /\bmountArchipelago\(/g), 1);
    assert.match(view, /arkPerfCountSceneMount\(\);/);
    // The scene's host element has no key and its parent does not depend on a chat.
    assert.match(view, /<div ref=\{mountRef\} data-ark-photo-keep="" className="absolute inset-0" onPointerUp=\{worldTapped\} \/>/);
    assert.doesNotMatch(view, /key=\{[^}]*(talk|chat)/i);
    // The chat's code (host, panel, store use) is not imported by the page except the tiny store.
    assert.doesNotMatch(view, /ark-talk-host|ark-talk-panel|ark-talk-chat/);
});

test("every Talk on the web Ark opens the panel; the Talk page's link is only the apps' embed fallback", () => {
    const view = code(`${ARK}/ark-view.tsx`);
    // The page's own opener: the card's buttons, the 3D box's chat link and the herd's all go through it.
    assert.equal(count(view, "const talkToAnimal = "), 1);
    assert.equal(count(view, "openArkTalk("), 1);
    assert.match(view, /onTalkAnimal=\{talkToAnimal\}/);
    assert.match(view, /talkToAnimal\(animal\);\s+return true;/, "the box's chat link is handled, so it does not navigate");
    assert.match(view, /talkToAnimal\(member, true\)/, "a herd's Talk");
    // No link to a species' Talk page is left on the page but the how-it-works one ("Talk to an animal", the Talk area's front door).
    assert.equal(count(view, /href=\{`\/talk\//g), 0);
    assert.equal(count(view, 'href="/talk"'), 1);

    const card = code(`${ARK}/ark-animal-card.tsx`);
    // The card's Talk is a button on the web Ark; the Link is the branch with no handler (the apps' embed).
    assert.match(card, /\) : placeholder \? null : onTalkAnimal \? \(/);
    // (GUIDE-MERGE: the practise nudge moved into guide mode's practice, `ark-guide-bar.tsx`.)
    assert.equal(count(card, "href={`/talk/${animal.model_slug}`}"), 1, "the embed's Link");
    assert.equal(count(card, /onTalkAnimal\(animal, (true|false|!animal\.mine)\)/g), 4, "Talk itself, Talk to its kind (yours: its own card's chat), the step's release block, the Survival panel's");
    assert.equal(count(card, /onTalkAnimal\(animal, !animal\.mine\)/g), 3, "yours opens its own card's chat; only someone else's falls back to its kind");
    assert.doesNotMatch(card, /\[data-testid="ark-card-talk-itself"\] \{ display: none/, "the global hiding rule went with the dock");

    const release = code(`${ARK}/ark-release.tsx`);
    assert.equal(count(release, /onTalk\s*\?\s*<button/g), 2, "the wild-skill row's step and the release sheet's answer in the panel when the page can");
    assert.match(release, /onClick=\{\(\) => \{ onClose\(\); onTalk\(\); \}\}/, "the sheet goes first, so the chat is not behind it");
    const practise = code(`${ARK}/ark-card-practise.tsx`);
    assert.match(practise, /onOpen \? <button type="button" onClick=\{onOpen\}/);

    // Ark Lite: its Talk taps go to the same panel; the animals' own chats only add the buttons on other people's rows.
    const lite = code("src/components/ark/ark-talk-lite.ts");
    assert.match(lite, /openArkTalk\(arkTalkTargetOf\(animal, false\)\)/);
    const liteLayer = code(`${ARK}/ark-lite-layer.tsx`);
    assert.match(liteLayer, /lite\.setOnTalk\(module\.arkLiteTalk, false\)/);
    assert.match(liteLayer, /lite\.setOnTalk\(module\.arkLiteTalk, true\)/);
    assert.match(code("src/ark-scene/lite/lite-view.ts"), /if \(onTalk && talkOthers && !animal\.mine/);
});

test("in the panel nothing navigates away but signing in: your own animal, a herd, a closed switch and 'its kind instead' answer in place", () => {
    const chat = code("src/components/ark/ark-talk-chat.tsx");
    // Panel (inPlace): its kind's chat and your own card's chat are the same conversation component as the animal's, with a close at every width.
    assert.equal(count(chat, /<AskConversation\s/g), 3, "the animal's chat, its kind's and your own card's: one conversation component");
    assert.match(chat, /if \(inPlace && \(target\.kindOnly \|\| kindInstead \|\| animalsOn === false\)\) return <ArkKindChat/);
    assert.match(chat, /dockClose: \{label: labels\.close\}/);
    // Every push to a Talk page is behind "not in place" (the app's panel, which already is on a Talk page).
    assert.match(chat, /if \(onOwn\) \{\s+onOwn\(\);\s+return;\s+\}\s+onClose\(\);\s+router\.push\(getLocalePath\(locale, `\/talk\/\$\{slug\}`\)\)/);
    assert.match(chat, /card\.action!\.kind === "species" && onKind/);
    // The conversation shows a close button for the panel's chat (it has no Talk page's list of chats to open).
    assert.match(code("src/components/ask-animaldex/ask-conversation.tsx"), /\(arkTalk \|\| page\?\.dockClose\) && page/);
});

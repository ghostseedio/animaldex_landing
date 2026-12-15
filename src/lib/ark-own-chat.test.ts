/**
 * 12-15, Animal Bond: "Talk" on your own animal on /ark opens its OWN card's chat in the one panel (so the request carries
 * the capture id and "intent" in supported_visuals and the animal can offer a chip), not the species' public chat. The Ark
 * knows the animal's id; the card is the capture that brought it aboard. This holds the pure half: which card.
 */
import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import {arkOwnCandidates, arkOwnCard, arkOwnNeedsLives} from "./ark-own-chat";
import {askTurnVisuals} from "./ask-animaldex/rich";
import type {CompanionCard} from "./companion-cards";

const WOLF_SPIDER = "aaaaaaaa-0000-4000-8000-00000000000a";
const FOX = "bbbbbbbb-0000-4000-8000-00000000000b";
const card = (captureId: string, speciesProfileId: string): CompanionCard => ({captureId, speciesProfileId, animal: "x", nickname: null, slug: "x", capturedAt: null});
const C1 = "c1000000-0000-4000-8000-000000000001";
const C2 = "c2000000-0000-4000-8000-000000000002";
const C3 = "c3000000-0000-4000-8000-000000000003";
const ANIMAL = "d0000000-0000-4000-8000-0000000000d1";

test("the candidates are your cards of its species (its own id or its kind's), else your newest cards", () => {
    const cards = [card(C1, FOX), card(C2, WOLF_SPIDER), card(C3, WOLF_SPIDER)];
    const spider = arkOwnCandidates(cards, [WOLF_SPIDER.toUpperCase()]);
    assert.deepEqual(spider.cards.map((entry) => entry.captureId), [C2, C3]);
    assert.equal(spider.bySpecies, true);
    // A breed folded to another id: nothing of its species, so every card is a candidate (and the lives read decides).
    const folded = arkOwnCandidates(cards, ["ffffffff-0000-4000-8000-0000000000ff"]);
    assert.deepEqual(folded.cards.map((entry) => entry.captureId), [C1, C2, C3]);
    assert.equal(folded.bySpecies, false);
    assert.equal(arkOwnCandidates(cards, undefined).bySpecies, false);
    assert.equal(arkOwnCandidates([], [WOLF_SPIDER]).cards.length, 0);
    // At most a batch the lives read takes.
    const many = Array.from({length: 150}, (_, index) => card(`c${String(index).padStart(7, "0")}-0000-4000-8000-000000000000`, FOX));
    assert.equal(arkOwnCandidates(many, [FOX]).cards.length, 60);
});

test("one card of its species is the card without asking; several need the lives read; none is the kind's chat", () => {
    const one = arkOwnCandidates([card(C1, WOLF_SPIDER)], [WOLF_SPIDER]);
    assert.equal(arkOwnNeedsLives(one), false);
    assert.equal(arkOwnCard(one, ANIMAL, null)?.captureId, C1);
    const two = arkOwnCandidates([card(C2, WOLF_SPIDER), card(C3, WOLF_SPIDER)], [WOLF_SPIDER]);
    assert.equal(arkOwnNeedsLives(two), true);
    // S1 says which card holds this animal.
    assert.equal(arkOwnCard(two, ANIMAL, {[C2]: {animalId: "e0000000-0000-4000-8000-0000000000e2"}, [C3]: {animalId: ANIMAL}})?.captureId, C3);
    assert.equal(arkOwnCard(two, ANIMAL.toUpperCase(), {[C3]: {animalId: ANIMAL}})?.captureId, C3);
    // S1 could not be read: the newest of its species (the server's own order), never a guess among unrelated cards.
    assert.equal(arkOwnCard(two, ANIMAL, null)?.captureId, C2);
    assert.equal(arkOwnCard(two, ANIMAL, {})?.captureId, C2);
    // S1 read, and none of the cards holds this animal: none (its kind answers).
    assert.equal(arkOwnCard(two, ANIMAL, {[C2]: {animalId: "e0000000-0000-4000-8000-0000000000e2"}}), null);
    // Not by species: only a card S1 names is it.
    const folded = arkOwnCandidates([card(C1, FOX), card(C2, FOX)], ["ffffffff-0000-4000-8000-0000000000ff"]);
    assert.equal(arkOwnNeedsLives(folded), true);
    assert.equal(arkOwnCard(folded, ANIMAL, null), null);
    assert.equal(arkOwnCard(folded, ANIMAL, {[C1]: {animalId: ANIMAL}})?.captureId, C1);
    assert.equal(arkOwnNeedsLives(arkOwnCandidates([card(C1, FOX)], ["ffffffff-0000-4000-8000-0000000000ff"])), true);
    // No cards at all (signed out, or none read): none.
    assert.equal(arkOwnCard(arkOwnCandidates([], [WOLF_SPIDER]), ANIMAL, null), null);
});

test("the owner's own card chat is the one that says \"intent\"; the species' public chat never does", () => {
    // `intent: ownerChat` is how both turns of the chat call this (use-ask-thread.ts).
    const own = askTurnVisuals({ownerVisuals: ["card"], richColumns: 40, chatBlocks: true, snap: true, intent: true, nextChip: true});
    assert.ok(own.supported_visuals?.includes("intent"));
    const kind = askTurnVisuals({ownerVisuals: null, richColumns: 40, chatBlocks: true, snap: false, intent: false, nextChip: false});
    assert.equal(kind.supported_visuals?.includes("intent"), false);
    const thread = readFileSync(`${process.cwd()}/src/components/ask-animaldex/use-ask-thread.ts`, "utf8");
    assert.equal((thread.match(/intent: callbacks\.current\.ownerChat/g) ?? []).length, 2, "the reply turn and the hello turn");
});

test("the Ark panel's own animal is the card's chat: the capture id and the owner's species reach the conversation", () => {
    const chat = readFileSync(`${process.cwd()}/src/components/ark/ark-talk-chat.tsx`, "utf8");
    const own = chat.slice(chat.indexOf("function ArkOwnChat("), chat.indexOf("function ArkAnimalChat("));
    assert.ok(own.length > 500);
    // The same subject the Talk page declares for `/talk/<slug>?card=<id>` (askDeclaredSubject with the card), and the card's species.
    assert.match(own, /askDeclaredSubject\(`\/talk\/\$\{slug\}`, \{scope: "species", slug, name, title: name, captureId\}, null\)/);
    assert.match(own, /companionSpeciesProfileId: speciesProfileId/);
    // The cards are the reader's own (the companion cards), and the lives read says which holds this animal.
    assert.match(own, /useCompanionCards\(true\)/);
    assert.match(own, /\/api\/app\/ark\/lives\?captures=/);
    // No card found: its kind's chat, never an empty panel; and never a navigation.
    assert.match(own, /if \(settled && !card\) return <ArkKindChat/);
    assert.doesNotMatch(own, /router\.push|window\.location/);
    // Your own animal opens it from the panel's switch, ahead of the species' chat.
    assert.match(chat, /if \(inPlace && !target\.kindOnly && \(target\.own \|\| ownInstead\)\) return <ArkOwnChat/);
});

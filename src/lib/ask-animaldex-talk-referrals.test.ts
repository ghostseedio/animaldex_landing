import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import React, {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {AppRouterContext} from "next/dist/shared/lib/app-router-context.shared-runtime";
import {normalizeCompanionEvent, parseCompanionUpdate, talkReferralHref, type AskCompanionReferral} from "@/lib/ask-animaldex/companion-loop";
import {askTurnVisuals} from "@/lib/ask-animaldex/rich";

// What the chat draws of the new Talk (`talk-chat.ts`): whom an animal sent them on to, and that a part of its lesson was done.

(globalThis as {React?: typeof React}).React = React;
const CAT = "b0000000-0000-4000-8000-0000000000b2";
const FOX = "b0000000-0000-4000-8000-0000000000b3";
const HERON = "b0000000-0000-4000-8000-0000000000b9";
const CARD = "c0000000-0000-4000-8000-0000000000c2";
const REFERRAL = "e0000000-0000-4000-8000-0000000000e1";
/** `done.companion.referrals`, as the route sends them. The cat's icon art is filed under "cat", its chat under "domestic-cat". */
const cat = {id: REFERRAL, species_profile_id: CAT, capture_id: CARD, animal: "Cat", nickname: "Momo", reason: "It hears a no before it is said.", wild: false, slug: "cat", talk_slug: "domestic-cat"};
const fox = {id: REFERRAL, species_profile_id: FOX, capture_id: CARD, animal: "Red Fox", nickname: null, reason: null, wild: false, slug: "red-fox", talk_slug: null};
const heron = {id: null, species_profile_id: HERON, capture_id: null, animal: "Gray Heron", nickname: null, reason: "It waits by itself.", wild: true, slug: "gray-heron", talk_slug: "gray-heron"};
const read = (...referrals: unknown[]) => parseCompanionUpdate({referrals})!.event.referrals ?? [];

test("up to two animals are read, each with its reason and its two names, and kept with the reply", () => {
    const event = parseCompanionUpdate({referral: cat, referrals: [cat, fox, heron]})!.event;
    assert.deepEqual(event.referrals, [
        {id: REFERRAL, speciesProfileId: CAT, captureId: CARD, animal: "Cat", nickname: "Momo", reason: "It hears a no before it is said.", slug: "cat", talkSlug: "domestic-cat"},
        {id: REFERRAL, speciesProfileId: FOX, captureId: CARD, animal: "Red Fox", nickname: null, slug: "red-fox"}
    ]);
    assert.equal(read(heron)[0].wild, true);
    // Kept in the thread and read back the same; an older reply has none.
    assert.deepEqual(normalizeCompanionEvent(JSON.parse(JSON.stringify(event))), event);
    assert.deepEqual(normalizeCompanionEvent({lessonTold: true}), {lessonTold: true});
    assert.ok(!("referrals" in parseCompanionUpdate({referral: cat})!.event));
    // Nothing it can't read, and no address in a name's place.
    assert.deepEqual(read(null, "a1", {animal: "Cat"}, {...cat, species_profile_id: "x"}), []);
    assert.ok(!("talkSlug" in read({...cat, talk_slug: "../account?x=1"})[0]));
});

test("a tap opens that animal's own chat: by the chat's name, never by the icon's, whose forward drops the card", () => {
    const [own] = read(cat);
    assert.equal(talkReferralHref(own), `/talk/domestic-cat?card=${CARD}&referral=${REFERRAL}`);
    assert.equal(talkReferralHref({...own, id: null}), `/talk/domestic-cat?card=${CARD}`);
    // Only the icon's name is known: from its card, which opens the same chat, not from "/talk/cat".
    assert.equal(talkReferralHref({...own, talkSlug: undefined}), `/app/capture/${CARD}?referral=${REFERRAL}`);
    assert.equal(talkReferralHref(read(fox)[0]), `/app/capture/${CARD}?referral=${REFERRAL}`);
    assert.equal(talkReferralHref({...own, captureId: null}), null, "no card, no chat of theirs");
    // A wild kind: its public chat, and no card.
    const [wild] = read({...heron, animal: "Cat", slug: "cat", talk_slug: "domestic-cat"});
    assert.equal(talkReferralHref(wild), "/talk/domestic-cat");
    assert.equal(talkReferralHref({...wild, talkSlug: undefined}), "/talk/cat");
    assert.equal(talkReferralHref({...wild, talkSlug: undefined, slug: undefined}), null);
});

test("the Talk page takes the referral from the address, on their own card only", () => {
    const page = readFileSync("src/app/[locale]/talk/talk-chat.tsx", "utf8");
    assert.match(page, /referral: resolveReferralId\(params\.get\("referral"\)\)/);
    assert.match(page, /referralId=\{ownCard \? query\?\.referral \?\? null : null\}/);
});

test("under the reply: a face, a name and one reason each; a wild one opens its kind's chat, and nothing asks for a photo", async () => {
    const {default: TalkReferrals} = await import("@/components/ask-animaldex/talk-referrals");
    const draw = (referrals: AskCompanionReferral[]) => renderToStaticMarkup(createElement(AppRouterContext.Provider, {value: {} as never},
        createElement(TalkReferrals, {referrals, words: {talkTo: "Talk to {name}", displayName: "{nickname} the {animal}"}})));
    const html = draw(read(cat, fox));
    assert.equal(html.match(/data-testid="talk-referral"/g)?.length, 2);
    const text = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    assert.equal(text, "Talk to Momo the Cat It hears a no before it is said. Talk to Red Fox");
    assert.match(html, /href="\/talk\/domestic-cat\?card=[^"]+referral=/);
    assert.match(html, /min-h-\[52px\]/);
    const wild = draw(read(heron));
    assert.match(wild, /href="\/talk\/gray-heron"/);
    assert.doesNotMatch(html + wild, /camera|photo|capture"|find one/i);
    assert.equal(draw([]), "");
});

test("the owner's own chat says that it draws the new Talk, typed and on a call; \"rich\" stays last and nobody else says it", () => {
    const owner = {ownerVisuals: ["step", "card"], richColumns: 40, chatBlocks: true};
    const typed = askTurnVisuals({...owner, talk: true}).supported_visuals ?? [];
    assert.deepEqual(typed.slice(-2), ["talk_two_kinds", "rich"]);
    assert.deepEqual(typed.filter((name) => name !== "talk_two_kinds"), askTurnVisuals(owner).supported_visuals);
    assert.ok(askTurnVisuals({...owner, call: true, voiceCards: true, talk: true}).supported_visuals?.includes("talk_two_kinds"));
    assert.ok(!askTurnVisuals({ownerVisuals: null, richColumns: 40, chatBlocks: true, talk: false}).supported_visuals?.includes("talk_two_kinds"));
    const thread = readFileSync("src/components/ask-animaldex/use-ask-thread.ts", "utf8");
    assert.equal(thread.match(/talk: callbacks\.current\.ownerChat && !subject\.ark/g)?.length, 2, "a message (typed or said) and a hello");
});

test("a told story moves the dots: the reply keeps that a part was done, and the status and the ideas are read again", () => {
    const thread = readFileSync("src/components/ask-animaldex/use-ask-thread.ts", "utf8");
    // (Never in an answer in one piece: that prompt has no hidden lines, so nothing is counted there.)
    assert.equal(thread.match(/event\.lesson_done\)/g)?.length, 2, "an answer as it streams, and a hello");
    const conversation = readFileSync("src/components/ask-animaldex/ask-conversation.tsx", "utf8");
    // Every answer that ends asks again, one that told the story with them.
    assert.match(conversation, /if \(!animalTalking && talkAsksAfter\(messages\[messages\.length - 1\] \?\? null\)\) setTalkWanted\("answer"\);/);
    // The new list is drawn in place of the one animal of before.
    assert.match(conversation, /event\.referrals \? \(\s*<TalkReferrals /);
});

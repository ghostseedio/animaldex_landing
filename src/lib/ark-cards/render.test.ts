import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import test from "node:test";
import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {decodeArkCard} from "@/lib/ark-cards/decode";
import {OrderCardView} from "@/components/ask-animaldex/order-card";
import {ArkCircleBands, ArkCircleLink, ArkFaceRow} from "@/components/ark/ark-circle";
import {NeedsSheet, NeedsStrip} from "@/components/companions/bond-needs";
import {ArkReturnStack} from "@/components/ark/ark-return-stack";
import ArkStoryCardView from "@/components/ask-animaldex/ark-story-card";
import {ARK_CARD_WORDS_EN} from "@/lib/ark-cards/words";
import type {ArkCircleCard, ArkNeedsCard, ArkOrderCard, ArkReturnStackCard, ArkStoryCard} from "@/lib/ark-cards/types";

// The cards as the browser draws them, from the server's golden fixtures (static markup: what is on the page, its words, its
// labels, its shapes). A state with no words, or a button with no label, or a colour as the only signal, fails here.

const DIR = path.join(process.cwd(), "src/lib/ark-cards/__fixtures__");
const raw = (name: string): any => JSON.parse(readFileSync(path.join(DIR, `${name}.json`), "utf8"));
const order = (name: string) => decodeArkCard(raw(name)) as ArkOrderCard;
const noop = () => undefined;
const at = (card: ArkOrderCard) => Date.parse(card.order.startedAt ?? card.order.createdAt!);
const view = (card: ArkOrderCard, extra: Record<string, unknown> = {}) => renderToStaticMarkup(createElement(OrderCardView, {card, now: at(card) + 60_000, ...extra}));
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();

test("order card: sent, on it and waiting show the track, the title and the server's status", () => {
    const sent = view(order("order_sent"));
    assert.match(sent, /data-testid="order-card"/);
    assert.match(sent, /data-state="sent"/);
    assert.match(text(sent), /Sent\s+On it\s+Done/);
    assert.match(sent, /data-step="1"/);
    assert.match(text(sent), /Going to the water/);
    assert.match(text(sent), /Order sent/);
    assert.equal(sent.includes("data-testid=\"order-outcome\""), false);
    // The whole card is one labelled group with the server's sentence; the track itself is decorative.
    assert.match(sent, /aria-label="Going to the water\. Order sent\."/);
    // The track says its own step for a screen reader, from the server's `track_a11y`.
    assert.match(sent, /<ol role="img" aria-label="Order: Going to the water\. Step 1 of 3: Sent\."/);

    const onIt = view(order("order_on_it"));
    assert.match(onIt, /data-step="2"/);
    assert.match(onIt, /data-state="current"/);
    assert.match(text(onIt), /Going to the water · started/);

    const waiting = view(order("order_waiting_engine"));
    assert.match(text(waiting), /Luna will do it on the Ark's next turn/);
    assert.match(waiting, /data-step="1"/);
});

test("order card: the same card says 'Still on it' after ten minutes, and never for a result", () => {
    const card = order("order_on_it");
    const later = renderToStaticMarkup(createElement(OrderCardView, {card, now: at(card) + 11 * 60_000}));
    assert.match(text(later), /Still on it/);
    assert.equal(text(later).includes("started"), false);
    const done = order("order_done_replay_ready");
    assert.equal(text(renderToStaticMarkup(createElement(OrderCardView, {card: done, now: at(done) + 99 * 60_000}))).includes("Still on it"), false);
});

test("order card: a done order with a ready replay: poster to play, key moments, share", () => {
    const card = order("order_done_replay_ready");
    const html = view(card, {replaysOn: true, onOpenReplay: noop, onShare: noop});
    assert.match(html, /data-outcome="done"/);
    assert.match(text(html), /Done/);
    assert.match(text(html), /I went to the water\./);
    assert.match(html, /<button[^>]*aria-label="Play the replay \(0:14\)"/);
    assert.match(html, /data-testid="order-poster"/);
    assert.match(html, /aria-label="warning at 0:04"/);
    assert.match(html, /aria-label="escape at 0:09"/);
    assert.match(html, /data-testid="order-share"/);
    assert.match(text(html), /Share/);
    // The key moments and the poster are buttons you can tab to, each at least 28 px tall; share is 44.
    assert.match(html, /min-h-\[44px\]/);
    // Replays off: no player, no poster button; what happened is listed instead.
    const off = view(card, {replaysOn: false, onOpenReplay: noop, onShare: noop});
    assert.equal(off.includes("order-poster"), false);
    assert.match(off, /data-testid="order-beats"/);
    assert.match(text(off), /0:04 warning/);
});

test("order card: partly done says why, offers the hint and one tap sends it; no send, no button", () => {
    const card = order("order_partly_dizzy");
    const html = view(card, {onSend: noop});
    assert.match(text(html), /Partly done · dizzy/);
    assert.match(text(html), /I did 2 of 10, then I stopped\. I felt dizzy\./);
    assert.match(text(html), /Luna gets dizzy fast\. Try fewer next time\./);
    assert.match(html, /data-testid="order-hint-act"[^>]*>spin 2 times</);
    assert.equal(view(card, {onSend: null}).includes("order-hint-act"), false);
});

test("order card: interrupted while the replay is coming says so and never shows a player", () => {
    const html = view(order("order_interrupted_replay_pending"), {replaysOn: true, onOpenReplay: noop});
    assert.match(text(html), /Interrupted · a predator came/);
    assert.match(html, /data-testid="order-replay-pending"/);
    assert.match(text(html), /Getting the replay…/);
    assert.match(html, /role="status"/);
    assert.equal(html.includes("order-poster"), false);
    assert.match(text(html), /Try again later/);
});

test("order card: no replay and expired replay say it quietly, with the account", () => {
    const none = view(order("order_done_no_replay"), {replaysOn: true});
    assert.match(text(none), /I went over and said hello\./);
    assert.match(text(none), /No replay for this one/);
    assert.equal(none.includes("order-poster"), false);
    const expired = view(order("order_replay_expired"), {replaysOn: true});
    assert.match(text(expired), /Replay no longer kept/);
    assert.match(text(expired), /I went to the water\./);
    assert.equal(expired.includes("order-poster"), false);
    const own = view(order("order_own_way"), {replaysOn: true, onOpenReplay: noop});
    assert.match(text(own), /Did it its own way/);
    assert.match(text(own), /I did it my own way instead\./);
});

test("order card: a refusal has no track, the reason, the hint, and a button only when the server sent an act", () => {
    for (const name of ["order_refused_dangerous", "order_refused_cannot", "order_refused_not_believing"]) {
        const card = order(name);
        const html = view(card, {onSend: noop});
        assert.equal(html.includes("order-track"), false, name);
        assert.match(html, /data-testid="order-hint"/, name);
        assert.equal(html.includes("order-hint-act"), false, `${name}: v1 refusals carry no act`);
        assert.equal(html.includes("data-testid=\"order-outcome\""), true, name);
        assert.match(text(html), new RegExp(card.result!.outcomeLabel), name);
        assert.match(text(html), new RegExp(card.result!.reason!.label), name);
        // No raw code ever on screen.
        assert.equal(html.includes(card.result!.reason!.code), false, name);
    }
    // A species act, when the server sends one, is one tap.
    const withAct = order("order_refused_dangerous");
    withAct.result!.hint!.action = {type: "send_message", label: "go to the water", captureId: null, orderId: null, token: null, text: "go to the water", animalId: null, url: null};
    assert.match(view(withAct, {onSend: noop}), /data-testid="order-hint-act"[^>]*>go to the water</);
});

test("order card: offline keeps the card and says so; an error offers a retry; nothing is blank", () => {
    const card = order("order_on_it");
    const offline = view(card, {net: "offline"});
    assert.match(offline, /data-testid="order-offline"/);
    assert.match(text(offline), /Waiting for connection/);
    assert.match(text(offline), /Going to the water/);
    const error = view(card, {net: "error", onRetry: noop});
    assert.match(error, /data-testid="order-error"/);
    assert.match(text(error), /Couldn't reach the Ark\. Your order is saved; I'll check again\./);
    assert.match(text(error), /Check again/);
});

test("order card: every outcome is a word AND a shape, never colour alone", () => {
    for (const name of ["order_done_replay_ready", "order_partly_dizzy", "order_own_way", "order_interrupted_replay_pending", "order_refused_dangerous", "order_refused_cannot"]) {
        const html = view(order(name));
        const row = html.match(/data-testid="order-outcome"[\s\S]*?<\/p>/)?.[0] ?? "";
        assert.match(row, /<svg[^>]*aria-hidden="true"/, `${name} has an icon`);
        assert.ok(text(row).length > 3, `${name} has a word`);
    }
});

const circle = (name: string) => decodeArkCard(raw(name)) as ArkCircleCard;

test("the Circle: bands in order, shape + word + pips, owner label only where the server sent it, a missed friend has no link", () => {
    const card = circle("circle_full");
    const html = renderToStaticMarkup(createElement(ArkCircleBands, {card, animalName: "Luna", now: Date.parse("2026-12-18T10:00:00Z")}));
    const order = ["friends", "rivals", "feared", "owes", "missed"].map((key) => html.indexOf(`circle-band-${key}`));
    assert.deepEqual([...order].sort((a, b) => a - b), order);
    assert.ok(order.every((index) => index > 0));
    assert.match(text(html), /Friends \(2\)/);
    assert.match(text(html), /Wary of \(1\)/);
    assert.match(text(html), /Owes Luna a favour \(1\)/);
    assert.match(text(html), /Close friend/);
    assert.match(html, /aria-label="Closeness: 3 of 4"/);
    assert.match(html, /data-testid="circle-owner">@sam_b</);
    assert.match(html, /data-testid="circle-owner">Voyager 7</);
    // The week-old friendship reads as a relative time, from the ISO the server sent.
    assert.match(text(html), /· 12 days ago/);
    // The soft Missed band: dim, no link (a plain group), never an anchor.
    const missed = html.slice(html.indexOf("circle-band-missed"));
    assert.equal(missed.includes("<a "), false);
    // Friends and wary rows open that animal in the Ark.
    assert.match(html, /href="\/ark\?focus=0f7c1d2a-3b4e-4a5d-8c6f-9e0a1b2c3d4e"/);
    // Faces are species icon art (the server's public file), decorative.
    assert.match(html, /src="https:\/\/[^"]+\/animals\/crow\.webp"/);
    // The row is one labelled element with the server's sentence.
    assert.match(html, /aria-label="Crow\. Close friend\. A friend&#x27;s warning saved the day\. Warned Luna 2 times\."/);
});

test("the Circle: empty, loading, error and saved copy are all designed", () => {
    const empty = renderToStaticMarkup(createElement(ArkCircleBands, {card: circle("circle_empty"), animalName: "Luna"}));
    assert.match(empty, /data-testid="circle-empty"/);
    assert.match(text(empty), /No friends yet\. Animals become friends by spending time together\./);
    const loading = renderToStaticMarkup(createElement(ArkCircleBands, {card: null, animalName: "Luna", load: "loading"}));
    assert.match(loading, /data-testid="circle-loading"/);
    assert.match(loading, /aria-label="Loading the circle…"/);
    const failed = renderToStaticMarkup(createElement(ArkCircleBands, {card: null, animalName: "Luna", load: "error", onRetry: noop}));
    assert.match(text(failed), /Couldn't load Luna's circle/);
    assert.match(text(failed), /Try again/);
    const saved = renderToStaticMarkup(createElement(ArkCircleBands, {card: circle("circle_full"), animalName: "Luna", saved: true}));
    assert.match(saved, /data-testid="circle-saved"/);
    assert.match(text(saved), /Saved copy/);
});

test("the Circle link card: the faces, the link, and nothing when the Circle is off", () => {
    const link = decodeArkCard(raw("circle_link"));
    assert.equal(link?.variant, "circle_link");
    if (link?.variant !== "circle_link") return;
    const on = renderToStaticMarkup(createElement(ArkCircleLink, {card: link, onOpen: noop}));
    assert.match(text(on), /Luna and Crow are best friends/);
    assert.match(text(on), /Close friend/);
    assert.match(on, /data-testid="circle-card-open"/);
    assert.match(text(on), /See Luna's circle/);
    const off = renderToStaticMarkup(createElement(ArkCircleLink, {card: link, onOpen: null}));
    assert.equal(off.includes("circle-card-open"), false);
    assert.equal(ArkFaceRow === undefined, false);
});

const needs = (name: string) => decodeArkCard(raw(name)) as ArkNeedsCard;

test("needs: four shapes with the server's words in the strip; the sheet has pips for three and words only for trust", () => {
    const card = needs("needs_full");
    const strip = renderToStaticMarkup(createElement(NeedsStrip, {card, open: false, onToggle: noop}));
    assert.equal((strip.match(/<button/g) ?? []).length, 4);
    assert.match(strip, /aria-label="Hunger: Hungry\. Last ate"/);
    assert.match(text(strip), /Hungry/);
    assert.match(text(strip), /Believes your warnings/);
    assert.match(strip, /aria-expanded="false"/);
    assert.match(strip, /min-h-\[44px\]/);
    const sheet = renderToStaticMarkup(createElement(NeedsSheet, {card, now: Date.parse("2026-12-18T09:40:00Z"), onTalk: noop}));
    assert.match(text(sheet), /How Luna is/);
    assert.match(text(sheet), /Last ate · 4 hr\. ago/);
    assert.match(text(sheet), /wolf is near/);
    // Hunger, fear and energy have three pips; trust has none.
    const rows = sheet.split('data-testid="needs-row-');
    assert.match(rows[1]!, /data-n="1"/);
    assert.match(rows[2]!, /data-n="2"/);
    assert.match(rows[3]!, /data-n="3"/);
    assert.equal(rows[4]!.includes("data-n="), false);
    assert.match(text(sheet), /Talk to Luna/);
    // Fear is the present only: no forecast words anywhere.
    assert.equal(/will be|coming|about to/.test(text(sheet)), false);
    // Without a warning given, there is no trust line at all.
    const without = renderToStaticMarkup(createElement(NeedsStrip, {card: needs("needs_no_trust"), open: false, onToggle: noop}));
    assert.equal((without.match(/<button/g) ?? []).length, 3);
    assert.equal(/listening|believes/i.test(without), false);
});

test("the return stack: the first good moment, one progress segment per item and one for the end, Skip, never a loss", () => {
    const card = decodeArkCard(raw("return_stack")) as ArkReturnStackCard;
    const html = renderToStaticMarkup(createElement(ArkReturnStack, {card, name: "Luna", onSeen: noop, onClose: noop, onTalk: noop, now: Date.parse("2026-12-18T10:00:00Z")}));
    assert.match(html, /aria-roledescription="carousel"/);
    assert.equal((html.match(/<i class=/g) ?? []).length, 5);
    assert.match(text(html), /A crow and I got away from the same hunter\. Now we stay close\./);
    assert.match(text(html), /New friend/);
    assert.match(text(html), /Skip/);
    assert.match(text(html), /Next/);
    assert.match(html, /data-testid="return-next"/);
    assert.match(html, /aria-live="polite"/);
    assert.match(html, /aria-label="New friend, A friend&#x27;s warning, New young, Your order\."/);
    assert.equal(/missed you|welcome back|died|lost/i.test(text(html)), false);
    // Nothing to show: nothing drawn.
    const empty = renderToStaticMarkup(createElement(ArkReturnStack, {card: {...card, items: []}, name: "Luna", onSeen: noop, onClose: noop, onTalk: noop}));
    assert.equal(empty, "");
});

const story = (name: string) => decodeArkCard(raw(name)) as ArkStoryCard;

test("generic cards: a live warning has the species' buttons, a passed warning has none; friend and recap draw from the server's words", () => {
    const live = renderToStaticMarkup(createElement(ArkStoryCardView, {card: story("warning_live"), handlers: {onSend: noop, onLetDecide: noop}}));
    assert.match(text(live), /Warning/);
    assert.match(text(live), /Something's in the grass/);
    assert.match(text(live), /Freeze in the grass/);
    assert.match(text(live), /Run to the herd/);
    assert.match(text(live), /Let Luna decide/);
    assert.match(live, /data-state="live"/);
    assert.match(live, /<svg[^>]*aria-hidden="true"/, "the alert has a shape beside the word");
    const passed = renderToStaticMarkup(createElement(ArkStoryCardView, {card: story("warning_passed"), handlers: {onSend: noop, onLetDecide: noop}}));
    assert.equal(passed.includes("<button"), false);
    assert.match(text(passed), /It's over\. Luna is safe for now\./);
    // The same live card handed no way to send draws no send buttons (never a dead button).
    const noSend = renderToStaticMarkup(createElement(ArkStoryCardView, {card: story("warning_live"), handlers: {}}));
    assert.equal(noSend.includes("<button"), false);
    const friend = renderToStaticMarkup(createElement(ArkStoryCardView, {card: story("friend"), handlers: {onOpenCircle: noop}}));
    assert.match(text(friend), /New friend/);
    assert.match(text(friend), /Luna made a friend/);
    assert.match(text(friend), /See Luna's circle/);
    const recap = renderToStaticMarkup(createElement(ArkStoryCardView, {card: story("recap")}));
    assert.match(text(recap), /The drought is over/);
    assert.match(recap, /href="https:\/\/animaldex\.app\/ark\/history"/);
    const legend = renderToStaticMarkup(createElement(ArkStoryCardView, {card: story("legend"), replaysOn: true}));
    assert.match(text(legend), /The one that got away/);
    assert.match(text(legend), /Play/);
    const legendOff = renderToStaticMarkup(createElement(ArkStoryCardView, {card: story("legend"), replaysOn: false}));
    assert.equal(/>Play</.test(legendOff), false, "no player while replays are off");
});

test("every card draws something the reader can hear: a labelled group with the server's sentence", () => {
    for (const name of ["order_sent", "order_done_replay_ready", "order_refused_cannot"]) {
        const html = view(order(name));
        assert.match(html, /<section role="group" aria-label="[^"]{10,}"/, name);
    }
    assert.ok(ARK_CARD_WORDS_EN.replay.play.length > 0);
});

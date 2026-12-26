import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import test from "node:test";
import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import ArkStoryCardView from "@/components/ask-animaldex/ark-story-card";
import {decodeArkCard} from "@/lib/ark-cards/decode";
import {
    formatPerilAgo, formatPerilDuration, guardPerilTap, PERIL_REFRESH_EVENT, perilEffectiveLive, perilNextCheckDelay, perilShouldReadOnReturn, perilStatus,
    requestPerilRefresh
} from "@/lib/ark-cards/peril";
import {companionWords} from "@/lib/companion-bond";
import {ARK_CARD_WORDS_EN} from "@/lib/ark-cards/words";
import type {ArkStoryCard} from "@/lib/ark-cards/types";

// PERIL-CARD-LIVE (owner, 2026-12-21: "how do i know if this is still valid, it happened an hour ago"): the danger card says whether it is
// still on ("Right now", "Still close · for 1 hr"), says when it ended ("Ended 12 min. ago"), draws no buttons once it is over, and a tap on a
// danger that has ended sends nothing ("That danger is over").

const CAP = "11111111-2222-4333-8444-555555555555";
const MSG = "8c7d2f0e-1a2b-4c3d-9e8f-0a1b2c3d4e5f";
const START = Date.parse("2026-12-21T10:30:19Z");
const UNTIL = Date.parse("2026-12-21T12:14:41Z");
const minutes = (n: number) => n * 60_000;

function raw(state: "live" | "passed", peril: Record<string, unknown> = {}) {
    return {
        v: 1, id: `warning:${CAP}:peril-106439`, variant: "warning", placement: "thread", seq: state === "live" ? 1 : 5, state, tone: state === "live" ? "alert" : "neutral",
        label: "Danger", title: state === "live" ? "A predator is close" : "The danger has passed", lines: ["Help! I think a predator is near: American Alligator. I'm going to hide."],
        animal: {capture_id: CAP, name: "Great Egret", kind: "great-egret"}, message_id: MSG,
        actions: state === "live" ? [
            {type: "send_message", label: "Hide", text: "hide"},
            {type: "send_message", label: "Run away", text: "run away"},
            {type: "support", label: "You've got this", peril_k: 106439},
            {type: "open_ark", label: "Guide it live", capture_id: CAP, guide: true},
            {type: "let_decide", label: "Let it decide"}
        ] : [],
        peril: {
            type: "predator", k: 106439, decide_by: "2026-12-21T11:19:28Z", supported: false, outcome: state === "live" ? null : "moved",
            started_at: "2026-12-21T10:30:19Z",
            until_at: state === "live" ? "2026-12-21T12:14:41Z" : null,
            ended_at: state === "live" ? null : "2026-12-21T11:20:19Z",
            ...peril
        }
    };
}
const story = (state: "live" | "passed", peril: Record<string, unknown> = {}) => decodeArkCard(raw(state, peril)) as ArkStoryCard;
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const noop = () => undefined;

test("the three times decode as ms; absent or malformed ones are null", () => {
    const live = story("live");
    assert.equal(live.peril?.startedAt, START);
    assert.equal(live.peril?.untilAt, UNTIL);
    assert.equal(live.peril?.endedAt, null);
    const passed = story("passed");
    assert.equal(passed.peril?.startedAt, START);
    assert.equal(passed.peril?.untilAt, null);
    assert.equal(passed.peril?.endedAt, Date.parse("2026-12-21T11:20:19Z"));
    const older = decodeArkCard({...raw("live"), peril: {type: "predator", k: 1, decide_by: "2026-12-21T11:19:28Z"}}) as ArkStoryCard;
    assert.deepEqual([older.peril?.startedAt, older.peril?.untilAt, older.peril?.endedAt], [null, null, null]);
    const broken = story("live", {started_at: "yesterday-ish", until_at: 12345, ended_at: "x".repeat(200)});
    assert.deepEqual([broken.peril?.startedAt, broken.peril?.untilAt, broken.peril?.endedAt], [null, null, null]);
});

test("effectively live: the server says live and its own window has not run out", () => {
    const live = story("live");
    assert.equal(perilEffectiveLive(live, START + minutes(60)), true);
    assert.equal(perilEffectiveLive(live, UNTIL - 1), true);
    assert.equal(perilEffectiveLive(live, UNTIL), false, "the window ran out: over, whatever the copy says");
    assert.equal(perilEffectiveLive(live, UNTIL + minutes(5)), false);
    assert.equal(perilEffectiveLive(story("passed"), START + minutes(1)), false);
    assert.equal(perilEffectiveLive(story("live", {until_at: null}), UNTIL + minutes(500)), true, "no until_at (an older server): only the server's word counts");
});

test("the status line in English: right now, still close for 1 hr, ended just now, ended 12 min. ago", () => {
    const live = story("live");
    assert.equal(perilStatus(live, START + 30_000, "en")?.text, "Right now");
    assert.equal(perilStatus(live, START + minutes(1), "en")?.text, "Still close · for 1 min");
    assert.equal(perilStatus(live, START + minutes(42), "en")?.text, "Still close · for 42 min");
    assert.equal(perilStatus(live, START + minutes(60), "en")?.text, "Still close · for 1 hr");
    assert.equal(perilStatus(live, START + minutes(65), "en")?.text, "Still close · for 1 hr 5 min");
    assert.equal(perilStatus(live, START + minutes(60), "en")?.kind, "live");
    const passed = story("passed");
    const ended = Date.parse("2026-12-21T11:20:19Z");
    assert.equal(perilStatus(passed, ended + 20_000, "en")?.text, "Ended just now");
    assert.equal(perilStatus(passed, ended + minutes(12), "en")?.text, "Ended 12 min. ago");
    assert.equal(perilStatus(passed, ended + minutes(150), "en")?.text, "Ended 2 hr. ago");
    assert.equal(perilStatus(passed, ended + minutes(60 * 30), "en")?.text, "Ended 1 day ago");
    assert.equal(perilStatus(passed, ended, "en")?.kind, "ended");
});

test("no times, no status line; a window that ran out says nothing until its passed copy comes; a card that is not a peril says nothing", () => {
    assert.equal(perilStatus(story("live", {started_at: null}), START + minutes(10), "en"), null);
    assert.equal(perilStatus(story("passed", {ended_at: null}), START + minutes(10), "en"), null);
    assert.equal(perilStatus(story("live"), UNTIL + minutes(1), "en"), null);
    const plain = decodeArkCard({...raw("live"), peril: undefined}) as ArkStoryCard;
    assert.equal(perilStatus(plain, START, "en"), null);
});

test("the status line in German reads the German words and the German units", () => {
    const de = JSON.parse(readFileSync(path.join(process.cwd(), "src/data/locales/ark/de.json"), "utf8")).companions;
    const words = companionWords(de).ark.cards.peril;
    assert.equal(perilStatus(story("live"), START + 10_000, "de", words)?.text, "Gerade jetzt");
    const still = perilStatus(story("live"), START + minutes(60), "de", words)?.text ?? "";
    assert.match(still, /^Immer noch nah · seit 1 Std/);
    const ended = Date.parse("2026-12-21T11:20:19Z");
    assert.equal(perilStatus(story("passed"), ended + 5_000, "de", words)?.text, "Gerade beendet");
    assert.match(perilStatus(story("passed"), ended + minutes(12), "de", words)?.text ?? "", /^Beendet vor 12 Min/);
    assert.equal(words.over, "Diese Gefahr ist vorbei");
});

test("the units: a locale a browser does not know falls back to English words, never throws", () => {
    assert.equal(formatPerilDuration(minutes(5), "en"), "5 min");
    assert.equal(formatPerilDuration(minutes(5), "not a locale!!"), "5 min");
    assert.equal(formatPerilAgo(minutes(5), "en"), "5 min. ago");
    assert.equal(formatPerilAgo(minutes(5), "not a locale!!"), "5 min ago");
});

test("the card: live shows its line and its buttons; the window running out takes the buttons and the line away; passed shows 'Ended' and no buttons", () => {
    const handlers = {onSend: noop, onSupport: noop, onLetDecide: noop, arkHref: () => "/ark?focus=x&guide=1"};
    const view = (card: ArkStoryCard, now: number) => renderToStaticMarkup(createElement(ArkStoryCardView, {card, now, handlers}));
    const live = view(story("live"), START + minutes(60));
    assert.match(live, /data-testid="ark-peril-status" data-kind="live"/);
    assert.match(text(live), /Still close · for 1 hr/);
    assert.match(text(live), /Hide/);
    assert.match(text(live), /Run away/);
    assert.match(text(live), /You've got this/);
    assert.match(live, /<a [^>]*href="\/ark\?focus=x&amp;guide=1"[^>]*min-h-\[44px\]|<a [^>]*min-h-\[44px\][^>]*href="\/ark\?focus=x&amp;guide=1"/, "the guide link is there");
    // The recommended one, and only that one, is filled.
    assert.equal(live.split("bg-primary-400 px-4").length - 1, 1);
    assert.match(live, /<button[^>]*bg-primary-400 px-4[^>]*>Hide</);
    // "You've got this" too, when it has the best chance and stands first.
    const helped = story("live");
    const support = helped.actions.filter((action) => action.type === "support");
    const supportFirst = view({...helped, actions: [...support, ...helped.actions.filter((action) => action.type === "send_message").slice(0, 1)]}, START + minutes(60));
    assert.equal(supportFirst.split("bg-primary-400 px-4").length - 1, 1);
    assert.match(supportFirst, /<button[^>]*bg-primary-400 px-4[^>]*data-testid="ark-peril-support"/);
    const justOpened = view(story("live"), START + 10_000);
    assert.match(text(justOpened), /Right now/);
    const ran = view(story("live"), UNTIL + 1_000);
    assert.equal(ran.includes("ark-peril-status"), false, "nothing true to say about time");
    assert.equal(ran.includes("<button"), false, "no buttons once its own window has run out");
    assert.equal(ran.includes("href="), false);
    const passed = view(story("passed"), Date.parse("2026-12-21T11:20:19Z") + minutes(12));
    assert.match(passed, /data-kind="ended"/);
    assert.match(text(passed), /The danger has passed/);
    assert.match(text(passed), /Ended 12 min\. ago/);
    assert.equal(passed.includes("<button"), false);
    // The notice for a tap on an ended danger has a polite live region waiting, empty until it is needed.
    assert.match(live, /role="status" aria-live="polite" class="sr-only" data-testid="ark-peril-over"><\/div>/);
    // An older server (no times): the card is drawn exactly as before.
    const older = view(story("live", {started_at: null, until_at: null}), START + minutes(60));
    assert.equal(older.includes("ark-peril-status"), false);
    assert.match(text(older), /Hide/);
});

test("a tap on a danger: ended on this clock = nothing sent and no read; the server says passed = nothing sent; no answer or live = it goes", async () => {
    const live = story("live");
    let reads = 0;
    const reread = (cards: unknown[] | null | "throw" | "never") => async () => {
        reads += 1;
        if (cards === "throw") throw new Error("offline");
        if (cards === "never") return new Promise<never>(() => undefined);
        return cards;
    };

    const local = await guardPerilTap({card: live, now: UNTIL + 1, reread: reread([])});
    assert.deepEqual([local.go, local.reason, reads], [false, "window", 0]);
    const passedCard = await guardPerilTap({card: story("passed"), now: START, reread: reread([])});
    assert.deepEqual([passedCard.go, passedCard.reason, reads], [false, "passed", 0]);

    const says = await guardPerilTap({card: live, now: START + minutes(60), reread: reread([raw("passed")])});
    assert.deepEqual([says.go, says.reason, reads], [false, "passed", 1]);
    assert.equal((says.raw as {state: string}).state, "passed");

    const stillOn = await guardPerilTap({card: live, now: START + minutes(60), reread: reread([{variant: "friend", id: "x"}, raw("live")])});
    assert.deepEqual([stillOn.go, stillOn.reason], [true, "live"]);
    const notThere = await guardPerilTap({card: live, now: START + minutes(60), reread: reread([{...raw("passed"), id: "warning:other"}])});
    assert.deepEqual([notThere.go, notThere.reason], [true, "unverified"]);

    for (const answer of [null, "throw"] as const) {
        const failed = await guardPerilTap({card: live, now: START + minutes(60), reread: reread(answer)});
        assert.deepEqual([failed.go, failed.reason], [true, "unverified"]);
    }
    const slow = await guardPerilTap({card: live, now: START + minutes(60), reread: reread("never"), timeoutMs: 20});
    assert.deepEqual([slow.go, slow.reason], [true, "unverified"], "a lost connection never blocks the tap for more than 3 s");
    const none = await guardPerilTap({card: live, now: START + minutes(60), reread: null});
    assert.deepEqual([none.go, none.reason], [true, "unverified"]);
});

test("when to read again: a live minute, the end of its window, a quiet five minutes, nothing at all; and back into view", () => {
    const now = Date.parse("2026-12-21T11:00:00Z");
    assert.equal(perilNextCheckDelay([], now, null), null, "no peril cards in the last two days: stop");
    assert.equal(perilNextCheckDelay([raw("passed")], now, 20_000), 300_000, "only passed ones: every five minutes");
    assert.equal(perilNextCheckDelay([raw("live", {until_at: null})], now, null), 60_000, "a live danger: a minute");
    assert.equal(perilNextCheckDelay([raw("live", {until_at: null})], now, 30_000), 30_000, "or the server's pace");
    assert.equal(perilNextCheckDelay([raw("live")], now, null), 60_000, "its window ends later than that");
    const soon = new Date(now + 10_000).toISOString();
    assert.equal(perilNextCheckDelay([raw("live", {until_at: soon})], now, null), 11_000, "one second after its window ends");
    const gone = new Date(now - 60_000).toISOString();
    assert.equal(perilNextCheckDelay([raw("live", {until_at: gone})], now, null), 5_000, "never tighter than 5 s");
    assert.equal(perilNextCheckDelay([raw("passed"), raw("live", {until_at: soon})], now, null), 11_000);

    assert.equal(perilShouldReadOnReturn(null, now), true);
    assert.equal(perilShouldReadOnReturn(now - 1_000, now), false, "visible and focus fire together: one read");
    assert.equal(perilShouldReadOnReturn(now - 6_000, now), true);
});

test("a card asks the thread to read at once with an event", () => {
    const target = new EventTarget();
    let asked = 0;
    target.addEventListener(PERIL_REFRESH_EVENT, () => {
        asked += 1;
    });
    requestPerilRefresh(target);
    requestPerilRefresh(null);
    assert.equal(asked, 1);
    assert.equal(Object.keys(ARK_CARD_WORDS_EN.peril).length, 8);
});

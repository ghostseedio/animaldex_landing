import assert from "node:assert/strict";
import {readFileSync, readdirSync} from "node:fs";
import path from "node:path";
import test from "node:test";
import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import ArkStoryCardView, {storyIcon} from "@/components/ask-animaldex/ark-story-card";
import {arkCardHref} from "@/components/ask-animaldex/ark-card-block";
import {decodeArkCard} from "@/lib/ark-cards/decode";
import {perilIsQuiet, perilStatus} from "@/lib/ark-cards/peril";
import {companionWords} from "@/lib/companion-bond";
import type {ArkStoryCard} from "@/lib/ark-cards/types";

// PREDATOR-LIVE: the server now sends two kinds of predator warning. Urgent (the hunter's chance of coming is 25% or more): as before. Quiet: a
// calm "A predator is hunting nearby: Grey Heron. It may not come (about 1 in 12).", never pushed, tone neutral, its own label, title and lines.
// `peril.urgency` ("urgent" | "quiet"; absent = urgent) and `peril.attempt` (a whole percent or null) decode; nothing drawn locally for a quiet
// one looks alarming.

const CAP = "11111111-2222-4333-8444-555555555555";
const MSG = "8c7d2f0e-1a2b-4c3d-9e8f-0a1b2c3d4e5f";
const START = Date.parse("2026-12-21T10:30:19Z");
const minutes = (n: number) => n * 60_000;

function raw(urgency: "urgent" | "quiet" | undefined, peril: Record<string, unknown> = {}, state: "live" | "passed" = "live") {
    const quiet = urgency === "quiet";
    return {
        v: 1, id: `warning:${CAP}:peril-1`, variant: "warning", placement: "thread", seq: 1, state, tone: quiet ? "neutral" : state === "live" ? "alert" : "neutral",
        label: quiet ? "Heads up" : "Danger", title: quiet ? "A predator is hunting nearby" : "A predator is close",
        lines: [quiet ? "A predator is hunting nearby: Grey Heron. It may not come (about 1 in 12)." : "Help! I think a predator is near: Grey Heron. I'm going to hide."],
        animal: {capture_id: CAP, name: "Otter", kind: "eurasian-otter"}, message_id: MSG,
        actions: state === "live" ? [
            {type: "send_message", label: "Hide", text: "hide"},
            {type: "support", label: "You've got this", peril_k: 1},
            {type: "open_ark", label: "Guide it live", capture_id: CAP, guide: true},
            {type: "let_decide", label: "Let it decide"}
        ] : [],
        peril: {
            type: "predator", k: 1, decide_by: "2026-12-21T11:19:28Z", supported: false, outcome: null, started_at: "2026-12-21T10:30:19Z", until_at: "2026-12-21T12:14:41Z",
            ...(urgency ? {urgency} : {}), ...peril
        }
    };
}
const story = (urgency: "urgent" | "quiet" | undefined, peril: Record<string, unknown> = {}, state: "live" | "passed" = "live") => decodeArkCard(raw(urgency, peril, state)) as ArkStoryCard;
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const noop = () => undefined;

test("urgency decodes: only the word quiet makes it quiet; absent (an older server, a hazard card) or anything else is urgent", () => {
    assert.equal(story("quiet").peril?.urgency, "quiet");
    assert.equal(story("urgent").peril?.urgency, "urgent");
    assert.equal(story(undefined).peril?.urgency, "urgent");
    assert.equal(story(undefined, {urgency: "QUIET"}).peril?.urgency, "urgent");
    assert.equal(story(undefined, {urgency: 3}).peril?.urgency, "urgent");
    assert.equal(story(undefined, {type: "flood"}).peril?.urgency, "urgent");
    assert.equal(perilIsQuiet(story("quiet")), true);
    assert.equal(perilIsQuiet(story("urgent")), false);
    assert.equal(perilIsQuiet(story(undefined)), false);
    assert.equal(perilIsQuiet({variant: "friend", peril: {urgency: "quiet"}}), false, "only a warning can be quiet");
});

test("attempt decodes as a whole percent 0-100, else null", () => {
    assert.equal(story("quiet", {attempt: 8}).peril?.attempt, 8);
    assert.equal(story("quiet", {attempt: 0}).peril?.attempt, 0);
    assert.equal(story("urgent", {attempt: 100}).peril?.attempt, 100);
    assert.equal(story("quiet", {attempt: 8.4}).peril?.attempt, 8, "rounded to a whole percent");
    for (const bad of [null, -1, 101, 250, "8", Number.NaN, {}, true]) assert.equal(story("quiet", {attempt: bad}).peril?.attempt, null, `attempt ${String(bad)}`);
    assert.equal(story("quiet").peril?.attempt, null, "absent");
});

test("the status line: a quiet warning says what the hunter is doing; an urgent one is unchanged", () => {
    const quiet = story("quiet");
    assert.equal(perilStatus(quiet, START + 30_000, "en")?.text, "Right now");
    assert.equal(perilStatus(quiet, START + minutes(42), "en")?.text, "Hunting nearby · for 42 min");
    assert.equal(perilStatus(quiet, START + minutes(65), "en")?.text, "Hunting nearby · for 1 hr 5 min");
    assert.equal(perilStatus(quiet, START + minutes(65), "en")?.kind, "live");
    assert.equal(perilStatus(story("urgent"), START + minutes(42), "en")?.text, "Still close · for 42 min");
    assert.equal(perilStatus(story(undefined), START + minutes(42), "en")?.text, "Still close · for 42 min");
    // Once it is over the line is the same for both.
    const ended = Date.parse("2026-12-21T11:20:19Z");
    const passed = story("quiet", {ended_at: "2026-12-21T11:20:19Z", until_at: null}, "passed");
    assert.equal(perilStatus(passed, ended + minutes(12), "en")?.text, "Ended 12 min. ago");
});

test("the card: a quiet warning has a grey line and countdown, an eye shape, a plain guide button; an urgent one keeps the amber pulse, and its orange guide where that is the recommended one", () => {
    const handlers = {onSend: noop, onSupport: noop, onLetDecide: noop, arkHref: () => "/ark?focus=x&guide=1"};
    const view = (card: ArkStoryCard, now: number) => renderToStaticMarkup(createElement(ArkStoryCardView, {card, now, handlers}));
    // (The countdown reads the browser's own clock, so give it a window that is still ahead.)
    const ahead = {decide_by: new Date(Date.now() + minutes(30)).toISOString()};
    const quiet = view(story("quiet", ahead), START + minutes(10));
    assert.match(quiet, /data-urgency="quiet"/);
    assert.match(text(quiet), /Hunting nearby · for 10 min/);
    assert.match(text(quiet), /left to help/);
    assert.match(text(quiet), /Hide/);
    assert.match(text(quiet), /Guide Otter|Guide it live/);
    assert.equal(quiet.includes("#FFD27A"), false, "no amber line or dot");
    assert.equal(quiet.includes("#ff7a45"), false, "no orange guide button");
    assert.equal(quiet.includes("animate-pulse"), false, "nothing pulses");
    assert.match(quiet, /data-testid="ark-peril-status" data-kind="live" data-quiet=""/);
    const urgent = view(story("urgent", ahead), START + minutes(10));
    assert.match(urgent, /data-urgency="urgent"/);
    assert.match(urgent, /#FFD27A/);
    assert.equal(urgent.includes("#ff7a45"), false, "the guide is not the recommended one here: plain");
    const guideFirst = (card: ArkStoryCard): ArkStoryCard => ({...card, actions: card.actions.filter((action) => action.guide)});
    assert.match(view(guideFirst(story("urgent", ahead)), START + minutes(10)), /#ff7a45/);
    assert.equal(view(guideFirst(story("quiet", ahead)), START + minutes(10)).includes("#ff7a45"), false);
    assert.match(urgent, /animate-pulse/);
    assert.match(text(urgent), /Still close · for 10 min/);
    const older = view(guideFirst(story(undefined)), START + minutes(10));
    assert.match(older, /#ff7a45/, "no urgency from the server: drawn exactly as before");
    assert.match(older, /data-urgency="urgent"/);
});

test("the shape: a quiet warning is an eye (fear), never the claw-and-bang triangle; the others keep theirs", () => {
    assert.equal(storyIcon(story("quiet")), "fear");
    assert.equal(storyIcon(story("quiet", {}, "passed")), "fear");
    assert.equal(storyIcon(story("urgent")), "danger");
    assert.equal(storyIcon(story(undefined)), "danger");
    assert.equal(storyIcon(story(undefined, {type: "flood"})), "feared");
    assert.equal(storyIcon(story(undefined, {type: "food"})), "hunger");
});

test("the guide address: from a quiet warning it carries calm=1 so the Ark does not paint an escape; otherwise as before", () => {
    const guide = {type: "open_ark" as const, label: "Guide it live", captureId: CAP, orderId: null, token: null, text: null, animalId: "aaaaaaaa-0000-4000-8000-000000000001", url: null, guide: true};
    assert.equal(arkCardHref(guide, null), "/ark?focus=aaaaaaaa-0000-4000-8000-000000000001&guide=1");
    assert.equal(arkCardHref(guide, null, false), "/ark?focus=aaaaaaaa-0000-4000-8000-000000000001&guide=1");
    assert.equal(arkCardHref(guide, null, true), "/ark?focus=aaaaaaaa-0000-4000-8000-000000000001&guide=1&calm=1");
    assert.equal(arkCardHref({...guide, guide: false}, null, true), "/ark?focus=aaaaaaaa-0000-4000-8000-000000000001", "a plain open-the-Ark link is unchanged");
});

test("huntingNearby is worded in all 45 languages, keeps {time}, and differs from the urgent line", () => {
    const base = path.join(process.cwd(), "src/data/locales");
    const files = [["en", path.join(base, "en.json")], ["id", path.join(base, "id.json")]];
    for (const name of readdirSync(path.join(base, "ark"))) files.push([name.replace(/\.json$/, ""), path.join(base, "ark", name)]);
    assert.equal(files.length, 45);
    for (const [lang, file] of files) {
        const peril = companionWords(JSON.parse(readFileSync(file, "utf8")).companions).ark.cards.peril;
        assert.equal(typeof peril.huntingNearby, "string", lang);
        assert.ok(peril.huntingNearby.includes("{time}"), `${lang}: keeps {time}`);
        assert.notEqual(peril.huntingNearby, peril.stillClose, lang);
        assert.ok(peril.huntingNearby.includes(" · "), `${lang}: same "line · time" shape`);
    }
});

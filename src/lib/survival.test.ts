import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import React, {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {AppRouterContext} from "next/dist/shared/lib/app-router-context.shared-runtime";
import SurvivalPanel from "@/components/survival/survival-panel";
import {ARK_BUNDLE_LANGUAGES} from "@/lib/ark-languages";
import {fillPluralWords} from "@/lib/plural-words";
import {ZOO_WAIT_WORDS_EN} from "@/lib/zoo-wait";
import {decodeSurvivalCard, survivalBoarding, survivalDaysUntil, survivalStepsDone} from "@/lib/survival";
import {arkLiteFeedOf, arkLiteFeedWho} from "@/lib/ark-lite-feed";
import {survivalReplayEventId, survivalReplayHref} from "@/lib/survival-replay";
import {survivalWords} from "@/lib/survival-words";
import {getSupportContent} from "@/data/support-content";
import {getSupportArticleBySlugs} from "@/lib/support-articles";
import {proBenefitLines, proBenefitsWithUpkeepCharged} from "@/lib/credits-words";
import {WEB_STORE_PRO_BENEFITS} from "@/lib/web-store-catalog";
import {arkZooHome, decodeArkCapturePlace, withoutZooUpkeep} from "@/lib/ark-capture-place";

(globalThis as {React?: typeof React}).React = React;

const WILD = {
    place: "wild", asleep: false, wakes_at: null, boarding: {step: "aboard", typical_seconds: 120},
    earned: {today: 0.2, total: 3.4, per_day: 0.2, reason_none: null}, upkeep: null,
    survival: {level: "at_risk", chance_day: 0.93, days_lived: 6, days_left_about: 12, hearts: 2, hearts_max: 5},
    danger: {slug: "red-fox", name: "Red Fox", distance: "near"},
    improve: [{key: "trial", gain: "x"}, {key: "nonsense"}, {key: "heart"}, {key: "order"}, {key: "move"}],
    stats: {size: 10, speed: 50, dominance: 3, intelligence: 40, rarity: 1}, level: 4, plan: {text: "Hunt mice", acts: []},
    actions: {release_now: false, release_at: null, go_wild: false, go_home: true, revive: null}, death: null
};

test("a wild card decodes; unknown help keys are dropped and at most three kept", () => {
    const card = decodeSurvivalCard(WILD)!;
    assert.equal(card.place, "wild");
    assert.deepEqual(card.improve, ["trial", "heart", "order"]);
    assert.equal(card.survival!.hearts, 2);
    assert.equal(card.survival!.heartsMax, 5);
    assert.equal(card.danger!.near, true);
    assert.equal(survivalBoarding(card), false);
});

test("off (null) and junk are null: the page stays as it is", () => {
    for (const raw of [null, undefined, {}, [], {place: "moon"}, "x"]) assert.equal(decodeSurvivalCard(raw), null);
});

test("boarding and a death", () => {
    const boarding = decodeSurvivalCard({place: "boarding", boarding: {step: "waiting_model"}})!;
    assert.equal(survivalBoarding(boarding), true);
    assert.equal(survivalStepsDone(boarding.boarding!.step), 2);
    const gone = decodeSurvivalCard({place: "gone", actions: {revive: {credits: 10, free_hearts: 0}}, death: {cause: "eaten", by: "red-fox", replay_id: null}})!;
    assert.equal(gone.death!.by, "Red Fox");
    assert.equal(gone.revive!.credits, 10);
    assert.equal(survivalBoarding(gone), false);
});

test("days until release, and words in both site languages with no Power", () => {
    assert.equal(survivalDaysUntil(new Date(5 * 86_400_000).toISOString(), 0), 5);
    assert.equal(survivalDaysUntil(null, 0), null);
    const keys = (value: unknown, path = ""): string[] => value && typeof value === "object" ? Object.entries(value).flatMap(([k, v]) => keys(v, `${path}.${k}`)) : [path];
    assert.deepEqual(keys(survivalWords("id")), keys(survivalWords("en")));
    assert.doesNotMatch(JSON.stringify(survivalWords("en")), /power/i);
});

test("an eaten animal is replayed by the meal that ate it; other rows by themselves", () => {
    const rows = [
        {id: 7, kind: "meal", at: "2026-12-23T06:00:00Z", animal: {id: "fox"}, other: {id: "hen"}},
        {id: 8, kind: "eaten", at: "2026-12-23T06:00:30Z", animal: {id: "hen"}},
        {id: 9, kind: "starved", at: "2026-12-23T06:00:30Z", animal: {id: "cow"}}
    ];
    assert.equal(survivalReplayEventId(rows, "8"), "7");
    assert.equal(survivalReplayEventId(rows, "9"), "9");
    assert.equal(survivalReplayEventId(rows, "404"), "404");
    assert.equal(survivalReplayHref("101", "2026-12-23T06:00:00+07:00"), "/ark/moment/101?at=2026-12-23T06%3A00%3A00%2B07%3A00");
});

test("Ark Lite: the watched animal's own hunts, escapes and fights are picked out of the record", () => {
    const who = new Map<string, Set<string>>();
    arkLiteFeedWho([{id: 1, animal: {id: "fox"}, other: {id: "hen"}}, {id: 2, animal: {id: "cow"}}], who);
    const entry = (id: string) => ({id, at: "2026-12-23T06:00:00Z", slug: null, item: {} as never});
    assert.deepEqual(arkLiteFeedOf([entry("1"), entry("event:2"), entry("event:1")], who, "hen").map((line) => line.id), ["1", "event:1"]);
});

test("the moment's film is kept by event id only, and looked for soon at first, then seldom", async () => {
    const {deathFilm, filmLookAgain} = await import("@/lib/survival-moment");
    assert.deepEqual(deathFilm("https://x.supabase.co/", "101"), {
        video: "https://x.supabase.co/storage/v1/object/public/ark-moment-clips/deaths/v1/101.mp4",
        poster: "https://x.supabase.co/storage/v1/object/public/ark-moment-clips/deaths/v1/101.jpg"
    });
    assert.equal(deathFilm("https://x.supabase.co", "../secret"), null);
    assert.equal(deathFilm(null, "101"), null);
    assert.ok(filmLookAgain(0) < filmLookAgain(100));
});

test("a bite it survived is told as an escape, and a lost fight as the contest with its winner first", async () => {
    const {survivalFight, survivalReplayRows} = await import("@/lib/survival-replay");
    const at = "2026-12-23T06:00:00Z", a = {id: "a", name: "Hare"}, b = {id: "b", name: "Red Fox"};
    const one = (row: object) => survivalReplayRows([row], "5")[0] as {kind: string; animal: {id: string}; other: {id: string}};
    assert.equal(one({id: 5, kind: "wounded", at, animal: a, other: b}).kind, "escaped");
    assert.deepEqual([one({id: 5, kind: "injured", at, animal: a, other: b})].map((r) => [r.kind, r.animal.id, r.other.id])[0], ["contest", "b", "a"]);
    assert.equal(one({id: 5, kind: "scuffle", at, animal: a, other: b, payload: {fight: {winner: "a"}}}).animal.id, "a");
    assert.equal(one({id: 5, kind: "scuffle", at, animal: a, other: b}).kind, "scuffle");
    assert.equal(one({id: 5, kind: "eaten", at, animal: a, other: b}).kind, "eaten");
    assert.deepEqual(survivalFight([{id: 5, kind: "eaten", at, animal: a, other: b, payload: {fight: {}}}], "5"), {winner: "Red Fox", loser: "Hare", died: true});
    assert.deepEqual(survivalFight([{id: 5, kind: "injured", at, animal: a, other: b}], "5"), {winner: "Red Fox", loser: "Hare", died: false});
    assert.equal(survivalFight([{id: 5, kind: "eaten", at, animal: a, other: b}], "5"), null);
});

test("what happened: a save is said, by the Trials or by the order; a death says the level only when it could have helped", () => {
    const base = {place: "wild"};
    const event = {kind: "escaped", other: {name: "Red Fox"}, effect: "saved", replay_id: "9"};
    assert.equal(decodeSurvivalCard({...base, last_event: event})?.lastEvent?.saved, "trials");
    assert.equal(decodeSurvivalCard({...base, last_event: {...event, effect: "none", plan_effect: {effect: "saved", act: "hide"}}})?.lastEvent?.saved, "order");
    assert.equal(decodeSurvivalCard({...base, last_event: {...event, effect: "none", plan_effect: {effect: "saved", act: "fly"}}})?.lastEvent?.saved, null);
    assert.equal(decodeSurvivalCard({...base, last_event: {...event, kind: "danced"}})?.lastEvent, null);
    const dead = {place: "gone", death: {cause: "eaten", effect: "could_have_saved", needed_level: 12}};
    assert.equal(decodeSurvivalCard(dead)?.death?.neededLevel, 12);
    assert.equal(decodeSurvivalCard({...dead, death: {...dead.death, effect: "none"}})?.death?.neededLevel, null);
});

test("3.6: a pet's Home or Wild switch, and a cause the engine does not know", () => {
    assert.equal(decodeSurvivalCard(WILD)!.homeOrWild, null);
    const pet = decodeSurvivalCard({place: "home", home_or_wild: {now: "home", home_credits: 8, period_days: 30, blocked: null}})!;
    assert.deepEqual(pet.homeOrWild, {now: "home", homeCredits: 8, blocked: false});
    assert.equal(decodeSurvivalCard({place: "wild", home_or_wild: {now: "wild", home_credits: 0, blocked: "later"}})!.homeOrWild!.blocked, true);
    assert.equal(decodeSurvivalCard({place: "gone", death: {cause: "unknown"}})!.death!.cause, "unknown");
    assert.equal(decodeSurvivalCard({place: "gone", death: {cause: "wounds"}})!.death!.cause, "wounds");
});

test("3.6: with Survival on, Help drops the old heart rules; off, it keeps them; debates are in neither", () => {
    for (const locale of ["en", "id"]) {
        const off = getSupportContent(locale);
        const on = getSupportContent(locale, true);
        const text = (content: typeof on) => JSON.stringify([content.metaTitle, content.metaDescription, content.sections.flatMap((section) => section.items.map((item) => item.answer))]);
        assert.match(text(off), /heal|sembuh|pulih/i);
        assert.doesNotMatch(text(off), /debat/i);
        assert.doesNotMatch(text(on), /debat|healing an animal/i);
        assert.equal(on.sections.find((section) => section.id === "getting-started")!.items[0].slug, "how-does-surviving-work");
    }
    assert.ok(getSupportArticleBySlugs("getting-started", "how-does-surviving-work", "en", true));
    assert.equal(getSupportArticleBySlugs("getting-started", "how-does-surviving-work", "en"), null);
});

test("3.6: Pro's words once upkeep is charged, zoo upkeep gone with the economy, and an unknown cause on the life tag", () => {
    const lines = proBenefitsWithUpkeepCharged(proBenefitLines(WEB_STORE_PRO_BENEFITS, {}), "en");
    assert.doesNotMatch(JSON.stringify(lines), /upkeep|on the Ark free/i);
    assert.equal(lines.find((line) => line.key === "credits")!.title, "42 Credits every month");
    const place = withoutZooUpkeep(decodeArkCapturePlace({capture_id: "00000000-0000-4000-8000-000000000001", place: "zoo", area: "zoo", upkeep_credits: 8, upkeep_free_days: 7, pro: true}));
    assert.equal(place!.upkeepCredits, null);
    assert.equal(place!.pro, false);
    assert.equal(arkZooHome(place), "none");
});

test("\"Release now\" always says what it costs, also nothing; without the server's number there is no button", () => {
    const button = (actions: Record<string, unknown>) => {
        const card = decodeSurvivalCard({...WILD, place: "zoo", actions})!;
        const html = renderToStaticMarkup(createElement(AppRouterContext.Provider, {value: {} as never},
            createElement(SurvivalPanel, {card, captureId: "c1", animalId: "a1", name: "Luna", slug: "gray-wolf", locale: "en", variant: "card", economy: false, onChanged: () => undefined})));
        return /data-testid="survival-release"[^>]*>([^<]*)</.exec(html)?.[1] ?? null;
    };
    assert.deepEqual([12, 1, 0].map((release_credits) => button({release_now: true, release_credits})), ["Release now \u00b7 12 Credits", "Release now \u00b7 1 Credit", "Release now \u00b7 0 Credits"]);
    for (const release_credits of [undefined, null, -3, 2.5, "7"]) assert.equal(button({release_now: true, release_credits}), null, String(release_credits));
    assert.equal(button({release_now: false, release_credits: 12}), null);
    // Every language names the nothing too.
    for (const language of ["en", "id", ...ARK_BUNDLE_LANGUAGES]) {
        const file = `${["en", "id"].includes(language) ? "" : "ark/"}${language}.json`;
        const words = JSON.parse(readFileSync(`src/data/locales/${file}`, "utf8")).companions.ark.zooWait as typeof ZOO_WAIT_WORDS_EN;
        for (const credits of [0, 12]) assert.ok(fillPluralWords(words.now, {credits}, language).includes(new Intl.NumberFormat(language).format(credits)), `${language} ${credits}`);
    }
});

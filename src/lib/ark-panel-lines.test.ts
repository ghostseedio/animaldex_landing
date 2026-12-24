import assert from "node:assert/strict";
import {readdirSync, readFileSync} from "node:fs";
import path from "node:path";
import test from "node:test";
import React, {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {ArkFocusSyncChart, ArkFocusSyncSummary} from "@/components/ark/ark-focus-live-rhythm";
import {ArkSurvivalCard} from "@/components/ark/ark-survival-card";
import {decodeArkAroundMe, decodeArkOldAge, decodeArkSurvival, decodeRhythmSync, type ArkAroundBrood, type ArkRhythmSync} from "@/lib/ark-around-me";
import {ARK_FOCUS_SECTIONS, arkFocusSubtitle} from "@/lib/ark-focus";
import {
    arkAroundDayNow, arkBroodFamilyParts, arkBroodNextStep, arkBroodPanelLine, arkBroodStageHead, arkFamilyLine, arkFocusOwnerLine, arkFocusOwnerWho, arkOldAgeHabit,
    arkOldAgeHeadline, arkOldAgePercent, arkOldAgeRightNow, arkOldAgeShowsHabit, arkOldAgeStateHeadline, arkOldAgeStateTone, arkOldAgeTone, arkSyncGeometry, arkSyncHardLine, arkSyncHeadline, arkSyncLevelOnly, arkSyncNotEnough,
    arkSyncDisturbed, arkSyncTone, arkSyncWhy
} from "@/lib/ark-panel-lines";
import {ARK_DAY_MS} from "@/lib/ark-clock";
import {MATCH_WORDS_EN} from "@/lib/match-words";

// IOS-PANEL on the web (2026-12-21): the maths and words of iOS's ArkSurvivalOldAgeTests, ArkRhythmSyncTests and the brood / owner-line changes.

(globalThis as {React?: typeof React}).React = React;

const W = MATCH_WORDS_EN;
const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8");

// -- The chance of reaching old age (iOS ArkSurvivalOldAgeTests) ------------------------------------------------------------

const TEXT = {title: "t", now: "n", button: "Do a Trial \u00b7 29% safer", ask: "Let's do a Trial together."};

test("the old-age block is read, an older server has none, a risk under 1 in 2000 is null and nothing under 1 in 2 is believed", () => {
    const old = {now: 0.2071, habit: 0.7601, risk_one_in: 167, trial_one_in: 238, reach_names: ["Saltwater Crocodile", "American Crocodile", "Python"]};
    const withOld = decodeArkSurvival({now: 0.994, with_trial: 0.996, text: TEXT, old_age: old});
    assert.equal(withOld?.oldAge?.now, 0.2071);
    assert.equal(withOld?.oldAge?.habit, 0.7601);
    assert.equal(withOld?.oldAge?.riskOneIn, 167);
    assert.deepEqual(withOld?.oldAge?.reachNames, ["Saltwater Crocodile", "American Crocodile"]);
    assert.equal(decodeArkSurvival({now: 0.994, text: TEXT})?.oldAge ?? null, null, "an older server: the old card");
    const quiet = decodeArkOldAge({now: 1, habit: 1, risk_one_in: null, trial_one_in: 1, reach_names: []});
    assert.deepEqual([quiet?.riskOneIn, quiet?.trialOneIn, quiet?.reachNames], [null, null, []]);
    // SURVIVAL-ALL: someone else's animal has the chance with no habit and no risk; the other two states carry no number; nothing without a state.
    assert.deepEqual(decodeArkOldAge({now: 0.5, remaining_ark_days: 900, reach_names: ["Hawk"], reaching: 1}), {state: "chance", now: 0.5, habit: null, riskOneIn: null, trialOneIn: null, reachNames: ["Hawk"]});
    assert.deepEqual(decodeArkOldAge({borrowed: true, reach_names: [], risk_one_in: 80}), {state: "borrowed", now: null, habit: null, riskOneIn: 80, trialOneIn: null, reachNames: []});
    assert.equal(decodeArkOldAge({unknown: true})?.state, "unknown");
    assert.equal(decodeArkOldAge({reach_names: []}), null);
    assert.equal(withOld?.oldAge?.state, "chance");
});

test("a chance is never 0 or 100 for what is not certain, never '99.5% vs 99.6%', and a line starts with a capital", () => {
    assert.equal(arkOldAgePercent(0.002, W, "en"), "under 1%");
    assert.equal(arkOldAgePercent(0.207, W, "en"), "around 21%");
    assert.equal(arkOldAgePercent(0.999, W, "en"), "over 99%");
    assert.equal(arkOldAgePercent(0.995, W, "en"), "over 99%");
    assert.equal(arkOldAgePercent(0.996, W, "en"), "over 99%");
    assert.equal(arkOldAgePercent(0.5, W, "en"), "around 50%");
    assert.equal(arkOldAgeHeadline(0.35, W, "en"), "Around 35%");
    assert.equal(arkOldAgeHabit(0.41, W, "en"), "Keep doing Trials: around 41%");
    assert.equal(arkOldAgePercent(0.207, W, "ar").includes("21") || /[\u0660-\u0669]/.test(arkOldAgePercent(0.207, W, "ar")), true, "the reader's digits");
});

test("Right now names who can reach it and the risk; none that can: the quiet line; the habit shows only where it makes a whole point", () => {
    assert.equal(arkOldAgeRightNow([], 167, W, "en"), W.oldAgeNobody);
    assert.equal(arkOldAgeRightNow(["Saltwater Crocodile"], 167, W, "en"), "Right now: Saltwater Crocodile can reach it \u00b7 risk 1 in 167");
    assert.equal(arkOldAgeRightNow(["Saltwater Crocodile", "American Crocodile"], null, W, "en"), "Right now: Saltwater Crocodile and American Crocodile can reach it");
    assert.equal(arkOldAgeShowsHabit({now: 0.2, habit: 0.205}), false);
    assert.equal(arkOldAgeShowsHabit({now: 0.2, habit: 0.22}), true);
    assert.equal(arkOldAgeShowsHabit({now: 0.2, habit: null}), false, "someone else's animal: no habit");
    assert.equal(arkOldAgeShowsHabit({now: null, habit: null}), false);
    assert.equal(arkOldAgeStateHeadline({state: "borrowed", now: null}, W, "en"), "Living on borrowed time");
    assert.equal(arkOldAgeStateHeadline({state: "unknown", now: null}, W, "en"), "Lifespan not on record yet");
    assert.equal(arkOldAgeStateHeadline({state: "chance", now: 0.35}, W, "en"), "Around 35%");
    assert.deepEqual([arkOldAgeStateTone({state: "borrowed", now: null}), arkOldAgeStateTone({state: "unknown", now: null}), arkOldAgeStateTone({state: "chance", now: 0.7})], ["caution", "quiet", "good"]);
    assert.deepEqual([arkOldAgeTone(0.7), arkOldAgeTone(0.45), arkOldAgeTone(0.1)], ["good", "caution", "bad"]);
});

test("the card says the chance of reaching old age first, then the Trials habit, who can reach it, the button and the small print; with no old_age only the button is drawn", () => {
    const survival = decodeArkSurvival({now: 0.994, with_trial: 0.996, reaching: 1, text: {...TEXT, with_trial: "About 99.6% with a Trial today", reach: "Saltwater Crocodile can reach it"}, old_age: {now: 0.2071, habit: 0.7601, risk_one_in: 167, reach_names: ["Saltwater Crocodile"]}});
    assert.ok(survival);
    const html = renderToStaticMarkup(createElement(ArkSurvivalCard, {survival, onTrial: () => undefined, words: W, locale: "en"}));
    for (const line of ["Chance of reaching old age", "Around 21%", "Keep doing Trials: around 76%", "Right now: Saltwater Crocodile can reach it \u00b7 risk 1 in 167", "Do a Trial \u00b7 29% safer", "A guide, not a promise."]) assert.ok(html.includes(line), line);
    assert.match(html, /data-view="old-age"/);
    assert.match(html, /data-tone="bad"/, "21% is red");
    assert.doesNotMatch(html, /About 99|ark-survival-with-trial|ark-survival-cut/, "never the next day's 99.4% beside it");
    const order = ["ark-survival-now", "ark-survival-habit", "ark-survival-reach", "ark-survival-trial", "ark-survival-how"].map((id) => html.indexOf(`data-testid="${id}"`));
    assert.deepEqual([...order].sort((a, b) => a - b), order);
    const flat = renderToStaticMarkup(createElement(ArkSurvivalCard, {survival: {...survival, oldAge: {state: "chance", now: 0.9, habit: 0.9, riskOneIn: null, trialOneIn: null, reachNames: []}}, onTrial: null, words: W, locale: "en"}));
    assert.doesNotMatch(flat, /ark-survival-habit/);
    assert.match(flat, /Right now: no hunter can reach it/);
    assert.match(flat, /data-tone="good"/);
    const older = renderToStaticMarkup(createElement(ArkSurvivalCard, {survival: {...survival, oldAge: null}, onTrial: null, words: W, locale: "en"}));
    assert.match(older, /data-view="trial-only"/);
    assert.doesNotMatch(older, /About 99\.6|ark-survival-with-trial|next Ark day/, "the next Ark day's lines are gone");
});

test("the focus panel draws the survival card once: at the top, and the Right now block does not carry it (iOS showsSurvival false)", () => {
    assert.equal(ARK_FOCUS_SECTIONS[0], "survival");
    const sections = read("src/components/ark/ark-focus-sections.tsx");
    // (RightNowOwn gives ArkRightNow no captureId, so its survival block, which the drawer's Right now has, is not drawn there.)
    const rightNowOwn = sections.slice(sections.indexOf("function RightNowOwn"), sections.indexOf("function conditionWord"));
    assert.doesNotMatch(rightNowOwn, /captureId=\{/);
    assert.equal((sections.match(/<ArkSurvivalSection/g) ?? []).length, 1);
});

// -- In sync with its kind's rhythm (iOS ArkRhythmSyncTests) --------------------------------------------------------------------

const syncRaw = (over: Record<string, unknown> = {}) => ({
    levels: Array(48).fill(1), ideal: Array(48).fill(3), off: [], counts: {}, awake_slots: 48, score: 0.75, ...over
});

test("the sync block is read only when it fits the day, levels are held to 1-9, and a score of null is asleep all day", () => {
    const read = decodeRhythmSync(syncRaw({off: [3, 4], counts: {escape: 2, alarm: 1, warn: 4, strike: 1}}), 48);
    assert.equal(read?.score, 0.75);
    assert.deepEqual(read?.off, [3, 4]);
    assert.deepEqual([read?.escapes, read?.warned, read?.strikes, read?.alarms], [2, 4, 1, 1]);
    const wild = decodeRhythmSync(syncRaw({levels: Array.from({length: 48}, (_, i) => (i === 0 ? 42 : 0))}), 48);
    assert.equal(Math.min(...(wild?.levels ?? [0])), 1);
    assert.equal(Math.max(...(wild?.levels ?? [0])), 9);
    assert.equal(decodeRhythmSync(syncRaw({ideal: [1, 2, 3]}), 48), null, "a series of the wrong length is no sync block");
    assert.equal(decodeRhythmSync(null, 48), null);
    assert.equal(decodeRhythmSync(syncRaw({score: null}), 48)?.score, null);
    assert.deepEqual(decodeRhythmSync(syncRaw({off: [1, 1, 99, -1, 2.4]}), 48)?.off, [1, 2], "inside the day, once each");
    // It rides on the read's rhythm, and an older server's rhythm has none.
    const points = Array(48).fill(0.3);
    const rhythm = (sync?: unknown) => decodeArkAroundMe({ok: true, as_of: "2026-12-20T05:00:00Z", rhythm: {from: "2026-12-19T05:00:00Z", to: "2026-12-20T05:00:00Z", points, asleep: Array(48).fill(0), marks: [], awake_share: 1, ...(sync ? {sync} : {})}})?.rhythm;
    assert.equal(rhythm(syncRaw())?.sync?.score, 0.75);
    assert.equal(rhythm()?.sync, null);
});

test("why names the interruptions and a calm day says so; the headline carries the card's level for its own animal", () => {
    const calm = decodeRhythmSync(syncRaw({score: 1}), 48) as ArkRhythmSync;
    assert.equal(arkSyncWhy(calm, W, "en"), W.syncCalm);
    const busy = decodeRhythmSync(syncRaw({off: [1], counts: {escape: 2, alarm: 3, strike: 1}}), 48) as ArkRhythmSync;
    assert.equal(arkSyncWhy(busy, W, "en"), "Off its rhythm: Escapes: 2 \u00b7 Alarms: 3 \u00b7 Strikes: 1");
    const friends = decodeRhythmSync(syncRaw({off: [1], counts: {warn: 4}}), 48) as ArkRhythmSync;
    assert.equal(arkSyncWhy(friends, W, "en"), "Off its rhythm: Warned by friends: 4");
    assert.equal(arkSyncHeadline(0.64, 16, W, "en"), "Level 16 \u00b7 in sync 64%");
    assert.equal(arkSyncHeadline(0.64, null, W, "en"), "In sync 64%");
    assert.deepEqual([arkSyncTone(0.95), arkSyncTone(0.8), arkSyncTone(0.4), arkSyncTone(null)], ["good", "caution", "bad", "none"]);
});

test("the sync chart holds each half hour at its level on the 1-9 scale and marks the ones that broke the rhythm", () => {
    const levels = Array(48).fill(1);
    levels[10] = 9;
    levels[20] = 8;
    const sync = decodeRhythmSync(syncRaw({levels, off: [20]}), 48) as ArkRhythmSync;
    const geometry = arkSyncGeometry(sync, Array(48).fill(0).map((_, i) => (i < 12 ? 1 : 0)), 300, 120);
    assert.ok(geometry);
    assert.equal(geometry.sleep.length, 12);
    assert.equal(geometry.off.length, 1);
    assert.equal(geometry.off[0].index, 20);
    const nine = geometry.scale.find((line) => line.level === 9);
    const one = geometry.scale.find((line) => line.level === 1);
    assert.ok(nine && one && nine.y < one.y, "9 is above 1");
    assert.equal(nine.y, 8);
    assert.equal(one.y, 112);
    assert.equal((geometry.levels.match(/M/g) ?? []).length, 1, "one stroke, stepped");
    assert.equal(arkSyncGeometry(sync, [], 20, 120), null, "no room, no chart");
    const html = renderToStaticMarkup(createElement(ArkFocusSyncChart, {rhythm: {from: 0, to: 1, points: Array(48).fill(0.3), asleep: [], marks: [], awakeShare: 1, sync}, sync, words: W, locale: "en"}));
    for (const text of ["24 h ago", "Its kind's rhythm", "Its last 24 hours", "Off its rhythm"]) assert.ok(html.includes(text.replace("'", "&#x27;")), text);
    assert.equal((html.match(/data-testid="ark-focus-sync-off"/g) ?? []).length, 1);
});

test("the summary says level and share in sync, why, and the Trial tip for its owner only; asleep all day scores nothing", () => {
    const busy = decodeRhythmSync(syncRaw({off: [1], score: 0.64, counts: {alarm: 3}}), 48) as ArkRhythmSync;
    const own = renderToStaticMarkup(createElement(ArkFocusSyncSummary, {sync: busy, level: 16, isMine: true, words: W, locale: "en"}));
    assert.ok(own.includes("Level 16 \u00b7 in sync 64%"));
    assert.ok(own.includes("Off its rhythm: Alarms: 3"));
    assert.ok(own.includes(W.syncTrialHelps));
    const other = renderToStaticMarkup(createElement(ArkFocusSyncSummary, {sync: busy, level: null, isMine: false, words: W, locale: "en"}));
    assert.ok(other.includes("In sync 64%"));
    assert.doesNotMatch(other, /ark-focus-in-sync-tip/);
    const calm = renderToStaticMarkup(createElement(ArkFocusSyncSummary, {sync: decodeRhythmSync(syncRaw({score: 1}), 48) as ArkRhythmSync, level: 3, isMine: true, words: W, locale: "en"}));
    assert.doesNotMatch(calm, /ark-focus-in-sync-tip/, "nothing broke it: no tip");
    const asleep = renderToStaticMarkup(createElement(ArkFocusSyncSummary, {sync: decodeRhythmSync(syncRaw({score: null}), 48) as ArkRhythmSync, level: 3, isMine: true, words: W, locale: "en"}));
    assert.ok(asleep.includes(W.focusAsleepAllDay));
    assert.doesNotMatch(asleep, /ark-focus-in-sync-score/);
});

// -- RHYTHM-HONEST (iOS ArkRhythmSyncTests: tooLittleRecordedHasNoPercentAndNoCalmDay, fightsInjuriesAndPerilsAreOffItsRhythmAndNamed) ------------------

test("RHYTHM-HONEST: too little recorded has no percent and no calm-day line; asleep all day is its own reason; an older server reads as before", () => {
    const none = decodeRhythmSync(syncRaw({score: null, reason: "not_enough", recorded_slots: 0}), 48) as ArkRhythmSync;
    assert.equal(none.score, null);
    assert.equal(none.reason, "not_enough");
    assert.equal(none.recordedSlots, 0);
    assert.equal(arkSyncNotEnough(none), true);
    assert.equal(arkSyncWhy(none, W, "en"), null, "no record at all: no calm-day line either");
    const asleep = decodeRhythmSync(syncRaw({score: null, reason: "asleep"}), 48) as ArkRhythmSync;
    assert.deepEqual([asleep.reason, arkSyncNotEnough(asleep)], ["asleep", false]);
    assert.equal(decodeRhythmSync(syncRaw({score: null}), 48)?.reason, null, "an older server sends no reason");
    assert.equal(decodeRhythmSync(syncRaw({score: null, reason: "nonsense"}), 48)?.reason, null);
    assert.equal(arkSyncLevelOnly(11, W, "en"), "Level 11");
    // The summary: the Level without a percent, the words for it, nothing that says in sync.
    const html = renderToStaticMarkup(createElement(ArkFocusSyncSummary, {sync: none, level: 11, isMine: true, words: W, locale: "en"}));
    assert.ok(html.includes("Level 11"));
    assert.ok(html.includes(W.syncNotEnough));
    assert.doesNotMatch(html, /in sync \d|A calm day|ark-focus-in-sync-score|ark-focus-in-sync-tip|ark-focus-in-sync-why/);
    // Not the owner's own animal, no level: only the words.
    const other = renderToStaticMarkup(createElement(ArkFocusSyncSummary, {sync: none, level: null, isMine: false, words: W, locale: "en"}));
    assert.ok(other.includes(W.syncNotEnough));
    assert.doesNotMatch(other, /ark-focus-in-sync-level/);
});

test("RHYTHM-HONEST: the owner's iguana: a fight with a Russian Tortoise and an injury are off its rhythm, named, and never 'a calm day'", () => {
    const hard = [
        {what: "fight", count: 1, species_profile_id: "7c55f6e4-375a-4852-b2ca-fbb5ba50ee9c", name: "Russian Tortoise"},
        {what: "hurt", count: 1},
        {what: "hunted", count: 2, name: "Red Fox"},
        {what: "flood", count: 1},
        {what: "hunger", count: 1},
        {what: "lost_contest", count: 1},
        {what: "mystery", count: 1},
        {count: 3},
        "junk"
    ];
    const day = decodeRhythmSync(syncRaw({off: [3], score: null, reason: "not_enough", recorded_slots: 1, hard}), 48) as ArkRhythmSync;
    assert.equal(day.hard.length, 7);
    assert.deepEqual(day.hard[0], {what: "fight", count: 1, name: "Russian Tortoise"});
    assert.equal(day.hard[1].name, null);
    assert.equal(day.hard[2].count, 2);
    const line = arkSyncWhy(day, W, "en") as string;
    assert.ok(line.startsWith("Off its rhythm: Got into a fight with the Russian Tortoise \u00b7 Was injured \u00b7 Was hunted by the Red Fox \u00d72"));
    for (const part of [W.syncFlood, W.syncHunger, W.syncLostContest]) assert.ok(line.includes(part), part);
    assert.ok(!line.includes(W.syncCalm));
    // Unnamed: the plain words; a word this build does not know is left out.
    assert.equal(arkSyncHardLine({what: "fight", count: 1, name: null}, W, "en"), W.syncFight);
    assert.equal(arkSyncHardLine({what: "hunted", count: 1, name: null}, W, "en"), W.syncHunted);
    assert.equal(arkSyncHardLine({what: "mystery", count: 1, name: null}, W, "en"), null);
    const odd = decodeRhythmSync(syncRaw({off: [3], score: null, reason: "not_enough", hard: [{what: "mystery", count: 1}]}), 48) as ArkRhythmSync;
    assert.equal(arkSyncWhy(odd, W, "en"), null, "an off day with nothing sayable has no line, never a calm day");
    // With record enough the same fight is in the score and its why line; a calm day is said only then.
    const scored = decodeRhythmSync(syncRaw({off: [3], score: 0.96, hard: [hard[0]]}), 48) as ArkRhythmSync;
    assert.equal(arkSyncWhy(scored, W, "en"), "Off its rhythm: Got into a fight with the Russian Tortoise");
    // The summary says it, with the Level and without a percent; the Trial tip is its owner's.
    const html = renderToStaticMarkup(createElement(ArkFocusSyncSummary, {sync: day, level: 11, isMine: true, words: W, locale: "en"}));
    assert.ok(html.includes("Level 11") && html.includes(W.syncNotEnough) && html.includes("Got into a fight with the Russian Tortoise"));
    assert.ok(html.includes(W.syncTrialHelps));
    assert.doesNotMatch(html, /A calm day|ark-focus-in-sync-score/);
    const theirs = renderToStaticMarkup(createElement(ArkFocusSyncSummary, {sync: day, level: null, isMine: false, words: W, locale: "en"}));
    assert.doesNotMatch(theirs, /ark-focus-in-sync-tip/);
});

test("RHYTHM-HONEST: the words exist in all 45 languages with their placeholders", () => {
    const keys = ["syncNotEnough", "syncLevelOnly", "syncFightWith", "syncFight", "syncHurt", "syncHuntedBy", "syncHunted", "syncFlood", "syncHunger", "syncLostContest"] as const;
    const files = ["en", "id", ...readdirSync(path.join(process.cwd(), "src/data/locales/ark")).map((name) => name.replace(/\.json$/, ""))];
    assert.equal(files.length, 45);
    for (const lang of files) {
        const file = lang === "en" || lang === "id" ? `src/data/locales/${lang}.json` : `src/data/locales/ark/${lang}.json`;
        const match = (JSON.parse(read(file)) as {companions: {ark: {match: Record<string, string>}}}).companions.ark.match;
        for (const key of keys) {
            assert.ok(typeof match[key] === "string" && match[key].length > 0, `${lang}.${key}`);
            assert.deepEqual((match[key].match(/\{\w+\}/g) ?? []).sort(), (W[key].match(/\{\w+\}/g) ?? []).sort(), `${lang}.${key} placeholders`);
        }
    }
});

test("PARITY-GAPS: iOS's brood counts and family pieces exist in all 45 languages with their placeholders, from the iOS catalog", () => {
    const keys = [
        "broodEggsAll", "broodYoungAll", "broodEggsLeft", "broodYoungLeft", "broodCarried", "broodTakenBy", "broodDidNotSurvive", "broodDidNotSettle", "broodIndependent",
        "broodNestFailed", "broodFailed", "broodParentLost", "familyGrand", "familyLater", "familyLiving", "familyNoYoung"
    ] as const;
    const files = ["en", "id", ...readdirSync(path.join(process.cwd(), "src/data/locales/ark")).map((name) => name.replace(/\.json$/, ""))];
    assert.equal(files.length, 45);
    for (const lang of files) {
        const file = lang === "en" || lang === "id" ? `src/data/locales/${lang}.json` : `src/data/locales/ark/${lang}.json`;
        const match = (JSON.parse(read(file)) as {companions: {ark: {match: Record<string, string>}}}).companions.ark.match;
        for (const key of keys) {
            assert.ok(typeof match[key] === "string" && match[key].length > 0, `${lang}.${key}`);
            assert.deepEqual((match[key].match(/\{\w+\}/g) ?? []).sort(), (W[key].match(/\{\w+\}/g) ?? []).sort(), `${lang}.${key} placeholders`);
        }
    }
    // German says it as iOS does ("Eier: 9"), not the web card's old plural.
    const de = (JSON.parse(read("src/data/locales/ark/de.json")) as {companions: {ark: {match: Record<string, string>}}}).companions.ark.match;
    assert.equal(de.broodEggsAll, "Eier: {count}");
    assert.equal(de.familyGrand, "Enkel: {count}");
});

test("PARITY-GAPS: the Ark page's card draws the panel's own brood, family and rhythm, not its older lines", () => {
    const card = read("src/app/[locale]/(composited)/ark/ark-animal-card.tsx");
    assert.match(card, /<ArkCardBrood animalId=\{animal\.id\} locale=\{locale\} \/>/);
    assert.match(card, /<ArkCardRhythm animalId=\{animal\.id\}/);
    assert.match(card, /<ArkCardFamily key="family"/);
    assert.doesNotMatch(card, /arkLineageLine/);
    assert.match(read("src/app/[locale]/(composited)/ark/ark-card-brood.tsx"), /<FocusBroodSection broods=\{read\.broods\} arkDay=\{arkAroundDayNow\(read\)\}/);
    assert.match(read("src/app/[locale]/(composited)/ark/ark-card-family.tsx"), /arkFamilyLine\(read\?\.broods \?\? \[\], life\?\.lineage \?\? null/);
    const rhythm = read("src/app/[locale]/(composited)/ark/ark-card-rhythm.tsx");
    assert.match(rhythm, /<ArkFocusSyncSection live=\{live\} sync=\{sync\}/);
    assert.match(rhythm, /if \(!live \|\| !sync\) return <ArkItsDay/);
});

test("'Its day' is the rhythm chart's now for a kind with a cycle: it is not drawn twice, and the kind's sample-day lines go with it", () => {
    const sections = read("src/components/ark/ark-focus-sections.tsx");
    assert.match(sections, /case "day":[\s\S]*?read\?\.rhythm\?\.sync \? null : <ArkAroundPanel/);
    const rhythm = sections.slice(sections.indexOf("function Rhythm("), sections.indexOf("// -- Guide (GUIDE-MERGE)"));
    assert.match(rhythm, /if \(live && sync\) \{\n        return <ArkFocusSyncSection live=\{live\} sync=\{sync\}/);
    // The same block is the web card's "Its day" where the server has the cycle (PARITY-GAPS), and holds the summary and the chart.
    assert.match(read("src/components/ark/ark-focus-live-rhythm.tsx"), /export function ArkFocusSyncSection[\s\S]*?<ArkFocusSyncSummary[\s\S]*?<ArkFocusSyncChart/);
    // The tempo, the kept-well bars, "a Trial brings it back" and the note come after that return: only for kinds with no cycle.
    assert.ok(rhythm.indexOf("tempoWords") > rhythm.indexOf("if (live && sync)"));
});

// -- Eggs, pregnancy and broods (iOS ArkFocusBrood.stageHead / nextStep / line) ----------------------------------------------------

const brood = (over: Partial<ArkAroundBrood> = {}): ArkAroundBrood => ({
    id: "b0", stage: "egg", outcome: null, start: 4, count: 4, stageCount: 4, recruited: null, laidArkDay: 100, nextArkDay: 101, care: "nest", taxonClass: "Aves", losses: [], ...over
});
const AT = 100.5;
const head = (b: ArkAroundBrood, timed: boolean, arkDay: number | null = AT) => arkBroodStageHead(b, {arkDay, timed, words: W, locale: "en"});
// 3 hours is 3 / 24 of a real day; an Ark day is 14/365 of one.
const hours = (n: number) => (n * 3_600_000) / ARK_DAY_MS;

test("a live brood says its stage, with the time to the next step when asked", () => {
    assert.equal(head(brood({stage: "carried", nextArkDay: AT + hours(3)}), true), "Pregnant \u00b7 due in about 3 hours");
    assert.equal(head(brood({stage: "carried", nextArkDay: AT + hours(3)}), false), "Pregnant");
    assert.equal(head(brood({stage: "carried", nextArkDay: null}), true), "Pregnant");
    assert.equal(head(brood({laidArkDay: AT + hours(48)}), true), "Carrying eggs \u00b7 laying in about 2 days");
    assert.equal(head(brood({laidArkDay: AT + hours(48)}), false), "Carrying eggs");
    assert.equal(head(brood({count: 4}), true), "Eggs in the nest: 4");
    assert.equal(head(brood({stage: "young", count: 3}), true), "Chicks in the nest: 3");
    // Not a nest, or not a bird: iOS's count words ("Eggs: 9", "Young: 2"), never the web card's older "9 eggs" / "2 young" (PARITY-GAPS).
    assert.equal(head(brood({care: "follow", count: 9}), true), "Eggs: 9");
    assert.equal(head(brood({stage: "young", taxonClass: "Mammalia", count: 2}), true), "Young: 2");
    assert.equal(head(brood({stage: "young", care: "follow", count: 2}), true), "Young: 2");
    assert.equal(head(brood({stage: "young", taxonClass: null, count: 2}), true), "Young: 2", "an older server: young");
    assert.equal(head(brood({care: null, count: 1}), true), "Eggs: 1", "one egg is still 'Eggs: 1', as iOS says it");
    assert.equal(head(brood({outcome: "independent"}), true), null, "once it has ended there is no stage to say");
});

test("under a live brood: hatching, or when they are on their own; nothing for eggs not yet laid or a brood that ended", () => {
    const next = (b: ArkAroundBrood) => arkBroodNextStep(b, {arkDay: AT, words: W, locale: "en"});
    assert.equal(next(brood({nextArkDay: AT + hours(5)})), "Hatching in about 5 hours");
    assert.equal(next(brood({stage: "young", nextArkDay: AT + hours(72)})), "On their own in about 3 days");
    assert.equal(next(brood({laidArkDay: AT + hours(5)})), null);
    assert.equal(next(brood({stage: "carried"})), null);
    assert.equal(next(brood({outcome: "failed"})), null);
    assert.equal(next(brood({nextArkDay: null})), null);
});

test("the panel's brood row: the stage leads, the next step opens the notes, then what became of the others; an ended brood is the card's own line", () => {
    const line = arkBroodPanelLine(
        brood({nextArkDay: AT + hours(5), losses: [{cause: "taken", count: 2, stage: "egg", arkDay: 100.2, hunter: "Grey Heron"}]}),
        {arkDay: AT, words: W, locale: "en"}
    );
    assert.equal(line.head, "Eggs in the nest: 4");
    assert.deepEqual(line.notes, ["Hatching in about 5 hours", "Taken by Grey Heron: 2"]);
    const ended = arkBroodPanelLine(brood({outcome: "independent", stage: "young", count: 0, recruited: 3, stageCount: 4, start: 4}), {arkDay: AT, words: W, locale: "en"});
    assert.equal(ended.head, "Young: 4 \u00b7 3 left");
    assert.deepEqual(ended.notes, ["Now on their own: 3"]);
});

test("an ended brood says what it was and what became of it in iOS's words (ArkFocusBrood.line)", () => {
    const options = {arkDay: AT, words: W, locale: "en"};
    assert.equal(arkBroodPanelLine(brood({stage: "carried", outcome: "closed", start: 3, count: 3}), options).head, "Carrying young: 3");
    const nest = arkBroodPanelLine(brood({outcome: "failed", count: 0, start: 9, stageCount: 9, losses: [{cause: "taken", count: 9, stage: "egg", arkDay: 100.1, hunter: "Red Fox"}]}), options);
    assert.equal(nest.head, "Eggs: 9 \u00b7 0 left");
    assert.deepEqual(nest.notes, ["The nest failed", "Taken by Red Fox: 9"]);
    const young = arkBroodPanelLine(brood({stage: "young", outcome: "failed", count: 0, start: 4, stageCount: 4, losses: [{cause: "did_not_survive", count: 1, stage: "young", arkDay: 100.1, hunter: null}, {cause: "unsettled", count: 2, stage: "young", arkDay: 100.2, hunter: null}]}), options);
    assert.equal(young.head, "Young: 4 \u00b7 0 left");
    assert.deepEqual(young.notes, ["The brood did not survive", "Did not survive: 1", "Did not settle: 2"]);
    assert.deepEqual(arkBroodPanelLine(brood({outcome: "parent_lost"}), options).notes, ["Lost with its parent"]);
    // The same hunter's takes are one note; at most three notes, the first the ones now on their own.
    const many = arkBroodPanelLine(brood({stage: "young", outcome: "independent", count: 0, recruited: 2, start: 5, stageCount: 5, losses: [
        {cause: "taken", count: 1, stage: "young", arkDay: 100.1, hunter: "Red Fox"}, {cause: "taken", count: 1, stage: "young", arkDay: 100.2, hunter: "Red Fox"},
        {cause: "taken", count: 1, stage: "young", arkDay: 100.3, hunter: "Grey Heron"}, {cause: "did_not_survive", count: 1, stage: "young", arkDay: 100.4, hunter: null}
    ]}), options);
    assert.deepEqual(many.notes, ["Now on their own: 2", "Taken by Red Fox: 2", "Taken by Grey Heron: 1"]);
    assert.equal(arkBroodPanelLine(brood({stage: "young", outcome: "independent", count: 0, recruited: 5, start: 5, stageCount: 5}), options).head, "Young: 5");
});

test("'Its family' says the live broods first, without the time; the Ark day now is worked on from the read's", () => {
    const parts = arkBroodFamilyParts([brood({count: 4}), brood({stage: "carried", nextArkDay: AT + hours(3)}), brood({outcome: "failed"})], {arkDay: AT, words: W, locale: "en"});
    assert.deepEqual(parts, ["Eggs in the nest: 4", "Pregnant"]);
    assert.equal(arkAroundDayNow({arkDay: null, asOf: 0}, 10), null);
    assert.equal(arkAroundDayNow({arkDay: 100, asOf: 1_000}, 1_000 + ARK_DAY_MS * 2), 102);
    assert.equal(arkAroundDayNow({arkDay: 100, asOf: 5_000}, 1_000), 100, "never backwards");
});

test("'Its family' is one line of separate pieces, as iOS says them: the live broods, then Young, Grandchildren, Later generations, Alive now", () => {
    const options = {arkDay: AT, words: W, locale: "en"};
    assert.equal(arkFamilyLine([brood({count: 4})], {young: 2, grandchildren: 1, later: 3, living: 2}, options), "Eggs in the nest: 4 \u00b7 Young: 2 \u00b7 Grandchildren: 1 \u00b7 Later generations: 3 \u00b7 Alive now: 2");
    assert.equal(arkFamilyLine([], {young: 1, grandchildren: 0, later: 0, living: 0}, options), "Young: 1");
    assert.equal(arkFamilyLine([brood({care: "follow", count: 9})], null, options), "Eggs: 9", "no lineage read: the broods alone");
    assert.equal(arkFamilyLine([], {young: 0, grandchildren: 0, later: 0, living: 0}, options), "No young yet");
    assert.equal(arkFamilyLine([], null, options), null, "no lineage read and no brood: no row");
    assert.equal(arkFamilyLine([brood({outcome: "failed"})], {young: 0, grandchildren: 0, later: 0, living: 0}, options), "No young yet", "an ended brood is not the family");
    const origin = read("src/components/ark/ark-focus-extras.tsx");
    assert.match(origin, /const family = arkFamilyLine\(broods, life\.lineage, \{arkDay, words, locale\}\)/);
    assert.doesNotMatch(origin, /arkLineageLine/);
});

test("the brood read's care and kind class are decoded; an older server has neither", () => {
    const decoded = decodeArkAroundMe({ok: true, as_of: "2026-12-20T05:00:00Z", broods: [
        {stage: "egg", start: 4, count: 4, stage_count: 4, care: "nest", taxon_class: "Aves", laid_ark_day: 99, next_ark_day: 101, losses: []},
        {stage: "young", start: 2, count: 2, stage_count: 2, losses: []}
    ]});
    assert.deepEqual(decoded?.broods.map((b) => [b.care, b.taxonClass, b.nextArkDay]), [["nest", "Aves", 101], [null, null, null]]);
});

// -- The header's owner line (iOS ArkFocusPanel.ownerLine) -------------------------------------------------------------------------

const life = (origin: Record<string, unknown>, founders: Record<string, unknown> = {}) =>
    ({origin, founders: {names: true, brought_by: null, born_to: [], ancestor: null, ...founders}}) as unknown as Parameters<typeof arkFocusOwnerWho>[0];
const ada = {display_name: "Ada", handle: "ada", avatar_url: null};
const ben = {display_name: "", handle: "ben", avatar_url: null};

test("its own animal says Yours; another's says By and who brought it, or the one owner of the parents of one born aboard", () => {
    assert.equal(arkFocusOwnerLine(true, null, W), "Yours");
    assert.equal(arkFocusOwnerLine(false, life({kind: "arrived", brought_by: "Voyager 3", source: "capture"}, {brought_by: ada}), W), "By Ada");
    assert.equal(arkFocusOwnerLine(false, life({kind: "arrived", brought_by: "Voyager 3", source: "capture"}, {brought_by: ben}), W), "By @ben");
    assert.equal(arkFocusOwnerLine(false, life({kind: "arrived", brought_by: "Voyager 3", source: "capture"}), W), "By Voyager 3");
    assert.equal(arkFocusOwnerLine(false, life({kind: "arrived", brought_by: "Former voyager", source: "capture"}), W, "Ex-voyager"), "By Ex-voyager");
    assert.equal(arkFocusOwnerWho(life({kind: "born", born_to: ["Voyager 1", "Voyager 1"], parents: []}), undefined), "Voyager 1", "two parents of one owner: one name");
    assert.equal(arkFocusOwnerWho(life({kind: "born", born_to: ["Voyager 1", "Voyager 2"], parents: []}), undefined), null, "two owners: no line");
    assert.equal(arkFocusOwnerWho(life({kind: "born", born_to: ["x", "y"], parents: []}, {born_to: [ada, ada]}), undefined), "Ada");
    assert.equal(arkFocusOwnerLine(false, null, W), null, "not known yet: no line");
});

test("the subtitle is owner, kind (when the name differs), what it is doing, then its condition; the word is the around read's for any animal", () => {
    assert.equal(arkFocusSubtitle({owner: "By @ada", name: "Rusty", kind: "Red Fox", activity: "Hunting", band: "In prime condition"}), "By @ada \u00b7 Red Fox \u00b7 Hunting \u00b7 In prime condition");
    assert.equal(arkFocusSubtitle({owner: "Yours", name: "Red Fox", kind: "Red Fox"}), "Yours");
    assert.equal(arkFocusSubtitle({name: "Rusty", kind: "Red Fox", activity: "Resting"}), "Red Fox \u00b7 Resting");
    const sheet = read("src/components/ark/ark-focus-sheet.tsx");
    assert.match(sheet, /activity: activity\?\.word \?\? aroundRead\?\.day\?\.nowWord \?\? null/);
    assert.match(sheet, /owner: arkFocusOwnerLine\(subject\.captureId !== null, life, words, bundle\?\.formerVoyager\)/);
});

test("the focus panel's brood row and family row are fed the Ark day now and the live broods", () => {
    const sections = read("src/components/ark/ark-focus-sections.tsx");
    assert.match(sections, /<FocusBroodSection [^>]*arkDay=\{read \? arkAroundDayNow\(read\) : null\}/);
    assert.match(sections, /<FocusOriginSection [^>]*broods=\{read\?\.broods \?\? \[\]\} arkDay=\{read \? arkAroundDayNow\(read\) : null\}/);
});

test("SYNC-SHAPE: a half hour nobody saw is a gap in its line, and a mere difference from its kind offers no Trial", () => {
    const sync = decodeRhythmSync(syncRaw({levels: Array(48).fill(3), off: [1], unrecorded: [2, 99], counts: {strike: 0}}), 48) as ArkRhythmSync;
    assert.deepEqual(sync.unrecorded, [2]);
    assert.equal(arkSyncDisturbed(sync), false);
    assert.equal(arkSyncDisturbed({...sync, alarms: 1}), true);
    assert.equal(arkSyncWhy(sync, W, "en"), null, "differences alone are shown on the chart, with no reason made up for them");
    const geometry = arkSyncGeometry(sync, Array(48).fill(0), 300, 120);
    assert.equal(geometry?.levels.match(/M/g)?.length, 2, "the line stops and starts again");
    assert.equal(geometry?.ideal.match(/M/g)?.length, 1);
});

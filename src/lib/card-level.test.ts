import test from "node:test";
import assert from "node:assert/strict";
import {readdirSync, readFileSync} from "node:fs";
import path from "node:path";
import {animalLevel, xpForAnimalLevel} from "@/lib/animal-level";
import {
    cardNextStep,
    countsAsVisible,
    decodeCardLevel,
    decodeCardXpWeights,
    decodeLessonXp,
    levelProgress,
    levelRing,
    levelSheetRows,
    videoWatchedEnough,
    zooEarnsLine,
    type CardLevelSteps,
    type CardXpWeights
} from "@/lib/card-level";
import {ARK_LEVELS_WORDS_EN, levelsWordsOf} from "@/lib/card-level-words";
import {ARK_EARN_WORDS_EN} from "@/lib/ark-phase2-words";
import {arkEarnLine} from "@/lib/ark-earnings";
import {fillPluralWords} from "@/lib/plural-words";

/**
 * C34-LEVELS (web): the level chip's ring maths, the Level sheet's rows and states, the card's one next step, the lesson
 * rules and the 45 bundles. The numbers are the server's weights (CONTRACT-NOTES "Card levels"): none is written in the code.
 */

const ID = "6f1c2b9e-1111-4a6b-8c3d-0123456789ab";
const WEIGHTS: CardXpWeights = {
    trial_worked: 40, trial_partly: 30, trial_didnt_work: 20, trial_proof: 10, training: 15, power: 50, read_lesson: 5,
    watched_lesson_video: 10, wild_day: 3, wild_fed: 5, wild_brood: 10, wild_escaped: 8, wild_skill: 5, wild_day_cap: 25, zoo_day: 2, repeat_catch: 5
};
const RAW_WEIGHTS = {...WEIGHTS};
const STEPS: CardLevelSteps = {
    readLesson: false, watchedLessonVideo: false, hasLessonVideo: true, hasTraining: true, trainingPassed: false, powerEarned: false,
    trialsDone: 0, trialOpen: false, trialPaidToday: false, lifeToday: 0, lifeTotal: 0, repeatCatches: 0
};
const words = ARK_LEVELS_WORDS_EN;
const rows = (steps: CardLevelSteps | null, extra: {alive?: boolean; zoo?: boolean; weights?: CardXpWeights | null} = {}, locale = "en") =>
    levelSheetRows({steps, weights: extra.weights === undefined ? WEIGHTS : extra.weights, alive: extra.alive ?? true, zoo: extra.zoo ?? false}, words, locale);
const ids = (list: ReturnType<typeof rows>) => list.map((row) => row.id);
const row = (list: ReturnType<typeof rows>, id: string) => list.find((entry) => entry.id === id)!;

// MARK: Ring maths

test("level maths: level = isqrt(4 XP) + 1, progress runs from this level's XP to the next one's", () => {
    assert.deepEqual([0, 1, 2, 3, 4, 9, 16, 100].map((xp) => levelProgress(xp).level), [1, 3, 3, 4, 5, 7, 9, 21]);
    // Level 12 needs ceil(11^2 / 4) = 31 XP, level 13 needs 36: 31 XP is the start of 12, 33 is 2/5 of the way.
    assert.equal(xpForAnimalLevel(12), 31);
    assert.equal(xpForAnimalLevel(13), 36);
    const at33 = levelProgress(33);
    assert.equal(at33.level, 12);
    assert.equal(at33.nextLevel, 13);
    assert.equal(at33.xpToNext, 3);
    assert.ok(Math.abs(at33.fraction - 0.4) < 1e-9);
    assert.equal(levelProgress(31).fraction, 0);
    // The chip and the sheet read one curve: never a second copy.
    for (const xp of [0, 7, 18, 31, 35, 36, 1000, 2400]) assert.equal(levelProgress(xp).level, animalLevel(xp));
    // Nonsense in is level 1.
    assert.equal(levelProgress(Number.NaN).level, 1);
    assert.equal(levelProgress(-5).xp, 0);
});

test("the top level: ring full, no 'to level' number", () => {
    const top = levelProgress(100000);
    assert.equal(top.level, 100);
    assert.equal(top.max, true);
    assert.equal(top.fraction, 1);
    assert.equal(top.xpToNext, null);
    assert.equal(top.nextLevel, null);
});

test("the ring: a 2-px stroke in a 14-px (compact 12) square, dash offset follows the fraction, clamped", () => {
    const ring = levelRing(0.25, 14, 2);
    assert.equal(ring.radius, 6);
    assert.equal(ring.center, 7);
    assert.ok(Math.abs(ring.circumference - 2 * Math.PI * 6) < 1e-9);
    assert.ok(Math.abs(ring.dashOffset - ring.circumference * 0.75) < 1e-9);
    assert.equal(levelRing(1).dashOffset, 0);
    assert.equal(levelRing(0).dashOffset, levelRing(0).circumference);
    assert.equal(levelRing(7).dashOffset, 0);
    assert.equal(levelRing(-1).dashOffset, levelRing(0).circumference);
    assert.equal(levelRing(0.5, 12, 2).radius, 5);
});

// MARK: The server's reads

test("weights: only the numbers the server wrote; nothing is made up", () => {
    assert.deepEqual(decodeCardXpWeights(RAW_WEIGHTS), WEIGHTS);
    assert.deepEqual(decodeCardXpWeights({read_lesson: 5, power: "50", nonsense: 3, trial_worked: -1}), {read_lesson: 5, power: 50});
    assert.equal(decodeCardXpWeights({}), null);
    assert.equal(decodeCardXpWeights(null), null);
    assert.equal(decodeCardXpWeights([1, 2]), null);
});

test("capture_level_v1: your own card has its steps; anyone else's only the weights", () => {
    const own = decodeCardLevel({
        own: true, capture_id: ID.toUpperCase(), total_xp: 33, level: 12, weights: RAW_WEIGHTS,
        steps: {read_lesson: true, watched_lesson_video: false, has_lesson_video: true, has_training: true, training_passed: false, power_earned: false, trials_done: 2, trial_open: false, trial_paid_today: true, life_today: 4, life_total: 20, repeat_catches: 1}
    })!;
    assert.equal(own.captureId, ID);
    assert.equal(own.own, true);
    assert.equal(own.totalXp, 33);
    assert.equal(own.steps?.readLesson, true);
    assert.equal(own.steps?.trialsDone, 2);
    assert.equal(own.steps?.trialPaidToday, true);
    assert.equal(own.steps?.lifeToday, 4);
    assert.deepEqual(own.weights, WEIGHTS);
    // The route hands it on in camelCase: the same read.
    const again = decodeCardLevel({own: true, captureId: ID, totalXp: 33, level: 12, weights: RAW_WEIGHTS, steps: {readLesson: true, hasLessonVideo: true, trialsDone: 2}})!;
    assert.equal(again.steps?.readLesson, true);
    assert.equal(again.steps?.hasLessonVideo, true);
    assert.equal(again.steps?.trialsDone, 2);
    const other = decodeCardLevel({own: false, capture_id: ID, weights: RAW_WEIGHTS})!;
    assert.equal(other.own, false);
    assert.equal(other.steps, null);
    assert.equal(other.totalXp, null);
    assert.deepEqual(other.weights, WEIGHTS);
    assert.equal(decodeCardLevel({own: true, capture_id: "nope"}), null);
    assert.equal(decodeCardLevel(null), null);
});

test("capture_lesson_xp_v1: awarded, already, reason", () => {
    assert.deepEqual(decodeLessonXp({awarded: 5, already: false, reason: null, total_xp: 38, level: 13}), {awarded: 5, already: false, reason: null, totalXp: 38, level: 13});
    assert.deepEqual(decodeLessonXp({awarded: 0, already: true, reason: "no_video", total_xp: null, level: null}), {awarded: 0, already: true, reason: "no_video", totalXp: null, level: null});
    assert.equal(decodeLessonXp({awarded: 0, reason: "odd"})?.reason, null);
    assert.equal(decodeLessonXp("x"), null);
});

// MARK: The card's one next step

test("the one primary button: Learn its lesson, then Try its Trial, then Talk to it", () => {
    assert.equal(cardNextStep({readLesson: false, trialsDone: 0}), "lesson");
    assert.equal(cardNextStep({readLesson: false, trialsDone: 5}), "lesson");
    assert.equal(cardNextStep({readLesson: true, trialsDone: 0}), "trial");
    assert.equal(cardNextStep({readLesson: true, trialsDone: 1}), "talk");
    // No read (a server without it, someone else's card): Talk to it.
    assert.equal(cardNextStep(null), "talk");
    assert.equal(cardNextStep(undefined), "talk");
});

// MARK: The Level sheet's rows

test("own card, nothing done: seven rows with the server's numbers, 'Next' on Read its lesson", () => {
    const list = rows(STEPS);
    assert.deepEqual(ids(list), ["read", "video", "training", "trial", "power", "ark", "catch"]);
    assert.equal(row(list, "read").detail, "+5 XP · once");
    assert.equal(row(list, "video").detail, "+10 XP · once");
    assert.equal(row(list, "training").detail, "+15 XP");
    assert.equal(row(list, "trial").detail, "Up to +40 XP a day · +10 with a photo");
    assert.equal(row(list, "power").detail, "+50 XP · once");
    assert.equal(row(list, "ark").detail, "+3 XP a day · up to 25 when it eats, raises young or escapes");
    assert.equal(row(list, "catch").detail, "+5 XP · once a day");
    assert.deepEqual(list.filter((entry) => entry.next).map((entry) => entry.id), ["read"]);
    assert.ok(list.every((entry) => !entry.done));
});

test("done rows are ticked, and 'Next' moves to the first not-done of read, Training, Trial", () => {
    const next = (steps: Partial<CardLevelSteps>) => rows({...STEPS, ...steps}).filter((entry) => entry.next).map((entry) => entry.id);
    assert.deepEqual(next({readLesson: true}), ["training"]);
    assert.deepEqual(next({readLesson: true, trainingPassed: true}), ["trial"]);
    // The video row never takes the badge: order is 1, 3, 4.
    assert.deepEqual(next({readLesson: true, watchedLessonVideo: false, trainingPassed: true, trialsDone: 3}), ["trial"]);
    // No Training on this card: straight to the Trial.
    assert.deepEqual(next({readLesson: true, hasTraining: false}), ["trial"]);
    const done = rows({...STEPS, readLesson: true, watchedLessonVideo: true, trainingPassed: true, powerEarned: true});
    assert.deepEqual(done.filter((entry) => entry.done).map((entry) => entry.id), ["read", "video", "training", "power"]);
    // The Trial and the Ark and Catch again never finish.
    assert.ok(["trial", "ark", "catch"].every((id) => !row(done, id).done));
});

test("rows that do not apply are left out: no lesson video, no Training, not living in the Ark", () => {
    const list = rows({...STEPS, hasLessonVideo: false, hasTraining: false}, {alive: false});
    assert.deepEqual(ids(list), ["read", "trial", "power", "catch"]);
});

test("the Trial row: 'N done' (plural), 'Counts again tomorrow' once today's is paid; the Ark row: '+N today'", () => {
    assert.equal(row(rows({...STEPS, trialsDone: 1}), "trial").note, "1 done");
    assert.equal(row(rows({...STEPS, trialsDone: 3}), "trial").note, "3 done");
    assert.equal(row(rows(STEPS), "trial").note, null);
    assert.equal(row(rows({...STEPS, trialPaidToday: true}), "trial").detail, "Counts again tomorrow");
    assert.equal(row(rows({...STEPS, lifeToday: 4}), "ark").note, "+4 today");
    assert.equal(row(rows({...STEPS, lifeToday: 0}), "ark").note, null);
});

test("the Ark row says the zoo's and the wild's numbers from the weights, and changes with them", () => {
    assert.equal(row(rows(STEPS, {zoo: true}), "ark").detail, "+2 XP a day in the zoo · up to 25 in the wild");
    assert.equal(row(rows(STEPS, {weights: {...WEIGHTS, wild_day: 4, wild_day_cap: 30}}), "ark").detail, "+4 XP a day · up to 30 when it eats, raises young or escapes");
});

test("a weight the server did not give leaves that row without a number, never a guess; no weights at all: no numbers", () => {
    const partial = rows(STEPS, {weights: {read_lesson: 5}});
    assert.equal(row(partial, "read").detail, "+5 XP · once");
    assert.equal(row(partial, "power").detail, null);
    assert.equal(row(partial, "trial").detail, null);
    assert.ok(rows(STEPS, {weights: null}).every((entry) => entry.detail === null));
    assert.equal(row(rows({...STEPS, trialPaidToday: true}, {weights: null}), "trial").detail, "Counts again tomorrow");
});

test("general mode (someone else's card, or no data): rows 1, 2, 4, 5, 6, 7 with their numbers, no states", () => {
    const list = rows(null);
    assert.deepEqual(ids(list), ["read", "video", "trial", "power", "ark", "catch"]);
    assert.ok(list.every((entry) => !entry.done && !entry.next && entry.note === null));
    assert.equal(row(list, "read").detail, "+5 XP · once");
    assert.equal(row(list, "trial").detail, "Up to +40 XP a day · +10 with a photo");
});

test("a language's own plural for '3 done'", () => {
    const ru = {...words, doneCount: "{n, plural, one {# выполнено} few {# выполнено ф} many {# выполнено м} other {# выполнено о}}"};
    const list = levelSheetRows({steps: {...STEPS, trialsDone: 3}, weights: WEIGHTS, alive: true, zoo: false}, ru, "ru");
    assert.equal(list.find((entry) => entry.id === "trial")?.note, "3 выполнено ф");
    const five = levelSheetRows({steps: {...STEPS, trialsDone: 5}, weights: WEIGHTS, alive: true, zoo: false}, ru, "ru");
    assert.equal(five.find((entry) => entry.id === "trial")?.note, "5 выполнено м");
});

// MARK: Lessons that earn

test("read its lesson counts when half the band, or half the screen for a band taller than it, is in view", () => {
    assert.equal(countsAsVisible(0.5, 200, 800), true);
    assert.equal(countsAsVisible(0.49, 200, 800), false);
    // A band much taller than the screen: it can never be half in view, but half of the screen is.
    assert.equal(countsAsVisible(0.2, 450, 800), true);
    assert.equal(countsAsVisible(0.2, 300, 800), false);
    assert.equal(countsAsVisible(0, 0, 0), false);
});

test("the lesson video counts at 80 % played, never with an unknown length", () => {
    assert.equal(videoWatchedEnough(79, 100), false);
    assert.equal(videoWatchedEnough(80, 100), true);
    assert.equal(videoWatchedEnough(10, Number.NaN), false);
    assert.equal(videoWatchedEnough(10, 0), false);
    assert.equal(videoWatchedEnough(5, Number.POSITIVE_INFINITY), false);
});

// MARK: The zoo's earnings line

test("zoo animals earn: the sentence comes from the weights; without them there is no line", () => {
    assert.equal(zooEarnsLine(ARK_EARN_WORDS_EN.zoo, WEIGHTS), "Zoo animals earn 2 XP a day. Wild ones earn up to 25.");
    assert.equal(zooEarnsLine(ARK_EARN_WORDS_EN.zoo, {zoo_day: 3, wild_day_cap: 30}), "Zoo animals earn 3 XP a day. Wild ones earn up to 30.");
    assert.equal(zooEarnsLine(ARK_EARN_WORDS_EN.zoo, null), null);
    assert.equal(zooEarnsLine(ARK_EARN_WORDS_EN.zoo, {zoo_day: 2}), null);
    const earnings = {captureId: ID, todayPoints: 2, weekPoints: 2, totalPoints: 2, lastReasons: [], lastDay: "2026-12-09"};
    assert.equal(arkEarnLine(earnings, "zoo", ARK_EARN_WORDS_EN, "en", Date.parse("2026-12-09T09:00:00Z"), WEIGHTS), "Zoo animals earn 2 XP a day. Wild ones earn up to 25.");
    assert.equal(arkEarnLine(earnings, "zoo", ARK_EARN_WORDS_EN, "en", Date.parse("2026-12-09T09:00:00Z"), null), null);
});

// MARK: The 45 bundles

const LOCALES = path.join(process.cwd(), "src/data/locales");
const FILES = ["en.json", "id.json", ...readdirSync(path.join(LOCALES, "ark")).filter((f) => f.endsWith(".json")).map((f) => `ark/${f}`)];
const bundle = (file: string) => JSON.parse(readFileSync(path.join(LOCALES, file), "utf8"));
const langOf = (file: string) => path.basename(file, ".json");
const holes = (text: string) => (text.match(/\{\w+\}/g) ?? []).filter((hole) => !/^\{(one|few|many|other|zero|two)\}$/.test(hole));

test("every one of the 45 bundles has the level words, keeping the English holes, plurals resolving in its own language", () => {
    assert.ok(FILES.length >= 45, `45 bundles, got ${FILES.length}`);
    const keys = Object.keys(ARK_LEVELS_WORDS_EN) as Array<keyof typeof ARK_LEVELS_WORDS_EN>;
    for (const file of FILES) {
        const lang = langOf(file);
        const levels = bundle(file).companions.ark.levels;
        assert.ok(levels && typeof levels === "object", `${file} levels`);
        for (const key of keys) {
            const value = levels[key];
            assert.ok(typeof value === "string" && value.trim(), `${file} levels.${key}`);
            // doneCount is a plural: its `{n, plural, …}` holds the variable, the digits are filled below.
            if (key === "doneCount") continue;
            for (const hole of holes(ARK_LEVELS_WORDS_EN[key])) assert.ok(value.includes(hole), `${file} levels.${key} keeps ${hole}: ${value}`);
        }
        for (const n of [0, 1, 2, 3, 5, 11, 21, 100]) {
            const text = fillPluralWords(levels.doneCount, {n}, lang);
            assert.ok(text.trim() && !/[{}#]/.test(text), `${file} doneCount(${n}) = ${text}`);
        }
        // A whole line, filled: no hole left.
        const detail = fillPluralWords(levels.trialDetail, {xp: 40, proof: 10}, lang);
        assert.ok(detail.includes("40") && detail.includes("10") && !/[{}]/.test(detail), `${file} trialDetail = ${detail}`);
        assert.ok(!/[{}]/.test(fillPluralWords(levels.arkZoo, {day: 2, cap: 25}, lang)), `${file} arkZoo`);
        assert.ok(fillPluralWords(levels.toNext, {xp: 18, next: 13}, lang).includes("13"), `${file} toNext`);
        assert.ok(fillPluralWords(levels.lv, {level: 12}, lang).includes("12"), `${file} lv`);
        assert.ok(fillPluralWords(levels.title, {name: "Luna"}, lang).includes("Luna"), `${file} title`);
        // The reader's own words reach the code's merge (English only where a key is missing).
        assert.equal(levelsWordsOf(levels).footer, levels.footer);
    }
});

test("English bundle equals the code's English (levels, the zoo choices, 'Zoo → Wild', the zoo earnings line)", async () => {
    const {ARK_LIFE_WORDS_EN} = await import("@/lib/ark-capture-lives");
    const en = bundle("en.json").companions.ark;
    assert.deepEqual(en.levels, ARK_LEVELS_WORDS_EN);
    assert.deepEqual(en.lives, ARK_LIFE_WORDS_EN);
    assert.equal(en.earn.zoo, ARK_EARN_WORDS_EN.zoo);
});

test("every one of the 45 bundles has the zoo choices and 'Zoo → Wild', holes kept, and the zoo earnings sentence says its numbers", async () => {
    const {ARK_LIFE_WORDS_EN} = await import("@/lib/ark-capture-lives");
    const keys = ["zooToWild", "releasedOn", "chooseHome", "freeWeekEnds", "keepZoo", "keepZooDetail", "releaseFreeDetail", "releaseForFree", "leaveArk", "leaveArkDetail", "leavesOnToast", "renewsMonthly", "renewNext"] as const;
    for (const file of FILES) {
        const lang = langOf(file);
        const ark = bundle(file).companions.ark;
        for (const key of keys) {
            const value = ark.lives[key];
            assert.ok(typeof value === "string" && value.trim(), `${file} lives.${key}`);
            for (const hole of holes(ARK_LIFE_WORDS_EN[key])) assert.ok(value.includes(hole), `${file} lives.${key} keeps ${hole}: ${value}`);
        }
        assert.ok(ark.lives.zooToWild.includes("→"), `${file} zooToWild keeps the arrow: ${ark.lives.zooToWild}`);
        const earns = fillPluralWords(ark.earn.zoo, {zoo: 2, wild: 25}, lang);
        assert.ok(earns.includes("2") && earns.includes("25") && !/[{}]/.test(earns), `${file} earn.zoo = ${earns}`);
    }
});

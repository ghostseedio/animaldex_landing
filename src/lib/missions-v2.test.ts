import test from "node:test";
import assert from "node:assert/strict";
import {readdirSync, readFileSync} from "node:fs";
import path from "node:path";
import {
    arkHrefFor,
    awardToast,
    decodeMissionsBoard,
    doneCount,
    formatResetsIn,
    isMissingMissionsFunction,
    milestonesOrdered,
    missionAria,
    missionBar,
    missionGo,
    missionReward,
    nextMission,
    readMissionsCache,
    referralShareUrl,
    resetsInText,
    weeklyCreditEach,
    writeMissionsCache,
    type MissionsBoard
} from "@/lib/missions-v2";
import {ARK_MISSIONS_WORDS_EN, missionsWordsOf} from "@/lib/missions-words";
import {lessonDayKey} from "@/lib/card-level";
import {fillPluralWords} from "@/lib/plural-words";

/**
 * C34-MISSIONS (web): the `missions_v2` board's decoding, the next card, the reward line, Go, the reset lines, the per-person
 * cache and the 45 bundles. No mission word is written in the code: the titles and details are the server's.
 */

const CARD = "6f1c2b9e-1111-4a6b-8c3d-0123456789ab";
const ANIMAL = "7a2d3c0f-2222-4b7c-9d4e-123456789abc";

const item = (slug: string, extra: Record<string, unknown> = {}) => ({
    slug, title: `Title ${slug}`, detail: `Detail ${slug}`, period: "daily", progress: 0, target: 1, done: false, reward_xp: 10, reward_credits: 0, sort: 1,
    action: {kind: "capture", capture_id: null}, ...extra
});

const RAW = {
    tz: "Asia/Jakarta",
    day_resets_at: "2026-12-10T17:00:00Z",
    week_resets_at: "2026-12-13T17:00:00Z",
    week_credits: {earned: 2, max: 6},
    next: item("daily_catch"),
    today: [item("daily_catch"), item("daily_lesson", {action: {kind: "lesson", capture_id: CARD}}), item("daily_training", {done: true, progress: 1, action: null})],
    week: [item("weekly_trial", {period: "weekly", reward_credits: 2, target: 3, progress: 1, action: {kind: "chat", capture_id: CARD}}), item("w2", {period: "weekly", reward_credits: 2}), item("w3", {period: "weekly", reward_credits: 2})],
    milestones: [item("m1", {period: "once", done: true, action: null}), item("m2", {period: "once", target: 10, progress: 4}), item("m3", {period: "once"}), item("m4", {period: "once"}), item("m5", {period: "once"})],
    awarded: [{slug: "daily_lesson", title: "Read an animal's lesson", xp: 10, credits: 0, capture_id: CARD, animal_name: "Luna"}]
};

test("the board decodes: Today, This week, Milestones, the next card and what this call paid", () => {
    const board = decodeMissionsBoard(RAW) as MissionsBoard;
    assert.ok(board);
    assert.equal(board.tz, "Asia/Jakarta");
    assert.equal(board.today.length, 3);
    assert.equal(board.week.length, 3);
    assert.equal(board.milestones.length, 5);
    assert.equal(board.weekCredits.max, 6);
    assert.equal(board.next?.slug, "daily_catch");
    assert.deepEqual(board.awarded, [{slug: "daily_lesson", title: "Read an animal's lesson", xp: 10, credits: 0, captureId: CARD, animalName: "Luna"}]);
    // A done mission has no action and its progress is full.
    const done = board.today[2];
    assert.equal(done.done, true);
    assert.equal(done.action, null);
    assert.equal(board.week[0].action?.kind, "chat");
    assert.equal(board.week[0].action?.captureId, CARD);
    assert.equal(board.week[0].progress, 1);
    assert.equal(board.week[0].target, 3);
});

test("not a board, or rows with no title, are dropped quietly", () => {
    assert.equal(decodeMissionsBoard(null), null);
    assert.equal(decodeMissionsBoard("x"), null);
    assert.equal(decodeMissionsBoard({tz: "UTC"}), null);
    const board = decodeMissionsBoard({today: [item("a"), {slug: "b"}, null, 7], week: [], milestones: [], next: {slug: "no-title"}}) as MissionsBoard;
    assert.deepEqual(board.today.map((row) => row.slug), ["a"]);
    assert.equal(board.next, null);
    assert.equal(board.weekCredits.max, 0);
    // Progress never passes the target; a kind this build does not know is kept as sent with no known kind.
    const odd = decodeMissionsBoard({today: [item("a", {progress: 9, target: 3, action: {kind: "new_kind", capture_id: "nope"}})], week: [], milestones: []}) as MissionsBoard;
    assert.equal(odd.today[0].progress, 3);
    assert.equal(odd.today[0].action?.kind, null);
    assert.equal(odd.today[0].action?.rawKind, "new_kind");
    assert.equal(odd.today[0].action?.captureId, null);
});

test("the card on top is the server's next; with none it is the first open mission; everything done: none", () => {
    const board = decodeMissionsBoard(RAW) as MissionsBoard;
    assert.equal(nextMission(board)?.slug, "daily_catch");
    assert.equal(nextMission({...board, next: null})?.slug, "daily_catch");
    const allDone = {...board, next: null, today: board.today.map((row) => ({...row, done: true})), week: board.week.map((row) => ({...row, done: true})), milestones: board.milestones.map((row) => ({...row, done: true}))};
    assert.equal(nextMission(allDone), null);
});

test("milestones: done ones last, the count is the done of all", () => {
    const board = decodeMissionsBoard(RAW) as MissionsBoard;
    assert.equal(doneCount(board.milestones), 1);
    assert.deepEqual(milestonesOrdered(board.milestones).map((row) => row.slug), ["m2", "m3", "m4", "m5", "m1"]);
});

test("the reward line never shows a zero", () => {
    assert.deepEqual(missionReward({rewardXp: 10, rewardCredits: 0}), {xp: 10, credits: null});
    assert.deepEqual(missionReward({rewardXp: 10, rewardCredits: 2}), {xp: 10, credits: 2});
    assert.deepEqual(missionReward({rewardXp: 0, rewardCredits: 8}), {xp: null, credits: 8});
    assert.deepEqual(missionReward({rewardXp: 0, rewardCredits: 0}), {xp: null, credits: null});
});

test("the progress bar shows only past a target of one; done is full", () => {
    assert.deepEqual(missionBar({progress: 0, target: 1, done: false}), {shown: false, fraction: 0});
    assert.deepEqual(missionBar({progress: 4, target: 10, done: false}), {shown: true, fraction: 0.4});
    assert.deepEqual(missionBar({progress: 4, target: 10, done: true}), {shown: true, fraction: 1});
});

test("the weekly caption's Credits come from the week's rows (2 when none says)", () => {
    const board = decodeMissionsBoard(RAW) as MissionsBoard;
    assert.equal(weeklyCreditEach(board), 2);
    assert.equal(weeklyCreditEach({week: board.week.map((row) => ({...row, rewardCredits: 3}))}), 3);
    assert.equal(weeklyCreditEach({week: []}), 2);
});

test("the toast: a lime XP lead, the white title, and the Credits only when paid", () => {
    const words = {xp: (xp: number) => `+${xp} XP`, credits: (credits: number) => `+${credits} Credits`, complete: ARK_MISSIONS_WORDS_EN.complete};
    assert.deepEqual(awardToast({slug: "a", title: "Catch an animal", xp: 10, credits: 0, captureId: null, animalName: null}, words), {lead: "+10 XP", text: "Catch an animal"});
    assert.deepEqual(awardToast({slug: "a", title: "Do a Trial", xp: 10, credits: 2, captureId: null, animalName: null}, words), {lead: "+10 XP", text: "Do a Trial · +2 Credits"});
    assert.deepEqual(awardToast({slug: "a", title: "", xp: 0, credits: 8, captureId: null, animalName: null}, words), {lead: null, text: "Mission complete · +8 Credits"});
});

test("a row is one element for a screen reader: title, reward, n of m, Done", () => {
    const board = decodeMissionsBoard(RAW) as MissionsBoard;
    const open = board.week[0];
    assert.equal(missionAria(open, {xp: "+10 XP", credits: "+2 Credits", count: "1 of 3", done: "Done"}), "Title weekly_trial, +10 XP · +2 Credits, 1 of 3");
    assert.equal(missionAria(board.today[2], {xp: "+10 XP", credits: null, count: null, done: "Done"}), "Title daily_training, +10 XP, Done");
});

test("Go leads to the web's own screens; a target that cannot open is never a dead button", () => {
    const go = (kind: string, captureId: string | null, prefix = "") => missionGo({kind: (["capture", "lesson", "training", "chat", "ark", "ark_tag", "card", "invite"].includes(kind) ? kind : null) as never, rawKind: kind, captureId}, prefix);
    assert.deepEqual(go("capture", null), {type: "href", href: "/app/capture"});
    assert.deepEqual(go("capture", CARD), {type: "href", href: "/app/capture"});
    assert.deepEqual(go("lesson", CARD), {type: "href", href: `/app/capture/${CARD}?tab=about&lesson=1`});
    assert.deepEqual(go("training", CARD), {type: "href", href: `/app/capture/${CARD}?talk=warmup`});
    assert.deepEqual(go("chat", CARD), {type: "href", href: `/app/capture/${CARD}?talk=1`});
    assert.deepEqual(go("ark_tag", CARD), {type: "href", href: `/app/capture/${CARD}?arktag=1`});
    assert.deepEqual(go("card", CARD), {type: "href", href: `/app/capture/${CARD}?levels=1`});
    assert.deepEqual(go("ark", CARD), {type: "ark", captureId: CARD});
    assert.deepEqual(go("ark", null), {type: "href", href: "/ark"});
    assert.deepEqual(go("invite", null), {type: "invite"});
    // No card: the card list (or the chat tab), never nothing.
    assert.deepEqual(go("lesson", null), {type: "href", href: "/app/collection"});
    assert.deepEqual(go("training", null), {type: "href", href: "/app/collection"});
    assert.deepEqual(go("chat", null), {type: "href", href: "/app/companions"});
    assert.deepEqual(go("ark_tag", null), {type: "href", href: "/app/collection"});
    assert.deepEqual(go("card", null), {type: "href", href: "/app/collection"});
    // A kind from a newer server: its card, else Capture. No action at all: Capture.
    assert.deepEqual(go("brand_new", CARD), {type: "href", href: `/app/capture/${CARD}`});
    assert.deepEqual(go("brand_new", null), {type: "href", href: "/app/capture"});
    assert.deepEqual(missionGo(null), {type: "href", href: "/app/capture"});
    // The Indonesian site keeps its prefix.
    assert.deepEqual(go("lesson", CARD, "/id"), {type: "href", href: `/id/app/capture/${CARD}?tab=about&lesson=1`});
    assert.deepEqual(go("ark", null, "/id"), {type: "href", href: "/id/ark"});
});

test("the Ark link follows the card's animal when it is known, else the Ark", () => {
    assert.equal(arkHrefFor(ANIMAL), `/ark?focus=${ANIMAL}&follow=1&from=capture`);
    assert.equal(arkHrefFor(ANIMAL, "/id"), `/id/ark?focus=${ANIMAL}&follow=1&from=capture`);
    assert.equal(arkHrefFor(null), "/ark");
    assert.equal(arkHrefFor("not-an-id"), "/ark");
});

test("the invite link is the person's profile with their code, the same link the apps share", () => {
    assert.equal(referralShareUrl("https://animaldex.app", "lendawg", "AB12"), "https://animaldex.app/u/lendawg?ref=AB12");
    assert.equal(referralShareUrl("https://animaldex.app/", "lendawg", null), "https://animaldex.app/u/lendawg");
    assert.equal(referralShareUrl("https://animaldex.app", null, "AB12"), "https://animaldex.app/?ref=AB12");
    assert.equal(referralShareUrl("https://animaldex.app", "lendawg", "bad code!"), "https://animaldex.app/u/lendawg");
});

test("reset lines: hours and minutes for the day, days from a day on, in the reader's language", () => {
    assert.equal(formatResetsIn(5 * 3_600_000 + 12 * 60_000, "en"), "5 hr 12 min");
    assert.equal(formatResetsIn(2 * 3_600_000, "en"), "2 hr");
    assert.equal(formatResetsIn(40 * 60_000, "en"), "40 min");
    assert.equal(formatResetsIn(2.6 * 86_400_000, "en"), "2 days");
    assert.equal(formatResetsIn(86_400_000, "en"), "1 day");
    assert.equal(formatResetsIn(-5000, "en"), "1 min");
    assert.notEqual(formatResetsIn(5 * 3_600_000, "de"), "");
    const now = Date.parse("2026-12-10T12:00:00Z");
    assert.equal(resetsInText("2026-12-10T17:12:00Z", now, "en"), "5 hr 12 min");
    assert.equal(resetsInText(null, now, "en"), null);
    assert.equal(resetsInText("later", now, "en"), null);
});

test("a missing function is told from a real failure", () => {
    assert.equal(isMissingMissionsFunction({code: "PGRST202"}), true);
    assert.equal(isMissingMissionsFunction({code: "42883"}), true);
    assert.equal(isMissingMissionsFunction({status: 404}), true);
    assert.equal(isMissingMissionsFunction({message: "function public.missions_v2(p_tz) does not exist"}), true);
    assert.equal(isMissingMissionsFunction({code: "XX000", message: "boom"}), false);
    assert.equal(isMissingMissionsFunction(null), false);
});

test("the cache is per person, comes back through the same decoder, and never replays what a call paid", () => {
    const store = new Map<string, string>();
    const storage = {getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => void store.set(key, value)};
    const board = decodeMissionsBoard(RAW) as MissionsBoard;
    assert.equal(readMissionsCache("u1", storage), null);
    writeMissionsCache("u1", board, storage);
    const back = readMissionsCache("u1", storage) as MissionsBoard;
    assert.deepEqual({...back}, {...board, awarded: []});
    assert.equal(readMissionsCache("u2", storage), null);
    assert.equal(readMissionsCache(null, storage), null);
    store.set("animaldex.missions.v2.u1", "{not json");
    assert.equal(readMissionsCache("u1", storage), null);
    store.set("animaldex.missions.v2.u1", JSON.stringify({v: 99, board: RAW}));
    assert.equal(readMissionsCache("u1", storage), null);
});

test("lesson XP is sent once per card and source per LOCAL day", () => {
    assert.equal(lessonDayKey(new Date(2026, 11, 9, 23, 59)), "2026-12-09");
    assert.equal(lessonDayKey(new Date(2026, 11, 10, 0, 1)), "2026-12-10");
    assert.equal(lessonDayKey(new Date(2027, 0, 5, 12)), "2027-01-05");
});

// MARK: The 45 bundles

const LOCALES = path.join(process.cwd(), "src/data/locales");
const FILES = ["en.json", "id.json", ...readdirSync(path.join(LOCALES, "ark")).filter((f) => f.endsWith(".json")).map((f) => `ark/${f}`)];
const bundle = (file: string) => JSON.parse(readFileSync(path.join(LOCALES, file), "utf8"));
const langOf = (file: string) => path.basename(file, ".json");
const holes = (text: string) => (text.match(/\{\w+\}/g) ?? []).filter((hole) => !/^\{(one|few|many|other|zero|two)\}$/.test(hole));

test("every one of the 45 bundles has the Missions words, keeping the English holes", () => {
    assert.ok(FILES.length >= 45, `45 bundles, got ${FILES.length}`);
    const keys = Object.keys(ARK_MISSIONS_WORDS_EN) as Array<keyof typeof ARK_MISSIONS_WORDS_EN>;
    for (const file of FILES) {
        const lang = langOf(file);
        const missions = bundle(file).companions.ark.missions;
        assert.ok(missions && typeof missions === "object", `${file} missions`);
        for (const key of keys) {
            const value = missions[key];
            assert.ok(typeof value === "string" && value.trim(), `${file} missions.${key}`);
            for (const hole of holes(ARK_MISSIONS_WORDS_EN[key])) assert.ok(value.includes(hole), `${file} missions.${key} keeps ${hole}: ${value}`);
            assert.ok(!/%/.test(value), `${file} missions.${key} has no leftover % : ${value}`);
        }
        // Whole lines, filled: no hole left.
        assert.ok(!/[{}]/.test(fillPluralWords(missions.resetsIn, {time: "5 h 12 min"}, lang)), `${file} resetsIn`);
        const of = fillPluralWords(missions.ofCount, {n: 3, total: 5}, lang);
        assert.ok(of.includes("3") && of.includes("5") && !/[{}]/.test(of), `${file} ofCount = ${of}`);
        const each = fillPluralWords(missions.creditsEach, {each: 2, max: 6}, lang);
        assert.ok(each.includes("2") && each.includes("6") && !/[{}]/.test(each), `${file} creditsEach = ${each}`);
        assert.ok(fillPluralWords(missions.credits, {n: 2}, lang).includes("2"), `${file} credits`);
        // The reader's own words reach the code's merge.
        assert.equal(missionsWordsOf(missions).footer, missions.footer);
    }
});

test("the English bundle equals the code's English, and the old shelves, tiers and Referrals words are gone from every bundle", () => {
    assert.deepEqual(bundle("en.json").companions.ark.missions, ARK_MISSIONS_WORDS_EN);
    for (const file of ["en.json", "id.json"]) {
        const shell = bundle(file).appShell;
        for (const key of ["missionBoard", "missionsTitle", "missionsActive", "missionsCompleted", "missionsReferrals", "shelfStarter", "shelfAdvanced", "shelfAdvancedNote", "shelfLegendary", "missionUnlocksAt", "missionLocked", "missionRepeatable"]) {
            assert.equal(key in shell, false, `${file} appShell.${key}`);
        }
        assert.equal(typeof shell.missions, "string", `${file} appShell.missions stays: the screen's title`);
        assert.equal("earnTitle" in bundle(file).appCredits, false, `${file} appCredits.earnTitle`);
        assert.equal("earnDetail" in bundle(file).appCredits, false, `${file} appCredits.earnDetail`);
    }
});

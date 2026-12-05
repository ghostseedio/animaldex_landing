import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import {arkAutoShareOnly, arkMomentSlots, arkMomentsPerDay, isArkMomentRow, nextArkMomentToPublish} from "@/lib/ark-clips/auto-publish";
import {arkMomentShareCopy} from "@/lib/ark-clips/captions";
import {MOMENT_TITLE_TAIL} from "@/lib/ark-clips/moment-copy";
import {arkClipExperiment} from "@/lib/ark-clips/publish";
import {KIND_DIMENSIONS} from "@/lib/social-lab/arms";
import type {ArkShotPlan} from "@/lib/ark-clips/shots";

/** GROWTH item 2: Ark moment drafts into the auto-share runner, paused until SOCIAL_ARK_MOMENTS_PER_DAY, spread over the day. */

const H = 3_600_000;
const NOW = Date.parse("2026-12-05T06:00:00Z"); // 13:00 in Jakarta
type R = Parameters<typeof nextArkMomentToPublish>[0][number];
const row = (id: string, createdHoursAgo: number, over: Partial<R> = {}): R => ({id, source_type: "ark", status: "ready", video_path: `ark/x/${id}.mp4`, published_at: null, archived_at: null, created_at: new Date(NOW - createdHoursAgo * H).toISOString(), plan: {experiment: {version: 2, length: "medium", arkMoment: "hunt"}} as never, ...over});

test("paused unless the env says how many a day (at most 4)", () => {
    assert.equal(arkMomentsPerDay(undefined), 0);
    assert.equal(arkMomentsPerDay("0"), 0);
    assert.equal(arkMomentsPerDay("3"), 3);
    assert.equal(arkMomentsPerDay("40"), 4);
    assert.equal(nextArkMomentToPublish([row("a", 1)], 0, NOW).row, null);
});

test("only moment clips; the newest batch, best (first uploaded) first; nothing stale", () => {
    const scripted = row("s", 1, {plan: {experiment: {version: 2, length: "short"}} as never});
    assert.equal(isArkMomentRow(scripted), false);
    const pick = nextArkMomentToPublish([scripted, row("old", 30), row("b2", 2), row("b1", 2.1), row("stale", 40)], 3, NOW);
    assert.equal(pick.row?.id, "b1");
    assert.equal(nextArkMomentToPublish([row("stale", 40)], 3, NOW).row, null);
});

test("spread over the day and capped per Jakarta day", () => {
    const recent = row("p", 10, {published_at: new Date(NOW - 2 * H).toISOString()});
    const blocked = nextArkMomentToPublish([recent, row("d", 1)], 3, NOW);
    assert.equal(blocked.row, null);
    assert.match((blocked as {reason: string}).reason, /min ago/);
    const spaced = row("p", 10, {published_at: new Date(NOW - 9 * H).toISOString()});
    assert.equal(nextArkMomentToPublish([spaced, row("d", 1)], 3, NOW).row?.id, "d");
    const today = [1, 2].map((n) => row(`t${n}`, 12, {published_at: new Date(NOW - (n * 1.1) * H).toISOString()}));
    assert.equal(nextArkMomentToPublish([...today, row("d", 1)], 2, NOW).row, null);
});

test("the lab learns moment types; the copy credits the sounds and names no one", () => {
    assert.deepEqual([...KIND_DIMENSIONS.ark], ["length", "arkMoment"]);
    assert.deepEqual(arkClipExperiment(21, "birth"), {version: 2, length: "medium", arkMoment: "birth"});
    assert.deepEqual(arkClipExperiment(16), {version: 2, length: "short"});
    const plan = {
        kind: "meal", slug: "moment-hunt-meal-red-tailed-hawk-1", title: "t", hookText: "RED-TAILED HAWK ON THE HUNT", moment: "hunt",
        cues: [{kind: "caption", label: "From the Ark’s record", text: "The Red-tailed Hawk ate an Eastern Gray Squirrel", from: {mark: "actEnd", offset: -3}, to: {mark: "actEnd", offset: 0}}],
        direction: {replay: {cast: [{record: {name: "Red-tailed Hawk"}}, {record: {name: "Eastern Gray Squirrel"}}]}},
        soundCredits: [{recordist: "A. Recordist", license: "CC BY 4.0", source: "xeno-canto"}]
    } as unknown as ArkShotPlan;
    const copy = arkMomentShareCopy(plan);
    assert.match(copy.youtube.description, /Sounds: A\. Recordist \(CC BY 4\.0, xeno-canto\)/);
    assert.match(copy.youtube.description, /#RedTailedHawk/);
    assert.match(copy.tiktok.caption, /Real animals, captured by our players/);
    assert.ok(copy.youtube.title.length <= 100);
    assert.ok(copy.x.text.endsWith("https://animaldex.app/ark"));
    assert.ok(!/@[a-z]/i.test(copy.instagram.caption.replace(/@animaldex/gi, "")));
    // (12-05: the hook as written, names capitalised, from the title; each sentence with its stop.)
    const tiger = arkMomentShareCopy({...plan, title: `This Sumatran Tiger shows its Power: Dense Stealth${MOMENT_TITLE_TAIL}`, hookText: "THIS SUMATRAN TIGER SHOWS ITS POWER: DENSE STEALTH"} as ArkShotPlan);
    assert.ok(tiger.youtube.title.startsWith("This Sumatran Tiger shows its Power: Dense Stealth"), tiger.youtube.title);
    assert.match(tiger.x.text, /^This Sumatran Tiger shows its Power: Dense Stealth\. The Red-tailed Hawk ate an Eastern Gray Squirrel\. Real animals/);
    assert.match(copy.tiktok.caption, /^Red-tailed hawk on the hunt/);
    // (A play bout has no record's sentence: no blank line, no double space.)
    const bout = arkMomentShareCopy({...plan, cues: []} as unknown as ArkShotPlan);
    assert.ok(!bout.tiktok.caption.includes("\n\n") && !bout.x.text.includes("  "), JSON.stringify(bout));
});

/**
 * Owner's go (12-05, batch 1): five approved clips queued in his order, two a day at fixed times (Jakarta), Ark moments
 * alone posted (no story/page backlog, carousels or text).
 */
const queued = (id: string, queue: number, createdHoursAgo = 80, over: Partial<R> = {}) => row(id, createdHoursAgo, {plan: {experiment: {version: 2, length: "medium", arkMoment: "hunt"}, arkQueue: queue} as never, ...over});
const at = (wib: string) => Date.parse(`2026-12-05T${wib}:00+07:00`);

test("slots: Jakarta times parsed and ordered; nonsense dropped", () => {
    assert.deepEqual(arkMomentSlots("21:25, 09:25"), [9 * 60 + 25, 21 * 60 + 25]);
    assert.deepEqual(arkMomentSlots("25:00,9:60,x,"), []);
    assert.deepEqual(arkMomentSlots(undefined), []);
    assert.equal(arkAutoShareOnly("ark-moments"), true);
    assert.equal(arkAutoShareOnly(undefined), false);
    assert.equal(arkAutoShareOnly("all"), false);
});

test("an approved batch goes out in its queue order, at the day's slots, never stale", () => {
    const slots = arkMomentSlots("09:25,21:25");
    const batch = [queued("heron", 5), queued("tiger", 1), queued("wolf", 3), queued("peafowl", 2), queued("buzzard", 4)];
    // (Before the first slot: nothing.)
    const early = nextArkMomentToPublish(batch, 2, at("08:00"), slots);
    assert.equal(early.row, null);
    assert.match((early as {reason: string}).reason, /next at 09:25 WIB/);
    // (Its first slot: the first in the queue, though uploaded 80 h ago: a queued draft never goes stale.)
    assert.equal(nextArkMomentToPublish(batch, 2, at("09:25"), slots).row?.id, "tiger");
    // (Tiger out at 09:25: nothing more until 21:25; then the peafowl.)
    const afterTiger = batch.map((r) => (r.id === "tiger" ? {...r, published_at: new Date(at("09:25")).toISOString()} : r));
    assert.equal(nextArkMomentToPublish(afterTiger, 2, at("13:25"), slots).row, null);
    assert.equal(nextArkMomentToPublish(afterTiger, 2, at("21:25"), slots).row?.id, "peafowl");
    // (Both of today's out: none till tomorrow.)
    const afterTwo = afterTiger.map((r) => (r.id === "peafowl" ? {...r, published_at: new Date(at("21:25")).toISOString()} : r));
    assert.equal(nextArkMomentToPublish(afterTwo, 2, at("23:25"), slots).row, null);
    // (A missed morning slot is made up at the next run, never two in one run.)
    assert.equal(nextArkMomentToPublish(batch, 2, at("11:25"), slots).row?.id, "tiger");
    const twoDue = nextArkMomentToPublish(batch.map((r) => (r.id === "tiger" ? {...r, published_at: new Date(at("21:25") - 10 * 60_000).toISOString()} : r)), 2, at("21:25"), slots);
    assert.equal(twoDue.row, null);
    // (Queued drafts go before any other fresh draft.)
    assert.equal(nextArkMomentToPublish([row("fresh", 1), ...batch], 2, at("09:25"), slots).row?.id, "tiger");
});

test("wired: the runner reads the slots, and with SOCIAL_AUTO_SHARE_ONLY=ark-moments posts Ark moments alone", () => {
    const share = readFileSync(new URL("./social/auto-share.ts", import.meta.url), "utf8");
    assert.match(share, /nextArkMomentToPublish\(await listContentVideos\(200\), perDay, Date\.now\(\), arkMomentSlots\(process\.env\.SOCIAL_ARK_MOMENTS_SLOTS\)\)/);
    assert.match(share, /only \? Promise\.resolve\(\[\]\) : listAdminStoryVideos\(\)/);
    assert.match(share, /only \? rows\.filter\(\(row\) => isArkMomentRow\(row\)\) : rows/);
    assert.match(share, /if \(arkAutoShareOnly\(process\.env\.SOCIAL_AUTO_SHARE_ONLY\)\) return \{\.\.\.video, light:/);
    assert.match(readFileSync(new URL("./ark-clips/publish.ts", import.meta.url), "utf8"), /arkQueue: input\.queue/);
});

test("a dry run previews the Ark moment a real run would publish (seen as published, nothing written) and says which", () => {
    const share = readFileSync(new URL("./social/auto-share.ts", import.meta.url), "utf8");
    // (Coordinator 70, 12-05: the go-live dry run said "Every video is already shared": it never saw the due draft.)
    assert.match(share, /if \(dryRun\) return \{preview: \{id: next\.row\.id, at\}, said\};/);
    assert.match(share, /preview && row\.id === preview\.id \? \{\.\.\.row, published_at: preview\.at\} : row/);
    assert.match(share, /shareNext\(dryRun, ark\.preview\)/);
    assert.match(share, /arkMoment: ark\.said/);
    // (A real run still publishes before sharing; a dry run writes nothing.)
    assert.match(share, /if \(dryRun\) return \{preview[^\n]*\n\s*await updateContentVideo\(next\.row\.id, \{published_at: at\}\);/);
});

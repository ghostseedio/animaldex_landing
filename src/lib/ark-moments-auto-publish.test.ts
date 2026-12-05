import assert from "node:assert/strict";
import test from "node:test";
import {arkMomentsPerDay, isArkMomentRow, nextArkMomentToPublish} from "@/lib/ark-clips/auto-publish";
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

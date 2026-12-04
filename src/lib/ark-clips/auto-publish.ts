import type {VideoPlan} from "@/lib/content-video/plan";
import type {ContentVideoRow} from "@/lib/content-video/store";

/**
 * Ark moments into the auto-share runner (GROWTH item 2). A moment clip is uploaded as a draft (an unpublished `ark`
 * row: `scripts/ark-moments.mts --upload`); the runner shares only published videos. This publishes the day's drafts
 * one at a time, spread over the day, so the runner (every 2 h, newest published first) posts each with its own copy
 * (`captions.ts` arkMomentShareCopy, stored in the row's plan) under the same per-platform caps and pauses as everything
 * else, and the hook lab learns which moment types are watched (`experiment.arkMoment`).
 *
 * PAUSED by default: `SOCIAL_ARK_MOMENTS_PER_DAY` unset or 0 publishes nothing. The owner's go is setting it (2–3).
 * `SOCIAL_AUTO_SHARE_DISABLED=1` and the platform pauses stop the posting itself as before.
 */

export const ARK_MOMENTS_PER_DAY_MAX = 4;
/** A draft older than this is not published by the runner (yesterday's batch gives way to today's); the admin still can. */
export const ARK_MOMENT_DRAFT_HOURS = 36;
const JAKARTA_MS = 7 * 3_600_000;

export function arkMomentsPerDay(raw: string | undefined): number {
    const n = Math.floor(Number(raw ?? "0"));
    return Number.isFinite(n) && n > 0 ? Math.min(n, ARK_MOMENTS_PER_DAY_MAX) : 0;
}

type Row = Pick<ContentVideoRow, "id" | "source_type" | "status" | "video_path" | "published_at" | "archived_at" | "created_at" | "plan">;

/** A moment clip (not the older scripted Ark shots): its plan carries the moment's arm. */
export function isArkMomentRow(row: Row): boolean {
    const plan = row.plan as (VideoPlan & {experiment?: {arkMoment?: string}}) | null;
    return row.source_type === "ark" && typeof plan?.experiment?.arkMoment === "string";
}

const jakartaDay = (ms: number) => new Date(ms + JAKARTA_MS).toISOString().slice(0, 10);

/**
 * The draft to publish now, or why none: the day's allowance (Jakarta day, as the caps count), at most one each
 * `24 h / perDay` (so 3 a day are 8 h apart), the newest batch's drafts in the order uploaded (a batch goes up best first).
 */
export function nextArkMomentToPublish<T extends Row>(rows: readonly T[], perDay: number, now: number): {row: T} | {row: null; reason: string} {
    if (perDay <= 0) return {row: null, reason: "Ark moments are paused (SOCIAL_ARK_MOMENTS_PER_DAY is 0)"};
    const moments = rows.filter((row) => isArkMomentRow(row) && !row.archived_at);
    const published = moments.filter((row) => row.published_at).map((row) => Date.parse(row.published_at!)).filter(Number.isFinite);
    const today = jakartaDay(now);
    const todayCount = published.filter((ms) => jakartaDay(ms) === today).length;
    if (todayCount >= perDay) return {row: null, reason: `${todayCount} Ark moment(s) published today (of ${perDay})`};
    const last = published.length ? Math.max(...published) : 0;
    const gap = (24 * 3_600_000) / perDay;
    if (now - last < gap) return {row: null, reason: `The last Ark moment was published ${Math.round((now - last) / 60_000)} min ago (one each ${Math.round(gap / 3_600_000)} h)`};
    const drafts = moments
        .filter((row) => !row.published_at && row.status === "ready" && row.video_path && now - Date.parse(row.created_at) <= ARK_MOMENT_DRAFT_HOURS * 3_600_000)
        // The newest batch first (its day), and in it the order it was uploaded in: best first.
        .sort((a, b) => jakartaDay(Date.parse(b.created_at)).localeCompare(jakartaDay(Date.parse(a.created_at))) || a.created_at.localeCompare(b.created_at));
    return drafts[0] ? {row: drafts[0]} : {row: null, reason: "No fresh Ark moment drafts"};
}

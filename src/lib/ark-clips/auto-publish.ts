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

/** `SOCIAL_AUTO_SHARE_ONLY=ark-moments`: the runner posts the Ark moment clips alone (no story/page videos, carousels or text). */
export function arkAutoShareOnly(raw: string | undefined): boolean {
    return raw?.trim() === "ark-moments";
}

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
 * The day's posting times (`SOCIAL_ARK_MOMENTS_SLOTS`, Jakarta "HH:MM" comma-separated, e.g. "09:25,21:25"), as
 * minutes after Jakarta midnight, in order; [] (none set, or none valid): spread by `24 h / perDay` as before.
 */
export function arkMomentSlots(raw: string | undefined): number[] {
    const out = new Set<number>();
    for (const part of (raw ?? "").split(",")) {
        const m = /^\s*(\d{1,2}):(\d{2})\s*$/.exec(part);
        if (!m) continue;
        const h = Number(m[1]), min = Number(m[2]);
        if (h < 24 && min < 60) out.add(h * 60 + min);
    }
    return Array.from(out).sort((a, b) => a - b);
}

/** Its place in an approved batch (`plan.arkQueue`, 1 first), or null: a queued draft waits its turn and never goes stale. */
export function arkMomentQueue(row: Pick<ContentVideoRow, "plan">): number | null {
    const queue = (row.plan as {arkQueue?: unknown} | null)?.arkQueue;
    return typeof queue === "number" && Number.isFinite(queue) ? queue : null;
}

/**
 * The draft to publish now, or why none: the day's allowance (Jakarta day, as the caps count). With `slots`, one
 * at each slot once its time has come (a slot missed is made up at the next run, never two at once); without, at most
 * one each `24 h / perDay` (so 3 a day are 8 h apart). An approved batch's queued drafts first, in their queue order
 * (owner's go, 12-05: tiger, peafowl, wolf, buzzard, heron), then the newest batch's drafts in the order uploaded.
 */
export function nextArkMomentToPublish<T extends Row>(rows: readonly T[], perDay: number, now: number, slots: readonly number[] = []): {row: T} | {row: null; reason: string} {
    if (perDay <= 0) return {row: null, reason: "Ark moments are paused (SOCIAL_ARK_MOMENTS_PER_DAY is 0)"};
    const moments = rows.filter((row) => isArkMomentRow(row) && !row.archived_at);
    const published = moments.filter((row) => row.published_at).map((row) => Date.parse(row.published_at!)).filter(Number.isFinite);
    const today = jakartaDay(now);
    const todayCount = published.filter((ms) => jakartaDay(ms) === today).length;
    if (todayCount >= perDay) return {row: null, reason: `${todayCount} Ark moment(s) published today (of ${perDay})`};
    const last = published.length ? Math.max(...published) : 0;
    if (slots.length) {
        const minute = Math.floor(((now + JAKARTA_MS) % 86_400_000) / 60_000);
        const due = Math.min(slots.filter((slot) => slot <= minute).length, perDay);
        if (todayCount >= due) {
            const next = slots.find((slot) => slot > minute);
            return {row: null, reason: `${todayCount} of today's ${due} slot(s) used; next at ${next === undefined ? "tomorrow" : `${String(Math.floor(next / 60)).padStart(2, "0")}:${String(next % 60).padStart(2, "0")}`} WIB`};
        }
        // (Never two in one run: a slot missed is made up at the next run, an hour or two on.)
        if (now - last < 90 * 60_000) return {row: null, reason: `The last Ark moment was published ${Math.round((now - last) / 60_000)} min ago`};
    } else {
        const gap = (24 * 3_600_000) / perDay;
        if (now - last < gap) return {row: null, reason: `The last Ark moment was published ${Math.round((now - last) / 60_000)} min ago (one each ${Math.round(gap / 3_600_000)} h)`};
    }
    const ready = moments.filter((row) => !row.published_at && row.status === "ready" && row.video_path);
    const queued = ready.filter((row) => arkMomentQueue(row) !== null).sort((a, b) => arkMomentQueue(a)! - arkMomentQueue(b)! || a.created_at.localeCompare(b.created_at));
    if (queued[0]) return {row: queued[0]};
    const drafts = ready
        .filter((row) => now - Date.parse(row.created_at) <= ARK_MOMENT_DRAFT_HOURS * 3_600_000)
        // The newest batch first (its day), and in it the order it was uploaded in: best first.
        .sort((a, b) => jakartaDay(Date.parse(b.created_at)).localeCompare(jakartaDay(Date.parse(a.created_at))) || a.created_at.localeCompare(b.created_at));
    return drafts[0] ? {row: drafts[0]} : {row: null, reason: "No fresh Ark moment drafts"};
}

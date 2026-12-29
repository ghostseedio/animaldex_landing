/**
 * The weekly look at the pages we changed for search: clicks before and after, beside similar pages nobody touched.
 * The whole site is growing, so a rise alone proves nothing; what counts is a page against its own kind.
 * Pure, so the windows and the verdicts are tested. The numbers come from Search Console and web_funnel_events when
 * /admin/changed-pages is opened. This repository is public: no numbers in here.
 */
import {addDays, daysBetween} from "@/lib/product-analytics";

export type ChangedPageGroup = "list" | "matchup" | "article" | "lesson";
/** `path` is the English address; the other languages of the page count with it. One with a slug of its own is an entry of its own. */
export type ChangedPage = {path: string; group: ChangedPageGroup; changedOn: string; what: string; isNew?: true};
export type DayRange = {from: string; to: string};
export type PageClicks = {page: string; clicks: number; impressions: number; position: number};
export type StoreTap = {path: string | null; visitor_hash: string; created_at: string};
export type Measure = {days: number; clicks: number; impressions: number; position: number | null; taps: number};
export type Verdict = "early" | "new" | "few" | "harm" | "down" | "same" | "better";
export type ChangedPageRow = ChangedPage & {before: Measure; after: Measure; change: number | null; similar: number | null; firstCheck: string; secondCheck: string; verdict: Verdict};
export type ChangedPagesReport = {baseline: DayRange; lastDay: string; rows: ChangedPageRow[]; apart: {path: string; before: Measure; after: Measure; change: number | null}[]};

/** Four whole weeks, so that every weekday counts the same. */
export const WINDOW_DAYS = 28;
export const FIRST_CHECK_DAYS = 28;
export const SECOND_CHECK_DAYS = 56;
/** Fewer clicks than this in both windows is chance, not a result. */
const TOO_FEW_CLICKS = 20;

export const GROUP_PREFIX: Record<ChangedPageGroup, string> = {list: "/tier-list/", matchup: "/comparisons/", article: "/blog/", lesson: "/animal-powers/"};

/** "/id/tier-list/x/" and "https://…/tier-list/x#app_store" are the page "/tier-list/x". */
export function pageOf(raw: string | null | undefined): string {
    const path = (raw ?? "").replace(/^https?:\/\/[^/]+/, "").split(/[?#]/)[0].replace(/^\/[a-z]{2}(?=\/|$)/, "").replace(/\/+$/, "");
    return path || "/";
}

/** The last four weeks since the change, shorter while the change is young; null on its first day. */
export function afterWindow(changedOn: string, lastDay: string): DayRange | null {
    const start = addDays(changedOn, 1);
    const from = daysBetween(start, lastDay) >= WINDOW_DAYS ? addDays(lastDay, 1 - WINDOW_DAYS) : start;
    return daysBetween(from, lastDay) >= 0 ? {from, to: lastDay} : null;
}

export const rangeKey = (range: DayRange) => `${range.from}|${range.to}`;
const daysOf = (range: DayRange | null) => (range ? daysBetween(range.from, range.to) + 1 : 0);

function measure(paths: ReadonlySet<string>, range: DayRange | null, clicks: readonly PageClicks[], taps: readonly StoreTap[], dayOf: (time: string) => string): Measure {
    const rows = clicks.filter((row) => paths.has(pageOf(row.page)));
    const impressions = rows.reduce((sum, row) => sum + row.impressions, 0);
    const people = new Set(range ? taps.filter((tap) => paths.has(pageOf(tap.path)) && dayOf(tap.created_at) >= range.from && dayOf(tap.created_at) <= range.to).map((tap) => `${pageOf(tap.path)} ${tap.visitor_hash}`) : []);

    return {
        days: daysOf(range),
        clicks: rows.reduce((sum, row) => sum + row.clicks, 0),
        impressions,
        position: impressions > 0 ? Math.round((rows.reduce((sum, row) => sum + row.position * row.impressions, 0) / impressions) * 10) / 10 : null,
        taps: people.size
    };
}

/** How the clicks a day moved, as a share: -0.25 is a quarter fewer. Null where there is nothing to compare. */
export function changeOf(before: Measure, after: Measure): number | null {
    if (before.clicks === 0 || before.days === 0 || after.days === 0) return null;
    return after.clicks / after.days / (before.clicks / before.days) - 1;
}

/**
 * The rule set before the changes went live: more than 20 % fewer clicks while similar pages hold steady means the old
 * version comes back. Nothing is judged before four whole weeks.
 */
export function verdictOf(page: {isNew?: true}, before: Measure, after: Measure, change: number | null, similar: number | null): Verdict {
    if (page.isNew) return "new";
    if (after.days < FIRST_CHECK_DAYS) return "early";
    if (Math.max(before.clicks, after.clicks) < TOO_FEW_CLICKS || change === null) return "few";
    if (change < -0.2) return similar !== null && similar < -0.1 ? "down" : "harm";
    return change - (similar ?? 0) > 0.2 ? "better" : "same";
}

export function changedPagesReport(input: {
    pages: readonly ChangedPage[];
    apart: readonly string[];
    baseline: DayRange;
    lastDay: string;
    /** Clicks per page for the baseline and for every `afterWindow`, by `rangeKey`. */
    clicks: ReadonlyMap<string, readonly PageClicks[]>;
    taps: readonly StoreTap[];
    dayOf: (time: string) => string;
}): ChangedPagesReport {
    const {pages, apart, baseline, lastDay, clicks, taps, dayOf} = input;
    const before = clicks.get(rangeKey(baseline)) ?? [];
    const touched = new Set([...pages.map((page) => pageOf(page.path)), ...apart]);
    const seenBefore = Array.from(new Set(before.filter((row) => row.impressions > 0).map((row) => pageOf(row.page))));
    const on = (paths: ReadonlySet<string>, range: DayRange | null) => measure(paths, range, range ? clicks.get(rangeKey(range)) ?? [] : [], taps, dayOf);

    const rows = pages.map((page): ChangedPageRow => {
        const window = afterWindow(page.changedOn, lastDay);
        const self = new Set([pageOf(page.path)]);
        // The same kind of page, there before and not touched since. A page born later would look like growth.
        const others = new Set(seenBefore.filter((path) => path.startsWith(GROUP_PREFIX[page.group]) && !touched.has(path)));
        const [then, now] = [on(self, baseline), on(self, window)];
        const [change, similar] = [changeOf(then, now), changeOf(on(others, baseline), on(others, window))];

        return {...page, before: then, after: now, change, similar, firstCheck: addDays(page.changedOn, FIRST_CHECK_DAYS), secondCheck: addDays(page.changedOn, SECOND_CHECK_DAYS), verdict: verdictOf(page, then, now, change, similar)};
    });
    const latest = pages.map((page) => page.changedOn).sort().at(-1);
    const apartWindow = latest ? afterWindow(latest, lastDay) : null;

    return {
        baseline,
        lastDay,
        rows,
        apart: apart.map((path) => {
            const [then, now] = [on(new Set([path]), baseline), on(new Set([path]), apartWindow)];
            return {path, before: then, after: now, change: changeOf(then, now)};
        })
    };
}

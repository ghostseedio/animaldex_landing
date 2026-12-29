import {NextRequest, NextResponse} from "next/server";
import {loadLastFinalDay, loadSectionClicks} from "@/app/api/admin/growth/_lib/search-console";
import {fetchRows} from "@/app/api/admin/growth/_lib/rows";
import {BASELINE, CHANGED_PAGES, COUNTED_APART} from "@/data/changed-pages";
import {afterWindow, changedPagesReport, GROUP_PREFIX, rangeKey, type ChangedPagesReport, type DayRange, type PageClicks, type StoreTap} from "@/lib/changed-pages";
import {addDays, dayKeyOf, dayStartMs} from "@/lib/product-analytics";
import {isSupportAdminRequestAuthorized} from "@/lib/support-admin-auth";

const SECTIONS = Object.values(GROUP_PREFIX);
/** The languages a counted page can stand in: English, Indonesian, and Portuguese for the one list that has it. */
const LANGUAGES = ["", "/id", "/pt"];
/** Google counts once a day and the database is small: one reading serves for an hour. */
const KEEP_MS = 60 * 60_000;
let kept: {at: number; report: ChangedPagesReport; note: string | null} | null = null;

/** Store taps on the pages of these sections. Only counts leave this route, never a visitor's hash. */
async function loadStoreTaps(range: DayRange): Promise<StoreTap[]> {
    const [start, end] = [range.from, addDays(range.to, 1)].map((day) => encodeURIComponent(new Date(dayStartMs(day)).toISOString()));
    const paths = SECTIONS.flatMap((section) => LANGUAGES.map((language) => `path.like.${language}${section}*`)).join(",");
    return fetchRows<StoreTap>("web_funnel_events", `select=path,visitor_hash,created_at&event=eq.store_click&created_at=gte.${start}&created_at=lt.${end}&or=(${paths})&order=created_at.asc`);
}

async function readReport() {
    const lastDay = await loadLastFinalDay();
    if (!lastDay) throw new Error("Google has no finished day yet; try again tomorrow.");
    const ranges = new Map<string, DayRange>([[rangeKey(BASELINE), BASELINE]]);
    for (const page of CHANGED_PAGES) {
        const window = afterWindow(page.changedOn, lastDay);
        if (window) ranges.set(rangeKey(window), window);
    }
    const windows = Array.from(ranges.entries());
    let note: string | null = null;
    const [clicks, taps] = await Promise.all([
        Promise.all(windows.map(async ([key, range]): Promise<[string, PageClicks[]]> => [key, await loadSectionClicks(range.from, range.to, SECTIONS)])),
        loadStoreTaps({from: BASELINE.from, to: lastDay > BASELINE.to ? lastDay : BASELINE.to}).catch((error: unknown) => {
            note = `Store taps could not be read: ${error instanceof Error ? error.message.slice(0, 160) : "unknown error"}`;
            return [] as StoreTap[];
        })
    ]);

    return {report: changedPagesReport({pages: CHANGED_PAGES, apart: COUNTED_APART, baseline: BASELINE, lastDay, clicks: new Map(clicks), taps, dayOf: dayKeyOf}), note};
}

/** The weekly table of the pages changed for search (src/lib/changed-pages.ts). Admin only. */
export async function GET(request: NextRequest) {
    if (!(await isSupportAdminRequestAuthorized(request))) return NextResponse.json({error: "Unauthorized"}, {status: 401});
    try {
        if (!kept || Date.now() - kept.at > KEEP_MS) kept = {at: Date.now(), ...(await readReport())};
        return NextResponse.json({ok: true, report: kept.report, note: kept.note});
    } catch (error) {
        return NextResponse.json({error: error instanceof Error ? error.message : "Unable to load the changed pages"}, {status: 500});
    }
}

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

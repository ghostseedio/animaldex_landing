import {getSupabaseHeaders, getSupabasePublicKey, getSupabaseUrl} from "@/lib/supabase-http";

/**
 * How often the reply with helplines was shown, for every year that is over: the yearly report on the AI and safety page (Oregon SB 1546
 * sec. 1(5), Washington HB 2225 sec. 5(3)). The database gives the number to anybody, and none for a year that still runs.
 */
const FIRST_YEAR = 2026;
const PLACE = "{{crisis_replies}}";

export type YearOfReplies = {count: number; counted_from: string};

async function readYear(year: number): Promise<YearOfReplies | null> {
    const url = getSupabaseUrl();
    const key = getSupabasePublicKey();
    if (!url || !key) return null;
    try {
        const response = await fetch(`${url}/rest/v1/rpc/safety_crisis_count_v1?p_year=${year}`, {
            headers: getSupabaseHeaders(key),
            next: {revalidate: 3600},
            signal: AbortSignal.timeout(5_000)
        });
        const row = response.ok ? await response.json() as Partial<YearOfReplies> | null : null;
        return typeof row?.count === "number" && typeof row.counted_from === "string" ? {count: row.count, counted_from: row.counted_from} : null;
    } catch {
        return null;
    }
}

function yearLine(year: number, replies: YearOfReplies | null): string {
    if (!replies) return `- **In ${year}:** we can't show the number right now. Please come back in an hour.`;
    const times = replies.count === 1 ? "once" : `${replies.count.toLocaleString("en-US")} times`;
    const from = new Date(replies.counted_from).toLocaleDateString("en-US", {year: "numeric", month: "long", day: "numeric", timeZone: "UTC"});
    return `- **In ${year}:** ${times}.${replies.counted_from === `${year}-01-01` ? "" : ` We have counted since ${from}, when this reply started.`}`;
}

/** The page's text with the numbers in it, the newest year first. */
export async function safetyPageText(page: string, now = new Date(), read: (year: number) => Promise<YearOfReplies | null> = readYear): Promise<string> {
    const lines: Promise<string>[] = [];
    for (let year = now.getUTCFullYear() - 1; year >= FIRST_YEAR; year--) lines.push(read(year).then((replies) => yearLine(year, replies)));
    const report = lines.length > 0 ? (await Promise.all(lines)).join("\n") : `- The number for ${FIRST_YEAR} comes here on January 1, ${FIRST_YEAR + 1}.`;
    return page.replace(PLACE, () => report);
}

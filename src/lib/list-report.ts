/** The pure half of the weekly list report (scripts/seo/list-report.ts). */

export type Week = {from: string; to: string};

const DAY = 86_400_000;
const iso = (time: number) => new Date(time).toISOString().slice(0, 10);

/** Monday to Monday: the week starting on `monday`, else the last full one (by the Jakarta calendar). */
export function lastFullWeek(monday?: string | null, now = new Date()): Week {
    let start: number;
    if (monday) {
        start = Date.parse(`${monday}T00:00:00Z`);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(monday) || Number.isNaN(start) || new Date(start).getUTCDay() !== 1) throw new Error(`--week must be a Monday, as YYYY-MM-DD: ${monday}`);
    } else {
        const today = Date.parse(`${iso(now.getTime() + 7 * 3_600_000)}T00:00:00Z`);
        start = today - ((new Date(today).getUTCDay() + 6) % 7) * DAY - 7 * DAY;
    }
    return {from: iso(start), to: iso(start + 7 * DAY)};
}

/** A CSV as rows of cells; lines starting with # (GA4's header notes) and empty lines are skipped. */
export function parseCsv(text: string): string[][] {
    return text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((line) => line.trim() && !line.startsWith("#")).map((line) => {
        const cells: string[] = [];
        let cell = "";
        let quoted = false;
        for (let index = 0; index < line.length; index++) {
            const char = line[index];
            if (quoted) {
                if (char === "\"" && line[index + 1] === "\"") { cell += "\""; index++; } else if (char === "\"") quoted = false;
                else cell += char;
            } else if (char === "\"") quoted = true;
            else if (char === "," || char === "\t") { cells.push(cell.trim()); cell = ""; } else cell += char;
        }
        cells.push(cell.trim());
        return cells;
    });
}

function column(header: string[], pattern: RegExp) {
    return header.findIndex((name) => pattern.test(name.toLowerCase()));
}

const number = (cell: string | undefined) => {
    const value = Number((cell ?? "").replace(/[,\s]/g, ""));
    return cell && Number.isFinite(value) ? value : null;
};

/** `unknown`: taps recorded before the store was kept. */
export type Taps = {android: number; iphone: number; unknown?: number};

/** The rows of scripts/seo/list-report.sql: a count per list of sign-ups, and of people who tapped each store. */
export function ownByList(rows: ReadonlyArray<{kind: string; list: string; n: number}>): {signups: Map<string, number>; taps: Map<string, Taps>} {
    const signups = new Map<string, number>();
    const taps = new Map<string, Taps>();
    for (const row of rows) {
        if (row.kind === "signups") signups.set(row.list, row.n);
        else if (row.kind === "app_store" || row.kind === "google_play") {
            const entry = taps.get(row.list) ?? {android: 0, iphone: 0};
            entry[row.kind === "app_store" ? "iphone" : "android"] += row.n;
            taps.set(row.list, entry);
        } else if (row.kind === "store_unknown") {
            const entry = taps.get(row.list) ?? {android: 0, iphone: 0};
            entry.unknown = (entry.unknown ?? 0) + row.n;
            taps.set(row.list, entry);
        }
    }
    return {signups, taps};
}

export type AppleRow = {units: number | null; views: number | null};

export function appleByList(csv: string, campaigns: Record<string, string>): Map<string, AppleRow> {
    const [header = [], ...rows] = parseCsv(csv);
    const campaign = column(header, /campaign/);
    const units = column(header, /app units|first.time downloads|downloads/);
    const views = column(header, /product page views|taps/);
    if (campaign < 0 || (units < 0 && views < 0)) throw new Error("The App Store Connect file needs a Campaign column and App Units or Product Page Views");
    const byToken = new Map(Object.entries(campaigns).map(([list, token]) => [token, list]));
    const out = new Map<string, AppleRow>();
    for (const row of rows) {
        const list = byToken.get((row[campaign] ?? "").trim());
        if (list) out.set(list, {units: number(row[units]), views: number(row[views])});
    }
    return out;
}

export function listReportTable(input: {
    week: Week;
    lists: readonly string[];
    signups: Map<string, number>;
    taps: Map<string, Taps>;
    apple: Map<string, AppleRow> | null;
}): string {
    const unknown = "not known";
    const early = Array.from(input.taps.values()).reduce((sum, taps) => sum + (taps.unknown ?? 0), 0);
    const lines = [
        `# Lists, week of ${input.week.from} (to ${input.week.to}, Asia/Jakarta)`,
        "",
        "Taps: people who tapped a store button, our own count (none before the offer's release says which store). Sign-ups: our accounts, Android only, testers left out.",
        "Apple's columns are Apple's own campaign numbers (a list shows there only from 5 installs by different Apple accounts);",
        "they are not sign-ups and are not added to ours.",
        "",
        "| List | Taps Android | Taps iPhone | Sign-ups Android | Sign-ups iPhone | Apple: page views | Apple: app units |",
        "|---|--:|--:|--:|--:|--:|--:|"
    ];
    const total = {android: 0, iphone: 0, signups: 0};
    for (const list of input.lists) {
        const taps = input.taps.get(list) ?? {android: 0, iphone: 0};
        const apple = input.apple?.get(list);
        const signups = input.signups.get(list) ?? 0;
        // Apple lists a campaign only once 5 different Apple accounts have installed through it, so one that is
        // not in its file had fewer than that: never 0.
        const units = input.apple && !apple ? "fewer than 5" : apple?.units ?? unknown;
        total.android += taps.android;
        total.iphone += taps.iphone;
        total.signups += signups;
        lines.push(`| ${list} | ${taps.android} | ${taps.iphone} | ${signups} | ${unknown} | ${apple?.views ?? unknown} | ${units} |`);
    }
    lines.push(`| **All lists** | ${total.android} | ${total.iphone} | ${total.signups} | ${unknown} | | |`);
    if (early) {
        const byList = Array.from(input.taps).filter(([, taps]) => taps.unknown).map(([list, taps]) => `${list} ${taps.unknown}`);
        lines.push("", `Also ${early} with no store recorded (before the store was kept): ${byList.join(", ")}.`);
    }
    return `${lines.join("\n")}\n`;
}

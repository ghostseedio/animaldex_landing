/** The pure half of the weekly report (scripts/seo/list-report.ts). */

export type Period = {from: string; to: string};
export type Windows = {last: Period; before: Period};

const DAY = 86_400_000;
const iso = (time: number) => new Date(time).toISOString().slice(0, 10);

/** The last 7 full days before `to` (today by the Jakarta calendar), and the 7 before them. `to` itself is not counted. */
export function reportWindows(to?: string | null, now = new Date()): Windows {
    const day = to || iso(now.getTime() + 7 * 3_600_000);
    const end = Date.parse(`${day}T00:00:00Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(end) || iso(end) !== day) throw new Error(`--to must be a day, as YYYY-MM-DD: ${day}`);
    return {last: {from: iso(end - 7 * DAY), to: day}, before: {from: iso(end - 14 * DAY), to: iso(end - 7 * DAY)}};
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

export type Section = "list" | "matchup";
/** One row of scripts/seo/list-report.sql: a count of people, never a person. */
export type ReportRow = {section: string; page: string; period: string; kind: string; n: number};
/** `unknown`: taps kept before the store was. */
export type Counts = {android: number; iphone: number; unknown: number; signups: number};
export type PageCounts = {last: Counts; before: Counts};

const none = (): Counts => ({android: 0, iphone: 0, unknown: 0, signups: 0});
const FIELD: Record<string, keyof Counts> = {google_play: "android", app_store: "iphone", store_unknown: "unknown", signups: "signups"};

export function countsByPage(rows: readonly ReportRow[]): Record<Section, Map<string, PageCounts>> {
    const out: Record<Section, Map<string, PageCounts>> = {list: new Map(), matchup: new Map()};
    for (const row of rows) {
        const field = FIELD[row.kind];
        if (!field || (row.section !== "list" && row.section !== "matchup") || (row.period !== "last" && row.period !== "before")) continue;
        const counts = out[row.section].get(row.page) ?? {last: none(), before: none()};
        counts[row.period][field] += row.n;
        out[row.section].set(row.page, counts);
    }
    return out;
}

export type AppleRow = {units: number | null; views: number | null};

/** App Store Connect's Campaigns export, by campaign name. */
export function appleByCampaign(csv: string): Map<string, AppleRow> {
    const [header = [], ...rows] = parseCsv(csv);
    const campaign = column(header, /campaign/);
    const units = column(header, /app units|first.time downloads|downloads/);
    const views = column(header, /product page views|taps/);
    if (campaign < 0 || (units < 0 && views < 0)) throw new Error("The App Store Connect file needs a Campaign column and App Units or Product Page Views");
    return new Map(rows.map((row) => [(row[campaign] ?? "").trim(), {units: number(row[units]), views: number(row[views])}]));
}

export function reportText(input: {
    windows: Windows;
    lists: readonly string[];
    counts: Record<Section, Map<string, PageCounts>>;
    apple: Map<string, AppleRow> | null;
    campaignOf: (section: Section, page: string) => string | null;
}): string {
    const {last, before} = input.windows;
    const lastDay = (period: Period) => iso(Date.parse(`${period.to}T00:00:00Z`) - DAY);
    const taps = (counts: Counts) => counts.android + counts.iphone;
    const table = (section: Section, title: string, pages: string[]) => {
        const rows = pages.map((page) => ({page, counts: input.counts[section].get(page) ?? {last: none(), before: none()}}))
            .sort((a, b) => taps(b.counts.last) - taps(a.counts.last) || b.counts.last.signups - a.counts.last.signups || taps(b.counts.before) - taps(a.counts.before) || b.counts.before.signups - a.counts.before.signups);
        const total: PageCounts = {last: none(), before: none()};
        for (const {counts} of rows) for (const period of ["last", "before"] as const) for (const field of Object.values(FIELD)) total[period][field] += counts[period][field];
        const cells = ({last: now, before: then}: PageCounts) => (["android", "iphone", "signups"] as const).map((field) => `${now[field]} | ${then[field]}`).join(" | ");
        // Apple lists a campaign only once 5 different Apple accounts have installed through it, so one that is
        // not in its file had fewer than that: never 0.
        const apple = (page: string) => {
            if (!input.apple) return "";
            const row = input.apple.get(input.campaignOf(section, page) ?? "");
            return ` ${row?.views ?? "not known"} | ${row ? row.units ?? "not known" : "fewer than 5"} |`;
        };
        return [
            `## ${title}`,
            "",
            `| Page | Google Play taps | 7 before | App Store taps | 7 before | Android sign-ups | 7 before |${input.apple ? " Apple: page views | Apple: app units |" : ""}`,
            `|---|--:|--:|--:|--:|--:|--:|${input.apple ? "--:|--:|" : ""}`,
            ...rows.map(({page, counts}) => `| ${page} | ${cells(counts)} |${apple(page)}`),
            `| **All** | ${cells(total)} |${input.apple ? " | |" : ""}`,
            ...(total.last.unknown || total.before.unknown ? ["", `Also taps with no store recorded: ${total.last.unknown} (7 before: ${total.before.unknown}).`] : []),
            ""
        ];
    };
    const known = new Set<string>(["overview", ...input.lists]);
    const matchups = Array.from(input.counts.matchup.keys());
    return `${[
        `# Lists and matchups, ${last.from} to ${lastDay(last)} (7 before: ${before.from} to ${lastDay(before)}), Asia/Jakarta days`,
        "",
        "Taps: people who tapped a store button, counted once per page and store. The All row adds the pages up, so someone who tapped on two pages counts twice.",
        "Sign-ups: new accounts whose Android install came from that page, testers left out. Sign-ups from an iPhone are not known by page: Apple does not tell us.",
        "A matchup had no store button of its own before late December 2026, so an earlier 0 there says nothing.",
        ...(input.apple ? ["Apple's columns are Apple's own campaign numbers for the last 7 days; they are not sign-ups and are not added to ours."] : []),
        "",
        ...table("list", "Lists", ["overview", ...input.lists, ...Array.from(input.counts.list.keys()).filter((page) => !known.has(page))]),
        ...table("matchup", "Matchups", ["overview", ...matchups.filter((page) => page !== "overview")]),
        "Matchups with no tap and no sign-up in either week are left out."
    ].join("\n")}\n`;
}

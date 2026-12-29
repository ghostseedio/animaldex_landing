"use client";

import {useCallback, useEffect, useState} from "react";
import {AdminPage, Alert, Badge, EmptyState, ListSkeleton, PageHeader, RefreshButton, Section, Stat, StatGrid, Table, TD, TH} from "@/components/admin/ui";
import {WINDOW_DAYS, type ChangedPageGroup, type ChangedPageRow, type ChangedPagesReport, type Measure, type Verdict} from "@/lib/changed-pages";

/**
 * The pages changed for search, once a week: Google clicks, clicks per 100 shown and store taps before the change and
 * since, beside similar pages nobody touched. Admin only.
 */

type Payload = {ok?: boolean; error?: string; report: ChangedPagesReport; note: string | null};

const GROUPS: {key: ChangedPageGroup; title: string; similar: string}[] = [
    {key: "list", title: "Lists", similar: "the other lists"},
    {key: "matchup", title: "Matchups", similar: "the other matchups"},
    {key: "article", title: "Articles", similar: "the other articles"},
    {key: "lesson", title: "Lesson pages", similar: "the other lesson pages"},
];

const VERDICTS: Record<Verdict, {label: string; tone: "neutral" | "good" | "warn" | "bad"}> = {
    early: {label: "Too early", tone: "neutral"},
    new: {label: "New page", tone: "neutral"},
    few: {label: "Too few clicks", tone: "neutral"},
    harm: {label: "Put the old one back?", tone: "bad"},
    down: {label: "Down like the others", tone: "warn"},
    same: {label: "Like the others", tone: "neutral"},
    better: {label: "Better than the others", tone: "good"},
};

const day = (key: string) => new Date(`${key}T00:00:00Z`).toLocaleDateString("en-GB", {day: "numeric", month: "short", timeZone: "UTC"});
const number = (value: number, digits = 1) => value.toLocaleString("en-US", {maximumFractionDigits: digits});
const perDay = (value: number, days: number) => (days > 0 ? number(value / days) : "—");
const perHundred = (measure: Measure) => (measure.impressions > 0 ? number((measure.clicks / measure.impressions) * 100) : "—");
const percent = (share: number | null) => (share === null ? "—" : `${share > 0 ? "+" : ""}${Math.round(share * 100)}%`);

/** "4.1 → 5.0": before, then since the change. */
function Pair({before, after}: {before: string; after: string}) {
    return <><span className="text-ink-500">{before}</span> → <span className="font-bold text-white">{after}</span></>;
}

function Numbers({before, after}: {before: Measure; after: Measure}) {
    return (
        <>
            <TD numeric><Pair before={perDay(before.clicks, before.days)} after={perDay(after.clicks, after.days)} /></TD>
            <TD numeric><Pair before={perHundred(before)} after={perHundred(after)} /></TD>
            <TD numeric><Pair before={before.position === null ? "—" : number(before.position)} after={after.position === null ? "—" : number(after.position)} /></TD>
            <TD numeric><Pair before={number(before.taps, 0)} after={number(after.taps, 0)} /></TD>
        </>
    );
}

function Heads({children}: {children?: React.ReactNode}) {
    return (
        <thead>
            <tr>
                <TH>Page</TH>
                <TH numeric>Clicks a day</TH>
                <TH numeric>Clicks per 100 shown</TH>
                <TH numeric>Place in Google</TH>
                <TH numeric>Store taps</TH>
                <TH numeric>Change</TH>
                {children}
            </tr>
        </thead>
    );
}

function PageRow({row}: {row: ChangedPageRow}) {
    const verdict = VERDICTS[row.verdict];

    return (
        <tr>
            <TD className="min-w-[16rem]">
                <a href={row.path} target="_blank" rel="noopener noreferrer" className="font-bold text-white underline-offset-2 hover:underline">{row.path}</a>
                <p className="mt-0.5 text-[11px] leading-4 text-ink-500">{row.what}. Live since {day(row.changedOn)}, checks on {day(row.firstCheck)} and {day(row.secondCheck)}.</p>
            </TD>
            <Numbers before={row.before} after={row.after} />
            <TD numeric className={row.change !== null && row.change < -0.2 ? "font-bold text-red-300" : undefined}>{percent(row.change)}</TD>
            <TD numeric>{percent(row.similar)}</TD>
            <TD><Badge tone={verdict.tone}>{verdict.label}</Badge></TD>
        </tr>
    );
}

export default function AdminChangedPagesClient() {
    const [report, setReport] = useState<ChangedPagesReport | null>(null);
    const [note, setNote] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [loading, setLoading] = useState(true);

    const load = useCallback(async () => {
        setLoading(true);
        try {
            const response = await fetch("/api/admin/changed-pages", {cache: "no-store"});
            const payload = (await response.json()) as Payload;
            if (!response.ok || !payload.ok) throw new Error(payload.error || `Request failed (${response.status})`);
            setReport(payload.report);
            setNote(payload.note);
            setError(null);
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : "Could not load the changed pages");
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void load();
    }, [load]);

    const rows = report?.rows ?? [];
    const waiting = loading && !report;
    const next = rows.flatMap((row) => [row.firstCheck, row.secondCheck]).filter((key) => report && key > report.lastDay).sort()[0];
    const [harmed, better] = (["harm", "better"] as const).map((verdict) => rows.filter((row) => row.verdict === verdict).length);

    return (
        <AdminPage width="wide">
            <PageHeader
                eyebrow="Growth"
                title="Changed pages"
                description={`Google clicks before a page was changed and in the last ${WINDOW_DAYS} days since, beside similar pages nobody touched. The site grows as a whole, so only the difference to similar pages says something.`}
                meta={report ? `Before: ${day(report.baseline.from)} to ${day(report.baseline.to)} · Google has counted up to ${day(report.lastDay)}` : null}
                actions={<RefreshButton loading={loading} onClick={() => void load()} />}
            />

            {error ? <Alert tone="bad" title="Could not load" className="mt-6">{error}</Alert> : null}
            {note ? <Alert tone="warn" title="Part of the numbers is missing" className="mt-6">{note}</Alert> : null}

            <Section>
                <StatGrid>
                    <Stat label="Changed pages" value={rows.length} loading={waiting} />
                    <Stat label="Next check" value={next ? day(next) : "—"} hint="28 and 56 days after a change" loading={waiting} />
                    <Stat label="Worse than similar pages" value={harmed} tone={harmed > 0 ? "bad" : undefined} hint="More than 20% fewer clicks while similar pages hold steady" loading={waiting} />
                    <Stat label="Better than similar pages" value={better} tone={better > 0 ? "good" : undefined} loading={waiting} />
                </StatGrid>
            </Section>

            {waiting ? <Section><ListSkeleton rows={6} /></Section> : null}
            {report && rows.length === 0 ? <Section><EmptyState title="No changed pages yet" description="Pages are listed in src/data/changed-pages.ts when a change goes live." /></Section> : null}

            {GROUPS.map((group) => {
                const own = rows.filter((row) => row.group === group.key);

                return own.length === 0 ? null : (
                    <Section key={group.key} title={group.title} description={`Similar pages: ${group.similar} that were there before and not changed.`}>
                        <Table minWidth={1020}>
                            <Heads><TH numeric>Similar pages</TH><TH>Result</TH></Heads>
                            <tbody>{own.map((row) => <PageRow key={row.path} row={row} />)}</tbody>
                        </Table>
                    </Section>
                );
            })}

            {report && report.apart.length > 0 ? (
                <Section title="Counted apart" description="Left as they are on purpose. Their searches would hide how the lists are doing.">
                    <Table minWidth={820}>
                        <Heads />
                        <tbody>
                            {report.apart.map((row) => (
                                <tr key={row.path}>
                                    <TD className="font-bold text-white">{row.path}</TD>
                                    <Numbers before={row.before} after={row.after} />
                                    <TD numeric>{percent(row.change)}</TD>
                                </tr>
                            ))}
                        </tbody>
                    </Table>
                </Section>
            ) : null}
        </AdminPage>
    );
}

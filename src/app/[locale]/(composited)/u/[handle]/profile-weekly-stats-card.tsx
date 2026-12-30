import type {ProfileStatsWeek} from "@/data/profile-authenticated";
import type {CompanionWords} from "@/lib/companion-bond";
import {fillProfileWords, PAGE_PROFILE_WORDS_EN, type PageProfileWords} from "@/lib/page-profile-words";

const NEON = "#A7F432";

function day(value: string) {
    // The server sends calendar days ("2026-10-05"); read them as local dates.
    const [year, month, date] = value.slice(0, 10).split("-").map(Number);
    return new Date(year, (month ?? 1) - 1, date ?? 1);
}

function rangeLabel(start: string, end: string) {
    const format = (value: string) => day(value).toLocaleDateString(undefined, {month: "short", day: "numeric"});
    return `${format(start)} – ${format(end)}`;
}

function deltaPhrase(delta: number, words: PageProfileWords) {
    if (delta === 0) return words.sameAsLastWeek;
    return fillProfileWords(words.weekVsLastWeek, {delta: delta > 0 ? `+${delta}` : delta});
}

function Figure({title, value, delta, words}: {title: string; value: number; delta: number | null; words: PageProfileWords}) {
    return (
        <div className="min-w-0 flex-1">
            <p className="label-sm">{title}</p>
            <p className="mt-1 text-[28px] font-extrabold leading-none tabular-nums text-white">{value}</p>
            {delta !== null ? (
                <p className="mt-1 flex items-center gap-[3px] text-[11px] text-white/60">
                    {delta !== 0 ? <span aria-hidden="true" className="text-[8px] text-white/60">{delta > 0 ? "▲" : "▼"}</span> : null}
                    {deltaPhrase(delta, words)}
                </p>
            ) : null}
        </div>
    );
}

/**
 * Life Sim's week (contract section 9, item 9): steps taken, the Ark Score
 * change and Powers this week, in place of captures.
 */
function ArkWeek({week, ark, words, pageWords, info}: {week: ProfileStatsWeek; ark: NonNullable<ProfileStatsWeek["ark"]>; words: CompanionWords["ark"]; pageWords: PageProfileWords; info?: React.ReactNode}) {
    // Captures + thrive: this week's Ark Score points (`ark_points_week`, never below 0); v2's world change, or the old sum's, only from an older server.
    const change = ark.worldChange ?? ark.arkScoreChange;
    return (
        <section className="space-y-4 border-b border-white/[0.06] bg-[#12351C]/40 p-4 light:bg-surface-900" data-testid="profile-week-ark">
            <div className="flex items-baseline justify-between gap-2 text-[11px] text-white/60">
                <span className="flex items-center gap-1 tracking-[0.1em]">{pageWords.weekThis}{info}</span>
                <span>{rangeLabel(week.currentStart, week.currentEnd)}</span>
            </div>
            <div className="flex items-start gap-3.5">
                <Figure title={words.weekSteps} value={ark.steps} delta={ark.previousSteps === null ? null : ark.steps - ark.previousSteps} words={pageWords} />
                <span className="h-11 w-px bg-white/10" aria-hidden="true" />
                {/* How it is earned, on hover and to a screen reader: the number alone says nothing. */}
                <div className="min-w-0 flex-1" title={words.scoreHint} data-testid="profile-week-ark-score">
                    <p className="label-sm">{words.weekArkChange}<span className="sr-only">. {words.scoreHint}</span></p>
                    <p className="mt-1 text-[28px] font-extrabold leading-none tabular-nums" style={{color: change < 0 ? "light-dark(#8a5a00, #FFC24B)" : "rgb(var(--c-primary-text-400))"}}>
                        {change > 0 ? `+${change}` : change < 0 ? `\u2212${Math.abs(change)}` : "0"}
                    </p>
                </div>
                <span className="h-11 w-px bg-white/10" aria-hidden="true" />
                <Figure title={words.weekPowers} value={ark.powers} delta={ark.previousPowers === null ? null : ark.powers - ark.previousPowers} words={pageWords} />
            </div>
        </section>
    );
}

/** iOS `ProfileWeeklyStatsCard`: "This Week", drawn entirely from `get_profile_stats_overview`. */
export default function ProfileWeeklyStatsCard({week, arkWords = null, words = PAGE_PROFILE_WORDS_EN, info = null}: {week: ProfileStatsWeek; arkWords?: CompanionWords["ark"] | null; words?: PageProfileWords; /** The ⓘ beside "This week" (R13): the Ark week's only, whose lines say what it counts. */ info?: React.ReactNode}) {
    if (week.ark && arkWords) return <ArkWeek week={week} ark={week.ark} words={arkWords} pageWords={words} info={info} />;
    const hasActivity = week.captures > 0 || week.previousCaptures > 0;
    const peak = Math.max(1, ...week.daily.map((entry) => entry.captures));
    const best = week.daily.reduce<ProfileStatsWeek["daily"][number] | null>((top, entry) => (!top || entry.captures > top.captures ? entry : top), null);
    const today = new Date().toDateString();

    return (
        <section className="space-y-4 border-b border-white/[0.06] bg-[#12351C]/40 p-4 light:bg-surface-900">
            <div className="flex items-baseline justify-between gap-2 text-[11px] text-white/60">
                <span className="tracking-[0.1em]">{words.weekThis}</span>
                <span>{rangeLabel(week.currentStart, week.currentEnd)}</span>
            </div>
            {hasActivity ? (
                <>
                    <div className="flex items-start gap-3.5">
                        <Figure title={words.weekCaptures} value={week.captures} delta={week.captures - week.previousCaptures} words={words} />
                        <span className="h-11 w-px bg-white/10" aria-hidden="true" />
                        <Figure title={words.weekNewSpecies} value={week.newSpecies} delta={week.newSpecies - week.previousNewSpecies} words={words} />
                    </div>
                    <div className="relative flex items-end gap-1.5" role="img" aria-label={words.weekPerDayAria}>
                        <span className="pointer-events-none absolute inset-x-0 bottom-4 h-px bg-white/[0.12]" aria-hidden="true" />
                        {week.daily.map((entry) => {
                            const date = day(entry.date);
                            const isToday = date.toDateString() === today;
                            const labelled = entry.captures > 0 && best?.date === entry.date;
                            return (
                                <div key={entry.date} className="flex flex-1 flex-col items-center gap-1.5" title={fillProfileWords(entry.captures === 1 ? words.weekDayOne : words.weekDayOther, {day: date.toLocaleDateString(undefined, {weekday: "long"}), count: entry.captures})}>
                                    <span className="h-3 text-[11px] text-white/60">{labelled ? entry.captures : ""}</span>
                                    <span className="flex h-[68px] items-end">
                                        {entry.captures > 0 ? (
                                            <span
                                                className="block w-[18px] "
                                                style={{
                                                    height: Math.max(6, (entry.captures / peak) * 68),
                                                    backgroundImage: `linear-gradient(to bottom, ${NEON}${isToday ? "FA" : "CC"}, ${NEON}${isToday ? "B3" : "7A"})`
                                                }}
                                            />
                                        ) : null}
                                    </span>
                                    <span className={`h-4 text-[11px] ${isToday ? "text-white" : "text-white/60"}`}>
                                        {date.toLocaleDateString(undefined, {weekday: "narrow"})}
                                    </span>
                                </div>
                            );
                        })}
                    </div>
                    {week.collectorPoints > 0 ? (
                        <p className="text-[11px] text-white/60">{fillProfileWords(words.weekCollectorPoints, {count: week.collectorPoints})}</p>
                    ) : null}
                </>
            ) : (
                <p className="py-1 text-sm text-white/60">{words.weekNothing}</p>
            )}
        </section>
    );
}

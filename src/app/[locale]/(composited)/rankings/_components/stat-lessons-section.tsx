import Link from "@/app/[locale]/_components/link";
import type {ScopedTranslator} from "@/loaders/translation";
import {START_COLLECTION_HREF} from "@/data/public-navigation";
import StatLessonExplainer from "@/app/[locale]/(composited)/rankings/_components/stat-lesson-explainer";
import {STAT_LESSONS, type StatLessonKey, getStatLesson} from "@/lib/stat-lessons";

export type StatLessonText = {
    name: string;
    question: string;
    recorded: string;
    high: string;
    low: string;
};

export const FIVE_STATS_ANCHOR = "five-stats";

/** Every stat's copy from `rankings.statLessons.stats`. */
export function buildStatLessonText(t: ScopedTranslator): Record<StatLessonKey, StatLessonText> {
    return Object.fromEntries(STAT_LESSONS.map((lesson) => [lesson.key, {
        name: t(`statLessons.stats.${lesson.key}.name`),
        question: t(`statLessons.stats.${lesson.key}.question`),
        recorded: t(`statLessons.stats.${lesson.key}.recorded`),
        high: t(`statLessons.stats.${lesson.key}.high`),
        low: t(`statLessons.stats.${lesson.key}.low`)
    }])) as Record<StatLessonKey, StatLessonText>;
}

/** The hub's five stats: one fold a stat, the first open, with an animal at each end of its scale; then how they are recorded. */
export function StatLessonsSection({t}: {t: ScopedTranslator}) {
    const text = buildStatLessonText(t);

    return (
        <section id={FIVE_STATS_ANCHOR} className="flex scroll-mt-24 flex-col gap-8" aria-labelledby="five-stats-title">
            <div>
                <h2 id="five-stats-title" className="part-title max-w-3xl">{t("statLessons.title")}</h2>
                <p className="part-intro">{t("statLessons.description")}</p>
            </div>

            <div className="max-w-3xl">
                <h3 className="part-title-sm">{t("statLessons.readsTitle")}</h3>
                <div className="mt-3 border-t border-white/10">
                    {STAT_LESSONS.map((lesson, index) => (
                        <details key={lesson.key} name={FIVE_STATS_ANCHOR} open={index === 0} className="fold">
                            <summary>
                                <h3>
                                    {text[lesson.key].name} <span className="label-sm">{lesson.shortTitle}</span>
                                    <span className="mt-0.5 block text-[0.9375rem] font-normal leading-5 text-ink-300">{text[lesson.key].question}</span>
                                </h3>
                            </summary>
                            <div className="pt-2">
                                <StatLessonExplainer
                                    lesson={lesson}
                                    high={text[lesson.key].high}
                                    low={text[lesson.key].low}
                                    highLabel={t("statLessons.highLabel")}
                                    lowLabel={t("statLessons.lowLabel")}
                                />
                                <p className="mt-4 text-[0.9375rem] leading-6 text-ink-300">{text[lesson.key].recorded}</p>
                            </div>
                        </details>
                    ))}
                    <details className="fold">
                        <summary><h2>{t("statLessons.sectionTitle")}</h2></summary>
                        <div className="flex flex-col gap-3">
                            <p>{t("statLessons.sectionDescription")}</p>
                            <h3 className="font-semibold text-white">{t("statLessons.recordedTitle")}</h3>
                            <p>{t("statLessons.recordedOne")}</p>
                            <p>{t("statLessons.recordedTwo")}</p>
                        </div>
                    </details>
                </div>
            </div>

            {/* Where the five stats live: your own collection. */}
            <div className="flex flex-col items-start">
                <h3 className="part-title-sm">{t("ctaTitle")}</h3>
                <p className="part-intro">{t("ctaDescription")}</p>
                <Link href={START_COLLECTION_HREF} className="btn btn-second mt-4">{t("ctaButton")}</Link>
            </div>
        </section>
    );
}

/**
 * On a tier list: the stat the list leans on, read as a lesson, with the other
 * four a link away. A list that measures something the five stats don't
 * shows all five briefly instead.
 */
export function RankingStatLessonSection({t, stat, subject}: {t: ScopedTranslator; stat: StatLessonKey | null; subject: string}) {
    const text = buildStatLessonText(t);
    const highLabel = t("statLessons.highLabel");
    const lowLabel = t("statLessons.lowLabel");
    const lesson = stat ? getStatLesson(stat) : null;
    const name = lesson ? text[lesson.key].name.toLowerCase() : "";
    const others = STAT_LESSONS.filter((item) => item !== lesson);

    return (
        <section aria-labelledby="ranking-stat-lesson-title">
            <h2 id="ranking-stat-lesson-title" className="part-title">
                {lesson ? t("statLessons.listTitle", {stat: name}) : t("statLessons.listGenericTitle")}
            </h2>
            <p className="part-intro">
                {lesson ? t("statLessons.listDescription", {stat: name}) : t("statLessons.listGenericDescription", {subject})}
            </p>
            {lesson ? (
                <div className="mt-6 max-w-[44rem]">
                    <StatLessonExplainer lesson={lesson} high={text[lesson.key].high} low={text[lesson.key].low} highLabel={highLabel} lowLabel={lowLabel} />
                    <p className="mt-4 text-[0.9375rem] leading-6 text-ink-300">{text[lesson.key].recorded}</p>
                    <p className="label mt-6">{t("statLessons.listOtherStats")}</p>
                </div>
            ) : null}
            <dl className={`rows max-w-[44rem] ${lesson ? "mt-2" : "mt-5"} [&>div]:py-3 [&_dd]:text-[0.9375rem] [&_dd]:leading-6 [&_dd]:text-ink-300 [&_dt]:font-semibold [&_dt]:text-white`}>
                {others.map((item) => (
                    <div key={item.key}>
                        <dt>{text[item.key].name} <span className="label-sm">{item.shortTitle}</span></dt>
                        <dd>{text[item.key].question}</dd>
                        {lesson ? null : (
                            <dd>
                                <span className="text-ink-100">{highLabel}:</span> {text[item.key].high.split(".")[0]}.{" "}
                                <span className="text-ink-100">{lowLabel}:</span> {text[item.key].low.split(".")[0]}.
                            </dd>
                        )}
                    </div>
                ))}
            </dl>
            <p className="mt-4"><Link href={`/tier-list#${FIVE_STATS_ANCHOR}`} className="link">{t("statLessons.listSeeAll")}</Link></p>
        </section>
    );
}

import Link from "@/app/[locale]/_components/link";
import HomeArkDay, {type HomeArkDayFrame} from "@/app/[locale]/(composited)/(home)/_components/home-ark-day";
import HomeArkPopulations from "@/app/[locale]/(composited)/(home)/_components/home-ark-populations";
import HomeFoodChains from "@/app/[locale]/(composited)/(home)/_components/home-food-chains";
import HomeLiveNumbers from "@/app/[locale]/(composited)/(home)/_components/home-live-numbers";
import HomeRhythm from "@/app/[locale]/(composited)/(home)/_components/home-rhythm";
import SectionHead from "@/app/[locale]/(composited)/(home)/_components/home-section-head";
import {readArkFoodChainAboard, readArkFoodChainFeatured} from "@/data/ark-food-chain";
import {readHomeRhythmPick} from "@/data/ark-home-rhythm";
import {homeFoodChainCandidates, homeFoodChains} from "@/lib/home-food-chains";
import {arkIconUrl} from "@/ark-scene/placeholder-icon";
import {tideAt, weatherAt} from "@/lib/ark-clock";
import {daylightAt} from "@/lib/ark-daylight";
import {getLocalePath} from "@/lib/site";
import {getScopedTranslator, type ScopedTranslator} from "@/loaders/translation";

/**
 * The Ark's live charts: one shared clock, who eats whom, populations over time, and an animal in rhythm with its
 * nature. They were the landing page's numbered sections until 2026-12-11 (the owner wanted the landing to lead with
 * people's photographs); they live here, on How the Ark works, in the same components with the same words (`landing.*`).
 */

const ART = "/images/home/ark";

/** A day on the Ark: the frames drawn, each at its island hour of 10 November 2026 (island time is UTC). */
const DAY_FRAMES: Array<{key: string; hours: number}> = [
    {key: "0200", hours: 2},
    {key: "0600", hours: 6},
    {key: "1100", hours: 11},
    {key: "1400", hours: 14},
    {key: "1736", hours: 17.6},
    {key: "1824", hours: 18.4},
    {key: "2100", hours: 21}
];
const DAY_AT = Date.UTC(2026, 10, 10);

function islandClock(ms: number, locale: string) {
    return new Intl.DateTimeFormat(locale, {hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "UTC"}).format(new Date(ms));
}

/** The shared clock's words for one frame: its phase of the day, its weather and its tide, at that exact moment. */
function dayFrame(frame: {key: string; hours: number}, t: ScopedTranslator, locale: string): HomeArkDayFrame {
    const ms = DAY_AT + frame.hours * 3_600_000;
    const tide = tideAt(ms);
    const tideKey = tide.height > 0.75 * tide.amplitude ? "high" : tide.height < -0.75 * tide.amplitude ? "low" : tide.rising ? "rising" : "falling";
    const time = islandClock(ms, locale);
    const srcset = (format: string) => [960, 1600].map((width) => `${ART}/day-${frame.key}-${width}.${format} ${width}w`).join(", ");
    return {
        key: frame.key,
        hours: frame.hours,
        time,
        phase: t(`day.phase.${daylightAt(frame.hours).phase}`),
        weather: t(`day.weather.${weatherAt(ms).kind}`),
        tide: t(`day.tide.${tideKey}`),
        alt: t("day.frameAlt", {time}),
        avif: srcset("avif"),
        webp: srcset("webp")
    };
}

/** Called as a function by the (async) page view (`{await ArkLiveBands({locale})}`): this TypeScript has no async JSX components. */
export default async function ArkLiveBands({locale}: {locale: string}) {
    const t = await getScopedTranslator(locale, "landing");
    const dayFrames = DAY_FRAMES.map((frame) => dayFrame(frame, t, locale));
    // Who eats whom, as a picture: three short chains of icons from the stored food links between the animals aboard.
    // (Only animals whose icon art exists: a generic figure in a picture of three reads as broken. One HEAD each, a day.)
    const foodRead = await readArkFoodChainAboard(3600).catch(() => null);
    const foodEntries = foodRead ? await readArkFoodChainFeatured(foodRead, 12).catch(() => []) : [];
    const drawn = new Set((await Promise.all(homeFoodChainCandidates(foodEntries).map((slug) =>
        fetch(arkIconUrl(slug), {method: "HEAD", next: {revalidate: 86_400}}).then((response) => (response.ok ? slug : null)).catch(() => null)
    ))).filter((slug): slug is string => slug !== null));
    const foodChains = homeFoodChains(foodEntries, 3, (species) => drawn.has(species.slug));
    // The rhythm section's animal: a named founder's animal aboard, by the day; none, no section.
    const rhythmPick = await readHomeRhythmPick().catch(() => null);

    return (
        <div lang={locale} dir="ltr" className="bg-canvas-950 pb-24 md:pb-32">
            <div className="mx-auto w-full max-w-[86rem] px-4 md:px-8">
                {/* Who is aboard right now (the public read and the event log). */}
                <section aria-labelledby="ark-live-numbers-title" className="pt-10 md:pt-14">
                    <h2 id="ark-live-numbers-title" className="mb-4 text-[11px] font-bold uppercase tracking-[0.18em] text-ink-300">{t("numbers.title")}</h2>
                    <HomeLiveNumbers
                        locale={locale}
                        words={{
                            title: t("numbers.title"),
                            animals: t("numbers.animals"),
                            species: t("numbers.species"),
                            founders: t("numbers.founders"),
                            births: t("numbers.births"),
                            meals: t("numbers.meals"),
                            extinct: t("numbers.extinct"),
                            populationsLost: t("numbers.populationsLost"),
                            loneLivesOne: t("numbers.loneLivesOne"),
                            loneLivesOther: t("numbers.loneLivesOther"),
                            changeDay: t("numbers.changeDay"),
                            changeWeek: t("numbers.changeWeek"),
                            asOf: t("numbers.asOf"),
                            unavailable: t("numbers.unavailable"),
                            hunts: {firstOn: t("numbers.huntsFirstOn"), firstIn: t("numbers.huntsFirstIn"), nextOn: t("numbers.huntsNextOn"), nextIn: t("numbers.huntsNextIn")},
                            top: t("numbers.top")
                        }}
                    />
                </section>

                <section aria-labelledby="ark-live-day-title" className="pt-24 md:pt-32">
                    <SectionHead id="ark-live-day-title" index="01" eyebrow={t("day.eyebrow")} title={t("day.title")} intro={t("day.intro")} />
                </section>
            </div>
            <div className="mt-10 md:mt-14">
                <HomeArkDay frames={dayFrames} locale={locale} words={{awake: t("day.awake"), awakeLabel: t("day.awakeLabel"), date: t("day.date")}} />
            </div>
            <div className="mx-auto w-full max-w-[86rem] px-4 md:px-8">
                {foodChains.length ? (
                    <section aria-labelledby="ark-live-food-title" className="pt-24 md:pt-32">
                        <SectionHead id="ark-live-food-title" index="02" eyebrow={t("foodChain.eyebrow")} title={t("foodChain.title")} />
                        <div className="mt-10 md:mt-14">
                            <HomeFoodChains chains={foodChains} locale={locale} arkHref={getLocalePath(locale, "/ark")} words={{eats: t("foodChain.eats"), seeInArk: (animal) => t("foodChain.seeInArk", {animal})}} />
                        </div>
                        <p className="mt-10">
                            <Link href="/ark/food-chain" className="inline-flex min-h-11 items-center gap-2 rounded-full border border-primary-200/60 px-5 text-sm font-bold text-white transition-colors hover:border-primary-400 hover:bg-primary-400 hover:text-canvas-950">
                                {t("foodChain.more")} <span aria-hidden="true">→</span>
                            </Link>
                        </p>
                    </section>
                ) : null}

                <section aria-labelledby="ark-live-population-title" className="pt-24 md:pt-32">
                    <SectionHead id="ark-live-population-title" index="03" eyebrow={t("population.eyebrow")} title={t("population.title")} intro={t("population.intro")} />
                    <div className="mt-10 md:mt-14">
                        <HomeArkPopulations
                            locale={locale}
                            words={{
                                total: t("population.total"),
                                backfill: t("population.backfill"),
                                day24: t("population.day24"),
                                same: t("population.same"),
                                unavailable: t("population.unavailable"),
                                axisStart: t("population.axisStart"),
                                axisNow: t("population.axisNow"),
                                legend: t("population.legend")
                            }}
                        />
                    </div>
                </section>

                {rhythmPick ? (
                    <section aria-labelledby="ark-live-rhythm-title" className="pt-24 md:pt-32">
                        <header className="grid gap-y-4 border-t border-line-200 pt-3 md:grid-cols-12 md:gap-x-8">
                            <p className="flex items-center gap-3 text-[11px] font-bold uppercase tracking-[0.18em] text-ink-300 md:col-span-12">
                                <span className="text-primary-200 [font-variant-numeric:tabular-nums]">04</span>
                                <span>{t("rhythm.eyebrow")}</span>
                            </p>
                            <h2 id="ark-live-rhythm-title" className="font-display text-[2.5rem] font-bold leading-[0.95] tracking-tight text-white [text-wrap:balance] md:col-span-7 md:text-6xl">{t("rhythm.title")}</h2>
                            <p className="max-w-xl self-end text-base leading-relaxed text-ink-200 md:col-span-5 md:text-lg">{t("rhythm.line")}</p>
                        </header>
                        <div className="mt-8 md:mt-10">
                            <HomeRhythm
                                pick={rhythmPick}
                                words={{eyebrow: t("rhythm.eyebrow"), title: t("rhythm.title"), line: t("rhythm.line"), sd: t("rhythm.sd"), ark: t("rhythm.ark"), live: t("rhythm.live"), kind: t("rhythm.kind"), step: t("rhythm.step"), see: t("rhythm.see"), by: t("rhythm.by")}}
                            />
                        </div>
                        {/* What the dotted line is, for anyone who has never heard the term: an "i", the question, the plainest answer. */}
                        <details className="group mt-3 max-w-2xl">
                            <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm font-semibold text-white/75 transition-colors hover:text-white [&::-webkit-details-marker]:hidden">
                                <span aria-hidden="true" className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-white/45 font-serif text-[12px] font-bold italic leading-none group-open:border-primary-400 group-open:text-primary-200">i</span>
                                <span className="underline decoration-white/25 underline-offset-4">{t("rhythm.whatTitle")}</span>
                            </summary>
                            <p className="pb-1 pl-7 text-sm leading-relaxed text-ink-200">{t("rhythm.whatBody")}</p>
                        </details>
                    </section>
                ) : null}
            </div>
        </div>
    );
}

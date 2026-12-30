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
import {getOwnSpeciesArtworkResolver} from "@/data/species-artwork-index";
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
    // (Only animals whose icon art exists, by the drawings' own listing: a generic figure in a picture of three reads as broken.)
    const foodRead = await readArkFoodChainAboard(3600).catch(() => null);
    const foodEntries = foodRead ? await readArkFoodChainFeatured(foodRead, 12).catch(() => []) : [];
    const drawingOf = await getOwnSpeciesArtworkResolver();
    const drawn = new Set(homeFoodChainCandidates(foodEntries).filter((slug) => drawingOf(slug) === `${slug}.webp`));
    const foodChains = homeFoodChains(foodEntries, 3, (species) => drawn.has(species.slug));
    // The rhythm section's animal: a named founder's animal aboard, by the day; none, no section.
    const rhythmPick = await readHomeRhythmPick().catch(() => null);

    return (
        <div lang={locale} dir="ltr" className="bg-canvas-950 pb-24 md:pb-32">
            <div className="mx-auto w-full max-w-[88rem] px-4 md:px-8">
                {/* Who is aboard right now (the public read and the event log). */}
                <section aria-labelledby="ark-live-numbers-title" className="pt-10 md:pt-14">
                    <h2 id="ark-live-numbers-title" className="mb-4 font-sans text-[1.0625rem] font-semibold text-ink-200">{t("numbers.title")}</h2>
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

                <section aria-labelledby="ark-live-day-title" className="pt-20 md:pt-32">
                    <SectionHead id="ark-live-day-title" title={t("day.title")} intro={t("day.intro")} />
                </section>
            </div>
            <div className="mt-10 md:mt-14">
                <HomeArkDay frames={dayFrames} locale={locale} words={{awake: t("day.awake"), awakeLabel: t("day.awakeLabel"), date: t("day.date")}} />
            </div>
            <div className="mx-auto w-full max-w-[88rem] px-4 md:px-8">
                {foodChains.length ? (
                    <section aria-labelledby="ark-live-food-title" className="pt-20 md:pt-32">
                        <SectionHead id="ark-live-food-title" title={t("foodChain.title")} />
                        <div className="mt-10 md:mt-14">
                            <HomeFoodChains chains={foodChains} locale={locale} arkHref={getLocalePath(locale, "/ark")} words={{eats: t("foodChain.eats"), seeInArk: (animal) => t("foodChain.seeInArk", {animal})}} />
                        </div>
                        <p className="mt-10">
                            <Link href="/ark/food-chain" className="btn btn-second btn-sm">
                                {t("foodChain.more")}
                            </Link>
                        </p>
                    </section>
                ) : null}

                <section aria-labelledby="ark-live-population-title" className="pt-20 md:pt-32">
                    <SectionHead id="ark-live-population-title" title={t("population.title")} intro={t("population.intro")} />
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
                    <section aria-labelledby="ark-live-rhythm-title" className="pt-20 md:pt-32">
                        <SectionHead id="ark-live-rhythm-title" title={t("rhythm.title")} intro={t("rhythm.line")} />
                        <div className="mt-8 md:mt-10">
                            <HomeRhythm
                                pick={rhythmPick}
                                words={{eyebrow: t("rhythm.eyebrow"), title: t("rhythm.title"), line: t("rhythm.line"), sd: t("rhythm.sd"), ark: t("rhythm.ark"), live: t("rhythm.live"), kind: t("rhythm.kind"), step: t("rhythm.step"), see: t("rhythm.see"), by: t("rhythm.by")}}
                            />
                        </div>
                        {/* What the dotted line is, for anyone who has never heard the term: an "i", the question, the plainest answer. */}
                        <details className="fold mt-3 max-w-2xl">
                            <summary>{t("rhythm.whatTitle")}</summary>
                            <p className="pb-4 text-base leading-relaxed text-ink-200">{t("rhythm.whatBody")}</p>
                        </details>
                    </section>
                ) : null}
            </div>
        </div>
    );
}

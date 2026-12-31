import {Metadata} from "next";
import {templateSafeTitle, withBrandSuffix} from "@/lib/brand-title";
import type {ReactNode} from "react";
import Link from "@/app/[locale]/_components/link";
import StoreLinks from "@/app/[locale]/(composited)/_components/store-links";
import DisagreeStill from "@/app/[locale]/(composited)/_components/disagree-still";
import TextDiagramPanel from "@/app/[locale]/(composited)/_components/text-diagram-panel";
import HomeChatStill from "@/app/[locale]/(composited)/(home)/_components/home-chat-still";
import {
    animalsWorkPointBody,
    getDisagreeExample,
    PERSPECTIVE_FLOW_WIDTHS,
    type AnimalsWorkPoint
} from "@/data/animal-perspective";
import {getHowItWorksContent, HOW_IT_WORKS_PATH, HOW_IT_WORKS_UPDATED, type HowItWorksDetail, type HowItWorksStep} from "@/data/how-it-works";
import {ADVICE_FATIGUE_HREF, ANIMAL_TRIALS_HREF, TALK_HREF} from "@/data/public-navigation";
import {localeConfig} from "@/i18n";
import {getScopedTranslator} from "@/loaders/translation";
import {getAbsoluteAssetUrl, getAbsoluteUrl, getLocalePath, getMetadataLocale} from "@/lib/site";
import {plainInlineText} from "@/lib/inline-markup";
import {markdownAlternateTypes} from "@/lib/machine-copies/alternate";
import {ogImagePath, withOgCard} from "@/lib/og/og-image";
import {getSpeciesArtworkUrl} from "@/lib/species-artwork";
import {TRY_TALKING_SPECIES} from "@/lib/try-talking";
import {drawFlow} from "@/lib/text-diagram";
import {exampleDays} from "@/components/ark-week/example";
import {WeekCounts, WeekRules, WeekTells} from "@/components/ark-week/week-blocks";
import WeekLink from "@/components/ark-week/week-link";
import {WeekEvery} from "@/components/ark-week/week-parts";
import WeekStills from "@/components/ark-week/week-stills";
import {loadArkWeek} from "@/lib/ark-week/on";
import {arkPageWordsOf} from "@/lib/ark-week/page-words";
import {flowTold, howTold, pointsTold} from "@/lib/ark-week/told";
import {arkWeekWordsOf, type ArkWeekWords} from "@/lib/ark-week/words";
import {seasonWordsOf, type SeasonWords} from "@/lib/season-words";
import {loadLocaleMessages} from "@/loaders/locale";
import {clampMetaDescription} from "@/lib/seo/page-metadata";

export function generateStaticParams() {
    return [{locale: "en"}, {locale: "id"}];
}

type PageProps = {params: {locale: string}};

function pageLocale(locale: string) {
    return localeConfig.locales.includes(locale) ? locale : localeConfig.defaultLocale;
}

export async function generateMetadata({params}: PageProps): Promise<Metadata> {
    const locale = pageLocale(params.locale);
    const content = getHowItWorksContent(locale);
    const url = getLocalePath(locale, HOW_IT_WORKS_PATH);
    // What a result shows of it (S1's audit: 173 characters).
    const description = clampMetaDescription(content.metaDescription);

    return withOgCard({
        title: templateSafeTitle(content.metaTitle),
        description,
        alternates: {
            canonical: url,
            languages: localeConfig.locales.reduce((languages, item) => {
                languages[item] = getLocalePath(item, HOW_IT_WORKS_PATH);
                return languages;
            }, {"x-default": getLocalePath(localeConfig.defaultLocale, HOW_IT_WORKS_PATH)} as Record<string, string>),
            // The plain-text copy is English, so only the English page points at it.
            types: locale === localeConfig.defaultLocale ? markdownAlternateTypes(HOW_IT_WORKS_PATH) : undefined
        },
        openGraph: {
            type: "website",
            locale: getMetadataLocale(locale),
            title: withBrandSuffix(content.metaTitle),
            description,
            url,
            siteName: "AnimalDex"
        },
        twitter: {
            card: "summary_large_image",
            title: withBrandSuffix(content.metaTitle),
            description
        }
    }, content.metaTitle, "page", "how-it-works");
}

const ICON_PATHS: Record<AnimalsWorkPoint["id"], ReactNode> = {
    // A spark: the Power.
    power: <path d="M12 3.5 13.9 9.6 20 11.5 13.9 13.4 12 19.5 10.1 13.4 4 11.5 10.1 9.6Z" />,
    // A flag planted: its side, kept.
    side: <><path d="M6 20.5V4" /><path d="M6 4.5h11l-2.5 3.5L17 11.5H6" /></>,
    // A fork: two animals, two ways.
    disagree: <><path d="M12 20.5v-6" /><path d="M12 14.5 6 8.5V4" /><path d="M12 14.5l6-6V4" /><path d="M4 6l2-2 2 2" /><path d="M16 6l2-2 2 2" /></>,
    // The walking figure the chat puts on "YOUR STEP".
    step: <><circle cx="13" cy="4.3" r="1.8" fill="currentColor" stroke="none" /><path d="M11.4 8.6 8.9 13.9l3.6 1.9.9 5.2M11.4 8.6l3 1.2 1.8 3 2.8.7M8.9 13.9 6.8 20.5M11.4 8.6 7.8 10.3 6.4 13.2" /></>,
    // A boat on the water: the Ark.
    ark: <><path d="M4 14h16l-2.2 5H6.2Z" /><path d="M8 14V9.5h8V14" /><path d="M12 9.5V5" /></>,
    // A peak: its own challenge.
    trials: <><path d="M3.5 19.5 9.5 8l4 6.5 2.5-3.5 4.5 8.5Z" /><path d="M9.5 8V3.5l3 1.2-3 1.3" /></>
};

function PointIcon({id}: {id: AnimalsWorkPoint["id"]}) {
    return (
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            {ICON_PATHS[id]}
        </svg>
    );
}

function StepTitle({number, children}: {number: number; children: ReactNode}) {
    return (
        <h2 className="flex items-center gap-3 font-display text-4xl font-bold leading-none tracking-tight text-white md:text-5xl">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-primary-400 font-sans text-lg font-bold text-canvas-950">{number}</span>
            <span className="min-w-0">{children}</span>
        </h2>
    );
}

/** One of the three steps: its picture, its number and name, what happens, and the rest of it folded away. */
function Step({number, step, picture, more, moreLabel, flip = false}: {number: number; step: HowItWorksStep; picture: ReactNode; more: ReactNode; moreLabel: string; flip?: boolean}) {
    return (
        <li id={`step-${number}`} className="grid scroll-mt-24 grid-cols-1 items-center gap-x-12 gap-y-6 lg:grid-cols-2">
            <div className={flip ? "lg:order-2" : undefined}>{picture}</div>
            <div className="flex min-w-0 flex-col gap-4">
                <StepTitle number={number}>{step.title}</StepTitle>
                <p className="max-w-xl text-lg leading-8 text-ink-200">{step.body}</p>
                <details className="fold max-w-xl border-t border-t-white/10">
                    <summary>{moreLabel}<span className="sr-only">: {step.title}</span></summary>
                    <div className="flex flex-col gap-4 pb-5 text-base leading-7 text-ink-200">{more}</div>
                </details>
            </div>
        </li>
    );
}

/** Step 3 once "Last one standing" is there for everybody: a week on the Ark in eight pictures, what counts, and what an animal can be told. */
function WeekStep({step, words, season, everyRule, locale}: {step: HowItWorksStep; words: ArkWeekWords; season: SeasonWords; /** What the link to /ark/how-it-works says. */ everyRule: string; locale: string}) {
    return (
        <li id="step-3" className="flex scroll-mt-24 flex-col gap-12">
            <div className="flex flex-col items-start gap-4">
                <StepTitle number={3}>{step.title}</StepTitle>
                <p className="max-w-xl text-lg leading-8 text-ink-200">{step.body}</p>
                <WeekLink words={{quiet: season.title, watch: words.watchLive, left: words.leftWatchLive}} language={locale} className="btn btn-second mt-1" />
            </div>
            <section id="week" aria-labelledby="week-title" className="flex min-w-0 scroll-mt-24 flex-col gap-6">
                <div className="flex flex-wrap items-end justify-between gap-x-12 gap-y-5">
                    <div>
                        <h3 id="week-title" className="part-title">{words.weekTitle}</h3>
                        <p className="part-intro">{words.weekIntro}</p>
                    </div>
                    <dl className="flex flex-wrap gap-x-10 gap-y-3">
                        <div>
                            <dt className="label-sm">{words.starts}</dt>
                            <dd className="text-[1.0625rem] font-semibold leading-6 text-white"><WeekEvery hours={0} language={locale} /></dd>
                        </div>
                        <div>
                            <dt className="label-sm">{words.lastTen}</dt>
                            <dd className="text-[1.0625rem] font-semibold leading-6 text-white"><WeekEvery hours={144} language={locale} /></dd>
                        </div>
                    </dl>
                </div>
                <div>
                    <p className="chip mb-3">{words.example}</p>
                    <div className="-mx-4 md:-mx-8"><WeekStills days={exampleDays(words, season.left, locale)} heading="h4" /></div>
                </div>
            </section>
            <div className="grid grid-cols-1 gap-x-12 gap-y-10 lg:grid-cols-2">
                <section aria-labelledby="counts-title" className="min-w-0">
                    <h3 id="counts-title" className="part-title-sm mb-4">{words.counts}</h3>
                    <WeekCounts words={words} season={season} />
                </section>
                <section aria-labelledby="tell-title" className="min-w-0">
                    <h3 id="tell-title" className="part-title-sm">{words.tellTitle}</h3>
                    <p className="part-intro mb-4">{words.tellBody}</p>
                    <WeekTells words={words} />
                </section>
            </div>
            <div>
                <details className="fold border-t border-t-white/10">
                    <summary><h3>{words.outTitle}</h3></summary>
                    <p>{words.outBody}</p>
                </details>
                <details className="fold">
                    <summary><h3>{season.officialRules}</h3></summary>
                    <div>
                        <WeekRules words={words} season={season} />
                        <p className="mt-4"><Link href="/ark/how-it-works" className="link">{everyRule}</Link></p>
                    </div>
                </details>
            </div>
        </li>
    );
}

function Detail({detail, children}: {detail: HowItWorksDetail; children?: ReactNode}) {
    return (
        <>
            <h3 className="font-sans text-[1.0625rem] font-semibold text-white">{detail.title}</h3>
            {detail.paragraphs.map((paragraph) => <p key={paragraph.slice(0, 40)}>{paragraph}</p>)}
            {children}
        </>
    );
}

/** A real photo, or a still of the Ark, in the sizes the home page has them. */
function StepPhoto({name, alt, eager = false}: {name: "catch-komodo" | "aboard-komodo"; alt: string; eager?: boolean}) {
    const set = (format: string) => (name === "catch-komodo" ? [480, 960] : [480, 720]).map((width) => `/images/home/ark/${name}-${width}.${format} ${width}w`).join(", ");
    return (
        <picture>
            <source type="image/avif" srcSet={set("avif")} sizes="(min-width: 1024px) 42rem, 94vw" />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/images/home/ark/${name}-480.webp`} srcSet={set("webp")} sizes="(min-width: 1024px) 42rem, 94vw" alt={alt} width={960} height={720} loading={eager ? "eager" : "lazy"} decoding="async" className="aspect-[4/3] w-full rounded-control object-cover" />
        </picture>
    );
}

/** "1. Capture" is a list item's own number in the HTML list. */
function withoutNumber(title: string) {
    return title.replace(/^\d+\.\s*/, "");
}

export default async function HowItWorksPage({params}: PageProps) {
    const locale = pageLocale(params.locale);
    const messages = await loadLocaleMessages(locale);
    const week = await loadArkWeek() ? arkWeekWordsOf(messages.arkWeek) : null;
    const content = howTold(locale, week);
    const points = pointsTold(locale, week);
    const flow = flowTold(locale, week);
    const disagree = getDisagreeExample(locale, getSpeciesArtworkUrl);
    const home = await getScopedTranslator(locale, "home");
    const pageUrl = getAbsoluteUrl(locale, HOW_IT_WORKS_PATH);
    const [yourStep, trials, onArk] = content.details;

    const schema = {
        "@context": "https://schema.org",
        "@type": "WebPage",
        name: content.metaTitle,
        description: content.metaDescription,
        inLanguage: locale,
        url: pageUrl,
        dateModified: HOW_IT_WORKS_UPDATED,
        image: getAbsoluteAssetUrl(ogImagePath("page", "how-it-works")),
        publisher: {"@type": "Organization", name: "AnimalDex"},
        about: points.map((point) => ({"@type": "Thing", name: point.title})),
        hasPart: {
            "@type": "HowTo",
            name: content.metaTitle,
            step: content.steps.map((step, index) => ({"@type": "HowToStep", position: index + 1, name: step.title, text: step.body, url: `${pageUrl}#step-${index + 1}`}))
        },
        mainEntity: {
            "@type": "ItemList",
            name: content.pointsTitle,
            itemListElement: points.map((point, index) => ({
                "@type": "ListItem",
                position: index + 1,
                name: point.text
            }))
        }
    };

    return (
        <div className="page flex flex-col gap-16 md:gap-24">
            <script type="application/ld+json" dangerouslySetInnerHTML={{__html: JSON.stringify(schema)}} />

            <header className="page-head">
                <h1>{plainInlineText(content.title)}</h1>
                <p>{content.intro}</p>
            </header>

            {/* The app's loop, in its order. */}
            <ol className="flex flex-col gap-16 md:gap-24">
                <Step
                    number={1}
                    step={content.steps[0]}
                    moreLabel={content.stepMore}
                    picture={<StepPhoto name="catch-komodo" alt={content.steps[0].pictureAlt} eager />}
                    more={(
                        <>
                            <h3 className="font-sans text-[1.0625rem] font-semibold text-white">{content.collectionTitle}</h3>
                            <p>{content.collectionBody}</p>
                        </>
                    )}
                />
                <Step
                    number={2}
                    step={content.steps[1]}
                    moreLabel={content.stepMore}
                    flip
                    picture={(
                        <HomeChatStill
                            image={TRY_TALKING_SPECIES.image}
                            words={{
                                label: home("chatStill.label"),
                                animal: home("chatStill.animal"),
                                power: home("chatStill.power"),
                                you: home("chatStill.you"),
                                reply: home("chatStill.reply"),
                                stepLabel: home("chatStill.stepLabel"),
                                step: home("chatStill.step"),
                                accept: home("chatStill.accept"),
                                other: home("chatStill.other"),
                                caption: home("chatStill.caption")
                            }}
                        />
                    )}
                    more={(
                        <>
                            <Detail detail={yourStep} />
                            <Detail detail={trials}>
                                <p><Link href={ANIMAL_TRIALS_HREF} className="font-semibold text-primary-200 underline underline-offset-4">{content.trialsLink}</Link></p>
                            </Detail>
                        </>
                    )}
                />
                {week ? <WeekStep step={content.steps[2]} words={week} season={seasonWordsOf(messages.appSeason)} everyRule={arkPageWordsOf(messages.arkPages).how.linkRules} locale={locale} /> : (
                    <Step
                        number={3}
                        step={content.steps[2]}
                        moreLabel={content.stepMore}
                        picture={<StepPhoto name="aboard-komodo" alt={content.steps[2].pictureAlt} />}
                        more={(
                            <Detail detail={onArk}>
                                <dl className="flex flex-col gap-3">
                                    {content.arkModes.map((mode) => (
                                        <div key={mode.title}>
                                            <dt className="font-semibold text-white">{mode.title}</dt>
                                            <dd>{mode.body}</dd>
                                        </div>
                                    ))}
                                </dl>
                                <p className="flex flex-wrap gap-x-6 gap-y-2 font-semibold [&_a]:text-primary-200 [&_a]:underline [&_a]:underline-offset-4">
                                    <Link href="/ark">{content.arkLink}</Link>
                                    <Link href="/ark/how-it-works">{content.arkHowLink}</Link>
                                </p>
                            </Detail>
                        )}
                    />
                )}
            </ol>

            {/* What to do first: the app, or a talk with an animal right here. */}
            <section aria-labelledby="how-cta-title" className="flex flex-col items-start gap-4">
                <h2 id="how-cta-title" className="font-display text-3xl font-bold tracking-tight text-white md:text-5xl">{content.ctaTitle}</h2>
                <p className="max-w-2xl text-lg leading-8 text-ink-200">{content.ctaBody}</p>
                <Link href={TALK_HREF} className="btn btn-main">{content.primaryCta}</Link>
                <StoreLinks variant="text" className="!mt-0 -ml-4 !justify-start" />
            </section>

            {/* The six points of the Help section (spec §3.2): a list, beside two animals who disagree. */}
            <section aria-labelledby="how-points-title" className="grid items-start gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
                <div>
                    <h2 id="how-points-title" className="font-display text-3xl font-bold tracking-tight text-white md:text-5xl">{content.pointsTitle}</h2>
                    <p className="mt-3 max-w-xl text-lg leading-8 text-ink-200">{content.pointsDescription}</p>
                    <ul className="mt-6 divide-y divide-white/10 border-y border-white/10">
                        {points.map((point) => (
                            <li key={point.id} className="flex gap-4 py-4">
                                <span className="mt-0.5 shrink-0 text-primary-200"><PointIcon id={point.id} /></span>
                                <div className="min-w-0">
                                    <h3 className="font-sans text-[1.0625rem] font-semibold text-white">{point.title}</h3>
                                    <p className="mt-1 text-base leading-7 text-ink-200">{animalsWorkPointBody(point)}</p>
                                    {point.id === "power" ? <p className="mt-1 text-[0.9375rem] leading-6 text-ink-300">{content.powerExample}</p> : null}
                                </div>
                            </li>
                        ))}
                    </ul>
                </div>
                <DisagreeStill example={disagree} className="lg:sticky lg:top-28" />
            </section>

            <section aria-label={content.loopEyebrow}>
                {/* The whole loop in five steps, as the chat would draw it. */}
                <details className="fold border-t border-t-white/10">
                    <summary><h2 className="font-sans text-[1.0625rem] font-semibold">{content.loopTitle}</h2></summary>
                    <div className="flex flex-col gap-5 pb-6">
                        <p className="max-w-2xl text-base leading-7 text-ink-200">{content.loopDescription}</p>
                        <TextDiagramPanel
                            title={flow.title}
                            lines={drawFlow({
                                steps: flow.steps,
                                width: PERSPECTIVE_FLOW_WIDTHS.step,
                                branch: {...flow.branch, width: PERSPECTIVE_FLOW_WIDTHS.branch}
                            })}
                            label={content.loopTitle}
                            equivalentLabel={locale === "id" ? "Baca sebagai daftar" : "Read it as a list"}
                            className="min-w-0"
                        >
                            <ol className="flex flex-col gap-2 text-base leading-7 text-ink-200">
                                {flow.steps.map((step, index) => (
                                    <li key={index} className="flex gap-3">
                                        <span aria-hidden="true" className="text-ink-300">{index + 1}.</span>
                                        <span><strong className="text-white">{withoutNumber(step.title)}.</strong> {step.body}</span>
                                    </li>
                                ))}
                            </ol>
                            <p className="mt-3 text-base leading-7 text-ink-200"><strong className="text-white">{flow.branch.title}:</strong> {flow.branch.body}</p>
                        </TextDiagramPanel>
                    </div>
                </details>
                <details className="fold">
                    <summary><h2 className="font-sans text-[1.0625rem] font-semibold">{content.safetyTitle}</h2></summary>
                    <p className="max-w-2xl pb-5 text-base leading-7 text-ink-200">{content.safetyBody}</p>
                </details>
                <Link href={ADVICE_FATIGUE_HREF} className="row">{content.articleCta}</Link>
            </section>
        </div>
    );
}

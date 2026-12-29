import {Metadata} from "next";
import Link from "@/app/[locale]/_components/link";
import {linkableUseCases} from "@/data/use-cases";
import {collectorPages} from "@/data/collector-pages";
import {loadLocaleMessages} from "@/loaders/locale";
import {getScopedTranslator} from "@/loaders/translation";
import {fillTopics, pageTopicsWords} from "@/lib/page-topics-words";
import {getAbsoluteUrl, getLocalePath, getMetadataLocale} from "@/lib/site";
import {localeConfig} from "@/i18n";
import StoreLinks from "@/app/[locale]/(composited)/_components/store-links";
import {withOgCard} from "@/lib/og/og-image";

export function generateStaticParams() {
    return [{locale: "en"}, {locale: "id"}];
}

function formatDate(locale: string, date: string) {
    return new Intl.DateTimeFormat(locale, {dateStyle: "long"}).format(new Date(date));
}

function catalogNumber(index: number) {
    return String(index + 1).padStart(3, "0");
}

/** The cards' line drawings, in the order the cards take them (public/images/brand/use-case-icons.svg). */
const USE_CASE_ICONS = ["paw", "binoculars", "growth", "camera", "compare", "collect"];

function Icon({name, className}: {name: string; className: string}) {
    return <svg aria-hidden="true" className={className}><use href={`/images/brand/use-case-icons.svg#${name}`} /></svg>;
}

/** What each use case's card looks like, said once on the grid. */
const cardsLook = [
    "grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3",
    "[&>article]:relative [&>article]:flex [&>article]:flex-col [&>article]:border [&>article]:border-line-300 [&>article]:bg-surface-900/40 [&>article]:p-6 [&>article]:transition [&>article:hover]:border-primary-400/40 [&>article:hover]:bg-surface-900/70",
    // Its number and its drawing.
    "[&_header]:flex [&_header]:items-start [&_header]:justify-between [&_header>span]:font-mono [&_header>span]:text-[11px] [&_header>span]:uppercase [&_header>span]:tracking-[0.18em] [&_header>span]:text-ink-400",
    "[&_header>div]:flex [&_header>div]:h-11 [&_header>div]:w-11 [&_header>div]:items-center [&_header>div]:justify-center [&_header>div]:border [&_header>div]:border-line-300 [&_header>div]:bg-surface-950 [&_header>div]:text-primary-200 [&_header>div]:transition [&>article:hover>header>div]:border-primary-400/40",
    "[&_h3]:mt-5 [&_h3]:font-display [&_h3]:text-2xl [&_h3]:font-bold [&_h3]:leading-snug [&_h3]:text-white",
    "[&_h3+p]:mt-3 [&_h3+p]:text-sm [&_h3+p]:leading-6 [&_h3+p]:text-ink-200 [&_h3+p]:line-clamp-4",
    // Who it is for.
    "[&_dl]:mt-4 [&_dl]:border [&_dl]:border-line-300 [&_dl]:bg-surface-950/60 [&_dl]:px-4 [&_dl]:py-3 [&_dt]:text-[11px] [&_dt]:font-bold [&_dt]:uppercase [&_dt]:tracking-[0.16em] [&_dt]:text-ink-400 [&_dd]:mt-1 [&_dd]:text-sm [&_dd]:font-semibold [&_dd]:text-white [&_dd]:line-clamp-2",
    "[&_footer]:mt-5 [&_footer]:flex [&_footer]:items-center [&_footer]:justify-between [&_footer]:border-t [&_footer]:border-line-300 [&_footer]:pt-4 [&_footer]:text-xs [&_footer]:text-ink-400",
    "[&_footer>a]:text-sm [&_footer>a]:font-bold [&_footer>a]:text-primary-200 [&_footer>a]:transition [&>article:hover>footer>a]:text-primary-100"
].join(" ");

const guidesLook = [
    "grid grid-cols-1 gap-3 md:grid-cols-2",
    "[&>a]:flex [&>a]:items-center [&>a]:justify-between [&>a]:rounded-xl [&>a]:border [&>a]:border-line-300 [&>a]:px-5 [&>a]:py-4 [&>a]:font-semibold [&>a]:text-white [&>a]:transition [&>a:hover]:border-primary-400/40 [&>a:hover]:text-primary-100",
    "[&_span]:font-normal [&_span]:text-primary-200 [&_span]:transition [&>a:hover>span]:translate-x-0.5"
].join(" ");

export async function generateMetadata({params}: {params: {locale: string}}): Promise<Metadata> {
    const locale = params.locale;
    const messages = await loadLocaleMessages(locale);
    const baseKeywords = Array.isArray(messages.meta?.keywords) ? messages.meta.keywords : [];
    const useCaseKeywords = Array.from(new Set(linkableUseCases.flatMap((entry) => entry.searchIntents)));
    const title = messages.useCases?.metaTitle || "AnimalDex Use Cases";
    const description = messages.useCases?.metaDescription || messages.meta?.description || "";
    const words = pageTopicsWords(messages.pageTopics);

    return withOgCard({
        title,
        description,
        keywords: [...baseKeywords, ...useCaseKeywords],
        alternates: {
            canonical: getLocalePath(locale, "/use-cases"),
            languages: localeConfig.locales.reduce((acc, localeItem) => {
                acc[localeItem] = getLocalePath(localeItem, "/use-cases");
                return acc;
            }, {
                "x-default": getLocalePath(localeConfig.defaultLocale, "/use-cases")
            } as Record<string, string>)
        },
        openGraph: {
            type: "website",
            locale: getMetadataLocale(locale),
            title: `${title} | AnimalDex`,
            description,
            url: getLocalePath(locale, "/use-cases")
        },
        twitter: {
            card: "summary_large_image",
            title: `${title} | AnimalDex`,
            description
        }
    }, words.useCasesOgAlt, "page", "use-cases");
}

export default async function UseCasesIndexPage({params}: {params: {locale: string}}) {
    const locale = params.locale;
    const t = await getScopedTranslator(locale, "useCases");
    const words = pageTopicsWords((await loadLocaleMessages(locale)).pageTopics);
    const pageUrl = getAbsoluteUrl(locale, "/use-cases");

    const schema = {
        "@context": "https://schema.org",
        "@type": "CollectionPage",
        name: t("title"),
        description: t("description"),
        url: pageUrl,
        inLanguage: locale,
        hasPart: linkableUseCases.map((entry) => ({
            "@type": "WebPage",
            name: entry.title,
            url: getAbsoluteUrl(locale, `/use-cases/${entry.slug}`),
            dateModified: entry.updatedAt
        }))
    };

    // "Updated {date}": the date itself is a <time>.
    const [updatedBefore, updatedAfter = ""] = words.useCasesIndexUpdated.split("{date}");
    const featured = linkableUseCases[0];
    const remainingUseCases = linkableUseCases.slice(1);

    return (
        <div className="relative w-full overflow-hidden bg-surface-950">
            <script type="application/ld+json" dangerouslySetInnerHTML={{__html: JSON.stringify(schema)}} />

            <section className="mx-auto flex w-full max-w-[80rem] flex-col gap-16 px-4 py-12 md:px-8 md:py-20">

                {/* ---------- Hero ---------- */}
                <header className="relative grid gap-10 md:grid-cols-[1.1fr_0.9fr] md:items-center">
                    <div className="pointer-events-none absolute -inset-x-12 -top-24 -z-10 h-[28rem] bg-[radial-gradient(circle_at_20%_0%,rgba(34,197,94,0.14),transparent_60%)]" />

                    <div className="flex flex-col gap-6">
                        <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.24em] text-primary-200">
                            <span className="h-px w-6 bg-primary-400/50" />
                            {t("eyebrow")}
                        </p>

                        <h1 className="max-w-xl font-display text-4xl font-bold leading-[1.05] text-white md:text-5xl lg:text-[3.4rem]">
                            {words.useCasesIndexHeroTitle}
                        </h1>

                        <p className="max-w-lg text-base leading-7 text-ink-200 md:text-lg">
                            {words.useCasesIndexHeroBody}
                        </p>

                        <div className="flex flex-col gap-3 pt-2 sm:flex-row">
                            <a
                                href="#paths"
                                className="inline-flex items-center justify-center rounded-full bg-primary-400 px-6 py-3 text-sm font-bold text-black transition hover:bg-primary-300"
                            >
                                {words.useCasesIndexFindPath}
                            </a>
                            <a
                                href="#download"
                                className="inline-flex items-center justify-center rounded-full border border-line-300 px-6 py-3 text-sm font-bold text-white transition hover:border-primary-400/50"
                            >
                                {words.useCasesIndexDownload}
                            </a>
                        </div>
                    </div>

                    {/* Product mockup: a real dex entry, not a decorative dashboard */}
                    <div className="relative mx-auto w-full max-w-sm">
                        <div className="absolute -inset-3 -z-10  border border-line-300/60" />
                        <div className="  border border-line-300 bg-surface-900 p-5 shadow-2xl shadow-black/40">
                            <div className="flex items-center justify-between">
                                <span className="font-mono text-[11px] uppercase tracking-[0.18em] text-primary-200">
                                    {words.useCasesIndexMockEntry}
                                </span>
                                <span className="rounded-full bg-primary-400/15 px-2 py-0.5 text-[11px] font-bold text-primary-100">
                                    {words.useCasesIndexMockMatch}
                                </span>
                            </div>

                            <div className="mt-4 flex items-center gap-4">
                                <div className="flex h-16 w-16 shrink-0 items-center justify-center  border border-line-300 bg-surface-950">
                                    <Icon name="binoculars" className="h-7 w-7 text-primary-200" />
                                </div>
                                <div>
                                    <p className="font-display text-xl font-bold text-white">Eastern Bluebird</p>
                                    <p className="text-sm italic text-ink-300">Sialia sialis</p>
                                </div>
                            </div>

                            <div className="mt-4 flex flex-wrap gap-2">
                                <span className="rounded-full border border-line-300 px-2.5 py-1 text-[11px] font-medium text-ink-200">{words.useCasesIndexMockWildlife}</span>
                                <span className="rounded-full border border-line-300 px-2.5 py-1 text-[11px] font-medium text-ink-200">{words.useCasesIndexMockFirst}</span>
                            </div>

                            <div className="mt-5 flex items-center justify-between border-t border-line-300 pt-4">
                                <p className="text-xs text-ink-400">{words.useCasesIndexMockLogged}</p>
                                <p className="text-xs font-bold text-primary-200">{words.useCasesIndexMockAdded}</p>
                            </div>
                        </div>
                    </div>
                </header>

                {/* ---------- Trust strip ---------- */}
                <section className="flex flex-col gap-4  border border-line-300 px-6 py-5 text-sm sm:flex-row sm:items-center sm:justify-between">
                    <p className="font-semibold text-white">
                        {fillTopics(words.useCasesIndexTrust, {count: linkableUseCases.length})}
                    </p>
                    <div className="flex flex-wrap gap-x-6 gap-y-2 text-ink-300">
                        <span>{words.useCasesIndexFree}</span>
                        <span className="hidden text-line-300 sm:inline">·</span>
                        <span>{words.useCasesIndexPlatforms}</span>
                        <span className="hidden text-line-300 sm:inline">·</span>
                        <span>{fillTopics(words.useCasesIndexGuidesCount, {count: collectorPages.length})}</span>
                    </div>
                </section>

                {/* ---------- Featured ---------- */}
                {featured && (
                    <section className="grid gap-8  border border-line-300 bg-surface-900/60 p-6 md:grid-cols-[0.8fr_1.2fr] md:p-10">
                        <div className="flex flex-col items-start justify-between">
                            <span className="font-mono text-xs uppercase tracking-[0.2em] text-primary-200">
                                {fillTopics(words.useCasesIndexFeatured, {number: catalogNumber(0)})}
                            </span>
                            <div className="flex h-20 w-20 items-center justify-center  border border-primary-400/25 bg-primary-400/10">
                                <Icon name="paw" className="h-9 w-9 text-primary-200" />
                            </div>
                        </div>

                        <div className="flex flex-col justify-center">
                            <p className="text-xs font-bold uppercase tracking-[0.22em] text-primary-200">
                                {featured.shortLabel}
                            </p>
                            <h2 className="mt-3 max-w-2xl font-display text-3xl font-bold leading-tight text-white md:text-4xl">
                                {featured.title}
                            </h2>
                            <p className="mt-4 max-w-2xl text-base leading-7 text-ink-200">
                                {featured.description}
                            </p>

                            <Link
                                href={`/use-cases/${featured.slug}`}
                                className="mt-7 w-fit text-sm font-bold text-primary-200 transition hover:text-primary-100"
                                underline
                            >
                                {t("readCase")} →
                            </Link>
                        </div>
                    </section>
                )}

                {/* ---------- Paths grid ---------- */}
                <section id="paths" className="flex flex-col gap-8">
                    <SectionHeader
                        eyebrow={words.useCasesIndexPathsEyebrow}
                        title={words.useCasesIndexPathsTitle}
                        description={words.useCasesIndexPathsBody}
                    />

                    <div className={cardsLook}>
                        {remainingUseCases.map((entry, index) => (
                            <article key={entry.slug}>
                                <header>
                                    <span>{fillTopics(words.useCasesIndexCardNumber, {number: catalogNumber(index + 1)})}</span>
                                    <div><Icon name={USE_CASE_ICONS[index % USE_CASE_ICONS.length]} className="h-5 w-5" /></div>
                                </header>
                                <h3>{entry.title}</h3>
                                <p>{entry.description}</p>
                                <dl><dt>{words.useCasesIndexBestFor}</dt><dd>{entry.audience}</dd></dl>
                                <footer>
                                    <span>{updatedBefore}<time dateTime={entry.updatedAt}>{formatDate(locale, entry.updatedAt)}</time>{updatedAfter}</span>
                                    <Link href={`/use-cases/${entry.slug}`}>{`${t("readCase")} →`}</Link>
                                </footer>
                            </article>
                        ))}
                    </div>
                </section>

                {/* ---------- Collector guides ---------- */}
                <section className="grid grid-cols-1 gap-5 lg:grid-cols-[0.7fr_1.3fr]">
                    <div className="flex flex-col justify-center">
                        <p className="text-xs font-bold uppercase tracking-[0.22em] text-primary-200">
                            {words.useCasesIndexMoreEyebrow}
                        </p>
                        <h2 className="mt-3 font-display text-3xl font-bold text-white">
                            {words.useCasesIndexGuidesTitle}
                        </h2>
                        <p className="mt-3 text-sm leading-6 text-ink-200">
                            {words.useCasesIndexGuidesBody}
                        </p>
                    </div>

                    <div className={guidesLook}>
                        {collectorPages.map((entry) => <Link key={entry.slug} href={`/${entry.slug}`}>{entry.title}<span aria-hidden="true">→</span></Link>)}
                    </div>
                </section>

                {/* ---------- CTA ---------- */}
                <section
                    id="download"
                    className="relative overflow-hidden  border border-primary-500/25 bg-surface-900/60 p-8 text-center md:p-14"
                >
                    <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_0%,rgba(34,197,94,0.14),transparent_60%)]" />
                    <div className="relative mx-auto max-w-2xl">
                        <h2 className="font-display text-3xl font-bold text-white md:text-5xl">
                            {t("ctaTitle")}
                        </h2>
                        <p className="mt-4 text-base leading-7 text-ink-200 md:text-lg">
                            {t("ctaDescription")}
                        </p>
                        <div className="mt-8 flex justify-center">
                            <StoreLinks variant="text" />
                        </div>
                    </div>
                </section>
            </section>
        </div>
    );
}

function SectionHeader({eyebrow, title, description}: {eyebrow: string; title: string; description: string}) {
    return (
        <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-[0.22em] text-primary-200">
                {eyebrow}
            </p>
            <h2 className="mt-3 font-display text-3xl font-bold leading-tight text-white md:text-4xl">
                {title}
            </h2>
            <p className="mt-3 text-base leading-7 text-ink-200">
                {description}
            </p>
        </div>
    );
}

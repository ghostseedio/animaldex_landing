import type {Metadata} from "next";
import Image from "next/image";
import {localeConfig} from "@/i18n";
import {getAbsoluteUrl, getLocalePath, getMetadataLocale} from "@/lib/site";
import {withOgCard} from "@/lib/og/og-image";
import BrandLockup from "@/components/brand/brand-lockup";
import {pageEarnWords, type PageEarnWords} from "@/lib/page-earn-words";
import {loadLocaleMessages} from "@/loaders/locale";

const path = "/branding";

export async function generateMetadata({params}: {params: {locale: string}}): Promise<Metadata> {
    const locale = params.locale;
    const words = pageEarnWords((await loadLocaleMessages(locale)).pageEarn);
    const title = words.brandingMetaTitle;
    const description = words.brandingMetaDescription;

    return withOgCard({
        title,
        description,
        keywords: ["AnimalDex logo", "AnimalDex brand", "AnimalDex branding", "AnimalDex logo download", "AnimalDex brand assets"],
        alternates: {
            canonical: getLocalePath(locale, path),
            languages: localeConfig.locales.reduce((items, item) => {
                items[item] = getLocalePath(item, path);
                return items;
            }, {"x-default": getLocalePath(localeConfig.defaultLocale, path)} as Record<string, string>)
        },
        openGraph: {
            type: "website",
            locale: getMetadataLocale(locale),
            url: getLocalePath(locale, path),
            title,
            description
        }
    }, words.brandingOgAlt, "page", "branding");
}

const colors = [
    {name: "brandingColorLime", value: "#A7F432", className: "bg-primary-400", text: "text-canvas-950"},
    {name: "brandingColorGreen", value: "#21C05E", className: "bg-[#21C05E]", text: "text-canvas-950"},
    {name: "brandingColorForest", value: "#0D2A16", className: "bg-[#0D2A16]", text: "text-[#FFFFFF]"},
    {name: "brandingColorBlack", value: "#07100B", className: "bg-[#07100B]", text: "text-[#FFFFFF]"},
    {name: "brandingColorWhite", value: "#FFFFFF", className: "bg-white", text: "text-canvas-950"},
    {name: "brandingColorMuted", value: "#A8B0AA", className: "bg-[#A8B0AA]", text: "text-canvas-950"}
] satisfies Array<{name: keyof PageEarnWords; value: string; className: string; text: string}>;

function DownloadIcon() {
    return <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5 fill-none stroke-current stroke-2"><path d="M12 3v12m0 0 5-5m-5 5-5-5M4 20h16" /></svg>;
}

function CheckIcon() {
    return <svg aria-hidden="true" viewBox="0 0 24 24" className="mt-0.5 h-5 w-5 shrink-0 fill-none stroke-current stroke-2"><path d="m5 12 4 4L19 6" /></svg>;
}

export default async function BrandingPage({params}: {params: {locale: string}}) {
    const locale = params.locale;
    const words = pageEarnWords((await loadLocaleMessages(locale)).pageEarn);
    const schema = {
        "@context": "https://schema.org",
        "@type": "WebPage",
        name: words.brandingSchemaName,
        description: words.brandingSchemaDescription,
        url: getAbsoluteUrl(locale, path),
        about: {
            "@type": "Organization",
            name: "AnimalDex",
            logo: getAbsoluteUrl(locale, "/images/logo.webp"),
            url: getAbsoluteUrl(locale)
        },
        primaryImageOfPage: {
            "@type": "ImageObject",
            contentUrl: getAbsoluteUrl(locale, "/images/logo.webp"),
            caption: words.brandingSchemaCaption
        }
    };

    return (
        <div className="overflow-hidden">
            <script type="application/ld+json" dangerouslySetInnerHTML={{__html: JSON.stringify(schema)}} />

            <header className="relative px-4 pb-20 pt-16 md:px-8 md:pb-28 md:pt-24">
                <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_0%,rgba(167,244,50,.18),transparent_48%)]" />
                <div className="relative mx-auto flex max-w-6xl flex-col items-center text-center">
                    <p className="font-display text-sm font-bold uppercase tracking-[.24em] text-primary-200">{words.brandingEyebrow}</p>
                    <h1 className="mt-5 max-w-5xl font-display text-5xl font-extrabold leading-[.95] tracking-tight text-white md:text-7xl lg:text-8xl">
                        {words.brandingTitle}
                    </h1>
                    <p className="mt-7 max-w-3xl font-display text-lg font-semibold leading-8 text-ink-200 md:text-xl">
                        {words.brandingIntro}
                    </p>
                    <a href="/images/logo.webp" download className="mt-9 inline-flex items-center gap-2 rounded-full bg-primary-400 px-6 py-3.5 font-bold text-canvas-950 transition hover:bg-primary-300">
                        <DownloadIcon />{` ${words.brandingDownloadPrimary}`}
                    </a>
                </div>
            </header>

            <div className="mx-auto flex max-w-7xl flex-col gap-24 px-4 pb-24 md:px-8 md:pb-32">
                <section aria-labelledby="official-logo">
                    <div className="mb-8 max-w-3xl">
                        <p className="text-xs font-bold uppercase tracking-[.22em] text-primary-200">{words.brandingAssetsEyebrow}</p>
                        <h2 id="official-logo" className="mt-3 font-display text-4xl font-bold text-white md:text-6xl">{words.brandingAssetsTitle}</h2>
                        <p className="mt-4 text-lg leading-8 text-ink-200">{words.brandingAssetsIntro}</p>
                    </div>

                    <div className="grid gap-5 lg:grid-cols-2">
                        <article className="theme-dark flex min-h-[18rem] flex-col justify-between gap-8 bg-canvas-950 p-7 md:col-span-2 md:p-10 lg:col-span-2">
                            <p className="text-xs font-bold uppercase tracking-[.18em] text-ink-300">{words.brandingLockupLabel}</p>
                            <div className="flex justify-center">
                                <BrandLockup size={null} large className="max-w-full [--brand-size:52px] sm:[--brand-size:84px]" />
                            </div>
                            <p className="max-w-2xl text-sm leading-6 text-ink-300">{words.brandingLockupNote}</p>
                        </article>
                        <article className="flex min-h-[25rem] flex-col justify-between bg-canvas-950 p-7 md:p-10">
                            <p className="text-xs font-bold uppercase tracking-[.18em] text-ink-300">{words.brandingSymbolDarkLabel}</p>
                            <Image src="/images/logo.webp" alt={words.brandingSymbolDarkAlt} width={512} height={512} priority className="mx-auto h-auto w-full max-w-[15rem]" />
                            <a href="/images/logo.webp" download className="inline-flex items-center gap-2 self-start font-bold text-primary-200 hover:text-primary-100"><DownloadIcon />{` ${words.brandingDownloadWebp}`}</a>
                        </article>
                        <article className="flex min-h-[25rem] flex-col justify-between bg-surface-900 p-7 md:p-10">
                            <p className="text-xs font-bold uppercase tracking-[.18em] text-ink-300">{words.brandingSymbolTileLabel}</p>
                            <Image src="/images/brand/tile-512.webp" alt={words.brandingSymbolTileAlt} width={512} height={512} className="mx-auto h-auto w-full max-w-[15rem] rounded-[24%]" />
                            <a href="/images/brand/tile-512.webp" download className="inline-flex items-center gap-2 self-start font-bold text-primary-200 hover:text-primary-100"><DownloadIcon />{` ${words.brandingDownloadWebp}`}</a>
                        </article>
                        <article className="flex flex-col gap-3 border-t border-line-200 pt-6 md:col-span-2 lg:col-span-2">
                            <p className="text-xs font-bold uppercase tracking-[.18em] text-ink-300">{words.brandingRetiredLabel}</p>
                            <p className="max-w-3xl text-sm leading-6 text-ink-300">{words.brandingRetiredNote}</p>
                        </article>
                    </div>
                </section>

                <section aria-labelledby="logo-rules" className="grid gap-10 lg:grid-cols-[.8fr_1.2fr] lg:items-start">
                    <div>
                        <p className="text-xs font-bold uppercase tracking-[.22em] text-primary-200">{words.brandingUsageEyebrow}</p>
                        <h2 id="logo-rules" className="mt-3 font-display text-4xl font-bold text-white md:text-6xl">{words.brandingUsageTitle}</h2>
                        <p className="mt-5 text-lg leading-8 text-ink-200">{words.brandingUsageIntro}</p>
                    </div>
                    <div className="grid gap-5 sm:grid-cols-2">
                        <article className="  bg-surface-900/70 p-7">
                            <h3 className="font-display text-2xl font-bold text-white">{words.brandingDoTitle}</h3>
                            <ul className="mt-5 space-y-4 text-ink-200">
                                {[words.brandingDo1, words.brandingDo2, words.brandingDo3, words.brandingDo4].map((item) => <li key={item} className="flex gap-3"><span className="text-primary-300"><CheckIcon /></span>{item}</li>)}
                            </ul>
                        </article>
                        <article className="  bg-surface-900/70 p-7">
                            <h3 className="font-display text-2xl font-bold text-white">{words.brandingAvoidTitle}</h3>
                            <ul className="mt-5 space-y-4 text-ink-200">
                                {[words.brandingAvoid1, words.brandingAvoid2, words.brandingAvoid3, words.brandingAvoid4].map((item) => <li key={item} className="flex gap-3"><span className="font-bold text-red-300">×</span>{item}</li>)}
                            </ul>
                        </article>
                    </div>
                </section>

                <section aria-labelledby="brand-colors">
                    <p className="text-xs font-bold uppercase tracking-[.22em] text-primary-200">{words.brandingColorEyebrow}</p>
                    <h2 id="brand-colors" className="mt-3 font-display text-4xl font-bold text-white md:text-6xl">{words.brandingColorTitle}</h2>
                    <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                        {colors.map((color) => (
                            <article
                                key={color.value}
                                className={`${color.className} ${color.text} flex min-h-[13rem] flex-col justify-end  p-6 ${color.value === "#FFFFFF" ? "ring-1 ring-black/10" : "ring-1 ring-white/10"}`}
                            >
                            <h3 className="font-display text-xl font-bold">{words[color.name]}</h3>
                            <p className="mt-1 font-mono text-sm opacity-75">{color.value}</p>
                        </article>
                        ))}
                    </div>
                    <p className="mt-5 max-w-3xl text-base leading-7 text-ink-300">{words.brandingColorNote}</p>
                </section>

                <section aria-labelledby="typography" className="  bg-surface-900/60 p-7 md:p-12">
                    <p className="text-xs font-bold uppercase tracking-[.22em] text-primary-200">{words.brandingTypeEyebrow}</p>
                    <h2 id="typography" className="mt-3 font-display text-4xl font-extrabold text-white md:text-6xl">{words.brandingTypeTitle}</h2>
                    <div className="mt-10 grid gap-10 lg:grid-cols-2">
                        <div>
                            <p className="text-xs font-bold uppercase tracking-[.18em] text-ink-300">{words.brandingTypeDisplayLabel}</p>
                            <p className="mt-2 text-sm font-medium text-ink-300">{words.brandingTypeDisplayNote}</p>
                            <p className="mt-4 font-display text-5xl font-extrabold uppercase leading-none tracking-tight text-white md:text-7xl">{words.brandingTypeDisplaySample}</p>
                            <p className="mt-5 font-display text-2xl font-semibold text-ink-200">{words.brandingTypeDisplaySubSample}</p>
                        </div>
                        <div>
                            <p className="text-xs font-bold uppercase tracking-[.18em] text-ink-300">{words.brandingTypeBodyLabel}</p>
                            <p className="mt-2 text-sm font-medium text-ink-300">{words.brandingTypeBodyNote}</p>
                            <p className="mt-4 text-xl font-medium leading-9 text-white">{words.brandingTypeBodySample}</p>
                            <p className="mt-3 text-base font-semibold text-ink-200">{words.brandingTypeBodySubSample}</p>
                        </div>
                    </div>
                </section>

                <section aria-labelledby="brand-help" className="flex flex-col items-start justify-between gap-7  bg-gradient-to-br from-primary-500/20 to-surface-900 p-8 md:flex-row md:items-center md:p-12">
                    <div className="max-w-3xl">
                        <h2 id="brand-help" className="font-display text-3xl font-bold text-white md:text-5xl">{words.brandingHelpTitle}</h2>
                        <p className="mt-3 text-lg leading-8 text-ink-200">{words.brandingHelpBody}</p>
                    </div>
                    <a href="mailto:support@animaldex.app?subject=AnimalDex%20brand%20asset%20request" className="shrink-0 rounded-full bg-white px-6 py-3.5 font-bold text-canvas-950 hover:bg-primary-200">{words.brandingHelpButton}</a>
                </section>
            </div>
        </div>
    );
}

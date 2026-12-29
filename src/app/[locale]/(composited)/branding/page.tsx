import type {Metadata} from "next";
import {localeConfig} from "@/i18n";
import {getAbsoluteAssetUrl, getAbsoluteUrl, getLocalePath, getMetadataLocale} from "@/lib/site";
import {withOgCard} from "@/lib/og/og-image";
import {pageEarnWords, type PageEarnWords} from "@/lib/page-earn-words";
import {loadLocaleMessages} from "@/loaders/locale";

/** Nothing here belongs to one visitor: the page is made once per language, not once per visit. */
export const revalidate = 86400;

export function generateStaticParams() {
    return [{locale: "en"}, {locale: "id"}];
}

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

const brandBase = "/brand";

/** One download link: the file's own name is the label (SVG, PNG, ICO), the surrounding row says what it is. */
function FileLink({href, label, name}: {href: string; label: string; name?: string}) {
    return (
        <a href={href} download={name} className="inline-flex items-center gap-1.5 font-bold text-primary-200 hover:text-primary-100">
            <DownloadIcon />{label}
        </a>
    );
}

/** The four logo variations (primary, secondary, brandmark, favicon): each shown on its dark ground. */
function VariationHeading({n, name, title}: {n: number; name: string; title: string}) {
    return (
        <div>
            <p className="text-xs font-bold uppercase tracking-[.18em] text-ink-300">{`${n} · ${name}`}</p>
            <h3 className="mt-2 font-display text-2xl font-bold text-white md:text-3xl">{title}</h3>
        </div>
    );
}

const versions = [
    {id: "dark", name: "brandingVersionDark", frame: ""},
    {id: "forest", name: "brandingVersionForest", frame: ""},
    {id: "light", name: "brandingVersionLight", frame: ""},
    {id: "lime", name: "brandingVersionLime", frame: ""},
    {id: "mono-white", name: "brandingVersionMonoWhite", frame: "bg-[#07100B]"},
    {id: "mono-black", name: "brandingVersionMonoBlack", frame: "bg-[#E4E8E5]"},
    {id: "transparent", name: "brandingVersionTransparent", frame: "brand-checker"}
] satisfies Array<{id: string; name: keyof PageEarnWords; frame: string}>;

const appIcons = [
    {name: "brandingIconIosDark", file: "appicon-ios-dark", png: "appicon-ios-dark-1024.png", frame: "rounded-[22%]", ground: ""},
    {name: "brandingIconIosForest", file: "appicon-ios-forest", png: "appicon-ios-forest-1024.png", frame: "rounded-[22%]", ground: ""},
    {name: "brandingIconIosLime", file: "appicon-ios-lime", png: "appicon-ios-lime-1024.png", frame: "rounded-[22%]", ground: ""},
    {name: "brandingIconAndroidForeground", file: "appicon-android-foreground", png: "android-foreground-432.png", frame: "rounded-full", ground: "bg-[#0D2A16]"},
    {name: "brandingIconAndroidMono", file: "appicon-android-monochrome", png: "android-monochrome-432.png", frame: "rounded-full", ground: "bg-[#E4E8E5]"}
] satisfies Array<{name: keyof PageEarnWords; file: string; png: string; frame: string; ground: string}>;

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
            logo: getAbsoluteAssetUrl("/images/logo.webp"),
            url: getAbsoluteUrl(locale)
        },
        primaryImageOfPage: {
            "@type": "ImageObject",
            contentUrl: getAbsoluteAssetUrl("/images/logo.webp"),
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
                    {/* The one motto (owner, 2026-12-10): the only tagline, slogan or sign-off the brand uses. */}
                    <p className="mt-6 text-xs font-bold uppercase tracking-[.22em] text-ink-300">{words.brandingMottoLabel}</p>
                    <p className="mt-1 font-display text-2xl font-extrabold uppercase tracking-tight text-white md:text-3xl">{words.brandingTypeDisplaySample}</p>
                    <div className="mt-9 flex flex-col items-center gap-4 sm:flex-row">
                        <a href={`${brandBase}/animaldex-brand-kit.zip`} download className="inline-flex items-center gap-2 rounded-full bg-primary-400 px-6 py-3.5 font-bold text-canvas-950 transition hover:bg-primary-300">
                            <DownloadIcon />{` ${words.brandingDownloadKit}`}
                        </a>
                        <a href={`${brandBase}/logo/primary-dark.svg`} download className="inline-flex items-center gap-2 rounded-full px-5 py-3.5 font-bold text-primary-200 ring-1 ring-white/20 transition hover:text-primary-100 hover:ring-white/40">
                            <DownloadIcon />{` ${words.brandingDownloadPrimary}`}
                        </a>
                    </div>
                    <p className="mt-4 max-w-xl text-sm leading-6 text-ink-300">{words.brandingKitNote}</p>
                </div>
            </header>

            <div className="mx-auto flex max-w-7xl flex-col gap-24 px-4 pb-24 md:px-8 md:pb-32">
                <section aria-labelledby="official-logo">
                    <div className="mb-8 max-w-3xl">
                        <p className="text-xs font-bold uppercase tracking-[.22em] text-primary-200">{words.brandingAssetsEyebrow}</p>
                        <h2 id="official-logo" className="mt-3 font-display text-4xl font-bold text-white md:text-6xl">{words.brandingAssetsTitle}</h2>
                        <p className="mt-4 text-lg leading-8 text-ink-200">{words.brandingAssetsIntro}</p>
                    </div>

                    <div className="theme-dark grid gap-5 lg:grid-cols-2">
                        <article className="flex flex-col justify-between gap-8 bg-canvas-950 p-7 ring-1 ring-white/10 md:p-10 lg:col-span-2">
                            <VariationHeading n={1} name={words.brandingVarPrimary} title={words.brandingVarPrimaryTitle} />
                            <div className="flex justify-center">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={`${brandBase}/logo/primary-dark.svg`} alt={`${words.brandingVarPrimary} · ${words.brandingVersionDark}`} width={1017} height={306} fetchPriority="high" className="h-auto w-full max-w-3xl" />
                            </div>
                            <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
                                <p className="max-w-2xl text-sm leading-6 text-ink-300">{words.brandingVarPrimaryNote}</p>
                                <div className="flex shrink-0 gap-6">
                                    <FileLink href={`${brandBase}/logo/primary-dark.svg`} label={words.brandingDownloadSvg} />
                                    <FileLink href={`${brandBase}/logo/primary-dark.png`} label={words.brandingDownloadPng} />
                                </div>
                            </div>
                        </article>

                        <article className="flex flex-col justify-between gap-8 bg-canvas-950 p-7 ring-1 ring-white/10 md:p-10">
                            <VariationHeading n={2} name={words.brandingVarSecondary} title={words.brandingVarSecondaryTitle} />
                            <div className="flex justify-center">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={`${brandBase}/logo/secondary-dark.svg`} alt={`${words.brandingVarSecondary} · ${words.brandingVersionDark}`} width={819} height={643} loading="lazy" className="h-auto w-full max-w-sm" />
                            </div>
                            <div className="flex flex-col gap-5">
                                <p className="text-sm leading-6 text-ink-300">{words.brandingVarSecondaryNote}</p>
                                <div className="flex gap-6">
                                    <FileLink href={`${brandBase}/logo/secondary-dark.svg`} label={words.brandingDownloadSvg} />
                                    <FileLink href={`${brandBase}/logo/secondary-dark.png`} label={words.brandingDownloadPng} />
                                </div>
                            </div>
                        </article>

                        <article className="flex flex-col justify-between gap-8 bg-canvas-950 p-7 ring-1 ring-white/10 md:p-10">
                            <VariationHeading n={3} name={words.brandingVarBrandmark} title={words.brandingVarBrandmarkTitle} />
                            <div className="flex justify-center">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={`${brandBase}/logo/brandmark-dark.svg`} alt={`${words.brandingVarBrandmark} · ${words.brandingVersionDark}`} width={1024} height={1024} loading="lazy" className="h-auto w-full max-w-[18rem]" />
                            </div>
                            <div className="flex flex-col gap-5">
                                <p className="text-sm leading-6 text-ink-300">{words.brandingVarBrandmarkNote}</p>
                                <div className="flex gap-6">
                                    <FileLink href={`${brandBase}/logo/brandmark-dark.svg`} label={words.brandingDownloadSvg} />
                                    <FileLink href={`${brandBase}/logo/brandmark-dark.png`} label={words.brandingDownloadPng} />
                                </div>
                            </div>
                        </article>

                        <article className="flex flex-col justify-between gap-8 bg-canvas-950 p-7 ring-1 ring-white/10 md:p-10 lg:col-span-2">
                            <VariationHeading n={4} name={words.brandingVarFavicon} title={words.brandingVarFaviconTitle} />
                            <div className="flex items-end justify-center gap-8 sm:gap-12">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={`${brandBase}/favicon/favicon.svg`} alt={words.brandingVarFavicon} width={160} height={160} loading="lazy" className="h-32 w-32 sm:h-40 sm:w-40" />
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={`${brandBase}/favicon/favicon.svg`} alt="" width={48} height={48} loading="lazy" className="h-12 w-12" />
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={`${brandBase}/favicon/favicon.svg`} alt="" width={32} height={32} loading="lazy" className="h-8 w-8" />
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={`${brandBase}/favicon/favicon.svg`} alt="" width={16} height={16} loading="lazy" className="h-4 w-4" />
                            </div>
                            <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
                                <p className="max-w-2xl text-sm leading-6 text-ink-300">{words.brandingVarFaviconNote}</p>
                                <div className="flex shrink-0 gap-6">
                                    <FileLink href={`${brandBase}/favicon/favicon.svg`} label={words.brandingDownloadSvg} />
                                    <FileLink href={`${brandBase}/favicon/favicon-512.png`} label={words.brandingDownloadPng} />
                                    <FileLink href={`${brandBase}/favicon/favicon.ico`} label={words.brandingDownloadIco} />
                                </div>
                            </div>
                        </article>
                    </div>

                    <div className="mt-20">
                        <h3 className="font-display text-3xl font-bold text-white md:text-4xl">{words.brandingVersionsTitle}</h3>
                        <p className="mt-3 max-w-3xl text-base leading-7 text-ink-300">{words.brandingVersionsNote}</p>
                        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                            {versions.map((version) => {
                                const name = words[version.name];
                                return (
                                    <article key={version.id} className="flex flex-col bg-surface-900/70 ring-1 ring-white/10">
                                        <div className={`flex aspect-[10/3] items-center justify-center ${version.frame}`}>
                                            {/* eslint-disable-next-line @next/next/no-img-element */}
                                            <img src={`${brandBase}/logo/primary-${version.id}.svg`} alt={`${words.brandingVarPrimary} · ${name}`} width={1017} height={306} loading="lazy" className="h-full w-full object-contain" />
                                        </div>
                                        <div className="flex flex-1 flex-col gap-3 p-5">
                                            <h4 className="font-display text-xl font-bold text-white">{name}</h4>
                                            <ul className="space-y-1.5 text-sm text-ink-300">
                                                {([
                                                    ["primary", words.brandingVarPrimary],
                                                    ["secondary", words.brandingVarSecondary],
                                                    ["brandmark", words.brandingVarBrandmark]
                                                ] as const).map(([kind, kindName]) => (
                                                    <li key={kind} className="flex items-center justify-between gap-3">
                                                        <span>{kindName}</span>
                                                        <span className="flex gap-4">
                                                            <a href={`${brandBase}/logo/${kind}-${version.id}.svg`} download className="font-bold text-primary-200 hover:text-primary-100">{words.brandingDownloadSvg}</a>
                                                            <a href={`${brandBase}/logo/${kind}-${version.id}.png`} download className="font-bold text-primary-200 hover:text-primary-100">{words.brandingDownloadPng}</a>
                                                        </span>
                                                    </li>
                                                ))}
                                            </ul>
                                        </div>
                                    </article>
                                );
                            })}
                            <article className="flex flex-col justify-between gap-6 bg-gradient-to-br from-primary-500/20 to-surface-900 p-6 ring-1 ring-white/10">
                                <div>
                                    <h4 className="font-display text-xl font-bold text-white">{words.brandingKitCardTitle}</h4>
                                    <p className="mt-2 text-sm leading-6 text-ink-200">{words.brandingKitCardBody}</p>
                                </div>
                                <a href={`${brandBase}/animaldex-brand-kit.zip`} download className="inline-flex items-center gap-2 self-start rounded-full bg-primary-400 px-5 py-3 text-sm font-bold text-canvas-950 transition hover:bg-primary-300">
                                    <DownloadIcon />{` ${words.brandingDownloadKit}`}
                                </a>
                            </article>
                        </div>
                    </div>

                    <div className="mt-20">
                        <h3 className="font-display text-3xl font-bold text-white md:text-4xl">{words.brandingAppIconsTitle}</h3>
                        <p className="mt-3 max-w-3xl text-base leading-7 text-ink-300">{words.brandingAppIconsNote}</p>
                        <div className="mt-8 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
                            {appIcons.map((icon) => (
                                <article key={icon.file} className="flex flex-col gap-4 bg-surface-900/70 p-5 ring-1 ring-white/10">
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img src={`${brandBase}/app-icons/${icon.png}`} alt={words[icon.name]} width={160} height={160} loading="lazy" className={`mx-auto h-auto w-full max-w-[10rem] ring-1 ring-white/15 ${icon.frame} ${icon.ground}`} />
                                    <h4 className="text-lg font-bold text-white">{words[icon.name]}</h4>
                                    <div className="flex gap-5 text-sm">
                                        <FileLink href={`${brandBase}/app-icons/${icon.file}.svg`} label={words.brandingDownloadSvg} />
                                        <FileLink href={`${brandBase}/app-icons/${icon.png}`} label={words.brandingDownloadPng} />
                                    </div>
                                </article>
                            ))}
                        </div>
                    </div>

                    <div className="mt-20">
                        <h3 className="font-display text-3xl font-bold text-white md:text-4xl">{words.brandingSocialTitle}</h3>
                        <p className="mt-3 max-w-3xl text-base leading-7 text-ink-300">{words.brandingSocialNote}</p>
                        <div className="mt-8 grid items-start gap-4 md:grid-cols-[1fr_2fr]">
                            <article className="flex flex-col gap-4 bg-surface-900/70 p-5 ring-1 ring-white/10">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={`${brandBase}/social/avatar-1080.png`} alt={words.brandingSocialAvatar} width={1080} height={1080} loading="lazy" className="mx-auto h-auto w-full max-w-[16rem] rounded-full ring-1 ring-white/15" />
                                <h4 className="text-lg font-bold text-white">{words.brandingSocialAvatar}</h4>
                                <FileLink href={`${brandBase}/social/avatar-1080.png`} label={words.brandingDownloadPng} />
                            </article>
                            <article className="flex flex-col gap-4 bg-surface-900/70 p-5 ring-1 ring-white/10">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={`${brandBase}/social/og-1200x630.png`} alt={words.brandingSocialOg} width={1200} height={630} loading="lazy" className="h-auto w-full ring-1 ring-white/15" />
                                <h4 className="text-lg font-bold text-white">{words.brandingSocialOg}</h4>
                                <FileLink href={`${brandBase}/social/og-1200x630.png`} label={words.brandingDownloadPng} />
                            </article>
                        </div>
                    </div>

                    <article className="mt-16 flex flex-col gap-3 border-t border-line-200 pt-6">
                        <p className="text-xs font-bold uppercase tracking-[.18em] text-ink-300">{words.brandingRetiredLabel}</p>
                        <p className="max-w-3xl text-sm leading-6 text-ink-300">{words.brandingRetiredNote}</p>
                    </article>
                </section>

                <section aria-labelledby="logo-construction" className="theme-dark grid items-center gap-10 bg-canvas-950 p-7 md:p-12 lg:grid-cols-[1fr_1.1fr]">
                    <div>
                        <p className="text-xs font-bold uppercase tracking-[.22em] text-primary-200">{words.brandingGeoEyebrow}</p>
                        <h2 id="logo-construction" className="mt-3 font-display text-4xl font-bold text-white md:text-5xl">{words.brandingGeoTitle}</h2>
                        <div className="mt-6 space-y-4 text-lg leading-8 text-ink-200">
                            <p>{words.brandingGeoBody1}</p>
                            <p>{words.brandingGeoBody2}</p>
                            <p>{words.brandingGeoBody3}</p>
                        </div>
                    </div>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={`${brandBase}/construction.svg`} alt={words.brandingGeoAlt} width={1400} height={1300} loading="lazy" className="mx-auto h-auto w-full max-w-xl" />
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

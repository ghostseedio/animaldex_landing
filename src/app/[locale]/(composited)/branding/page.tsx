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
    {name: "brandingColorLime", value: "#A7F432"},
    {name: "brandingColorGreen", value: "#21C05E"},
    {name: "brandingColorForest", value: "#0D2A16"},
    {name: "brandingColorBlack", value: "#07100B"},
    {name: "brandingColorWhite", value: "#FFFFFF"},
    {name: "brandingColorMuted", value: "#A8B0AA"}
] satisfies Array<{name: keyof PageEarnWords; value: string}>;

function DownloadIcon() {
    return <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5 shrink-0 fill-none stroke-current stroke-2"><path d="M12 3v12m0 0 5-5m-5 5-5-5M4 20h16" /></svg>;
}

const brandBase = "/brand";

/** The files of one drawing, a small button each: the kind of file is on it, and what it is of is said to who cannot see the row. */
function Files({of, files}: {of: string; files: ReadonlyArray<readonly [label: string, href: string]>}) {
    return (
        <span className="flex flex-wrap gap-2">
            {files.map(([label, href]) => (
                <a key={href} href={`${brandBase}/${href}`} download className="chip chip-link" aria-label={`${of} · ${label}`}>{label}</a>
            ))}
        </span>
    );
}

/** The logo on its dark ground, first the widest one. The favicon is shown again at the sizes a browser uses. */
const variations = [
    {name: "brandingVarPrimary", title: "brandingVarPrimaryTitle", note: "brandingVarPrimaryNote", file: "logo/primary-dark", width: 1017, height: 306},
    {name: "brandingVarSecondary", title: "brandingVarSecondaryTitle", note: "brandingVarSecondaryNote", file: "logo/secondary-dark", width: 819, height: 643},
    {name: "brandingVarBrandmark", title: "brandingVarBrandmarkTitle", note: "brandingVarBrandmarkNote", file: "logo/brandmark-dark", width: 1024, height: 1024}
] satisfies Array<{name: keyof PageEarnWords; title: keyof PageEarnWords; note: keyof PageEarnWords; file: string; width: number; height: number}>;

const variationsLook = "mt-6 grid gap-x-12 gap-y-10 md:grid-cols-2 [&_h3]:font-sans [&_h3]:text-xl [&_h3]:font-semibold [&_h3]:leading-7 [&_h3]:text-white [&_h3+p]:mb-4 [&_h3+p]:mt-1 [&_h3+p]:text-base [&_h3+p]:leading-7 [&_h3+p]:text-ink-200";
/** The ground the logo is drawn on: the brand's near black, in both themes. */
const groundLook = "theme-dark mb-4 flex h-48 items-center justify-center gap-6 rounded-control bg-[#07100B] p-6 ring-1 ring-inset ring-white/10 md:h-64";
const iconsLook = "mt-5 grid gap-x-4 gap-y-8 [&_h4]:mb-2 [&_h4]:mt-3 [&_h4]:font-sans [&_h4]:text-base [&_h4]:font-semibold [&_h4]:text-white [&_img]:border [&_img]:border-white/10";
const rulesLook = "mt-3 flex flex-col gap-2.5 text-[1.0625rem] leading-7 text-ink-200 [&>li]:flex [&>li]:gap-3 [&_svg]:mt-1 [&_svg]:h-5 [&_svg]:w-5 [&_svg]:shrink-0 [&_svg]:fill-none [&_svg]:stroke-current [&_svg]:stroke-2";
const textLook = "mt-3 max-w-[44rem] text-[1.0625rem] leading-7 text-ink-200";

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

    const svg = words.brandingDownloadSvg;
    const png = words.brandingDownloadPng;
    const kinds = [
        ["primary", words.brandingVarPrimary],
        ["secondary", words.brandingVarSecondary],
        ["brandmark", words.brandingVarBrandmark]
    ] as const;

    return (
        <div className="page flex flex-col gap-12 md:gap-16">
            <script type="application/ld+json" dangerouslySetInnerHTML={{__html: JSON.stringify(schema)}} />

            <header className="page-head">
                <h1>{words.brandingTitle}</h1>
                <p>{words.brandingIntro}</p>
                <div className="mt-6 flex flex-wrap gap-3">
                    <a href={`${brandBase}/animaldex-brand-kit.zip`} download className="btn btn-main"><DownloadIcon />{words.brandingDownloadKit}</a>
                    <a href={`${brandBase}/logo/primary-dark.svg`} download className="btn btn-second"><DownloadIcon />{words.brandingDownloadPrimary}</a>
                </div>
                <div className="mt-3 max-w-[36rem]">
                    <p className="label-sm">{words.brandingKitNote}</p>
                </div>
                {/* The one motto (owner, 2026-12-10): the only tagline, slogan or sign-off the brand uses. */}
                <div className="mt-7">
                    <p className="label">{words.brandingMottoLabel}</p>
                    <p className="part-title-sm mt-1">{words.brandingTypeDisplaySample}</p>
                </div>
            </header>

            <section aria-labelledby="official-logo" className="flex flex-col gap-12">
                <div>
                    <h2 id="official-logo" className="part-title">{words.brandingAssetsTitle}</h2>
                    <p className="part-intro">{words.brandingAssetsIntro}</p>
                    <ul className={variationsLook}>
                        {variations.map((item, index) => (
                            <li key={item.name}>
                                <div className={groundLook}>
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img src={`${brandBase}/${item.file}.svg`} alt={`${words[item.name]} · ${words.brandingVersionDark}`} width={item.width} height={item.height} className="h-auto max-h-full w-auto" {...(index === 0 ? {fetchPriority: "high" as const} : {loading: "lazy" as const})} />
                                </div>
                                <p className="label">{words[item.name]}</p>
                                <h3>{words[item.title]}</h3>
                                <p>{words[item.note]}</p>
                                <Files of={words[item.name]} files={[[svg, `${item.file}.svg`], [png, `${item.file}.png`]]} />
                            </li>
                        ))}
                        <li>
                            <div className={groundLook}>
                                {[128, 48, 32, 16].map((size, index) => (
                                    // eslint-disable-next-line @next/next/no-img-element
                                    <img key={size} src={`${brandBase}/favicon/favicon.svg`} alt={index === 0 ? words.brandingVarFavicon : ""} width={size} height={size} loading="lazy" style={{width: size, height: size}} />
                                ))}
                            </div>
                            <p className="label">{words.brandingVarFavicon}</p>
                            <h3>{words.brandingVarFaviconTitle}</h3>
                            <p>{words.brandingVarFaviconNote}</p>
                            <Files of={words.brandingVarFavicon} files={[[svg, "favicon/favicon.svg"], [png, "favicon/favicon-512.png"], [words.brandingDownloadIco, "favicon/favicon.ico"]]} />
                        </li>
                    </ul>
                </div>

                <div>
                    <h3 className="part-title-sm">{words.brandingVersionsTitle}</h3>
                    <p className="part-intro">{words.brandingVersionsNote}</p>
                    <div className="mt-5 max-w-5xl border-t border-white/10 lg:grid lg:grid-cols-2 lg:items-start lg:gap-x-12 [&_h4]:font-sans [&_h4]:text-[1.0625rem] [&_h4]:font-semibold">
                        {versions.map((version) => {
                            const name = words[version.name];
                            return (
                                <details key={version.id} className="fold">
                                    <summary>
                                        <span className="flex min-w-0 items-center gap-4">
                                            {/* eslint-disable-next-line @next/next/no-img-element */}
                                            <img src={`${brandBase}/logo/primary-${version.id}.svg`} alt={`${words.brandingVarPrimary} · ${name}`} width={1017} height={306} loading="lazy" className={`h-auto w-[128px] shrink-0 rounded-tag border border-white/10 sm:w-[160px] ${version.frame}`} />
                                            <h4>{name}</h4>
                                        </span>
                                    </summary>
                                    <ul className="flex flex-col gap-2">
                                        {kinds.map(([kind, kindName]) => (
                                            <li key={kind} className="flex flex-wrap items-center gap-x-4">
                                                <span className="w-32 shrink-0 sm:w-40">{kindName}</span>
                                                <Files of={`${kindName} · ${name}`} files={[[svg, `logo/${kind}-${version.id}.svg`], [png, `logo/${kind}-${version.id}.png`]]} />
                                            </li>
                                        ))}
                                    </ul>
                                </details>
                            );
                        })}
                    </div>
                    <h4 className="mt-7 font-sans text-[1.0625rem] font-semibold text-white">{words.brandingKitCardTitle}</h4>
                    <p className="mt-1 text-base leading-7 text-ink-200">{words.brandingKitCardBody}</p>
                    <a href={`${brandBase}/animaldex-brand-kit.zip`} download className="btn btn-second btn-sm mt-3"><DownloadIcon />{words.brandingDownloadKit}</a>
                </div>

                <div>
                    <h3 className="part-title-sm">{words.brandingAppIconsTitle}</h3>
                    <p className="part-intro">{words.brandingAppIconsNote}</p>
                    <ul className={`grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 ${iconsLook}`}>
                        {appIcons.map((icon) => (
                            <li key={icon.file}>
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={`${brandBase}/app-icons/${icon.png}`} alt={words[icon.name]} width={160} height={160} loading="lazy" className={`h-auto w-full max-w-[8rem] ${icon.frame} ${icon.ground}`} />
                                <h4>{words[icon.name]}</h4>
                                <Files of={words[icon.name]} files={[[svg, `app-icons/${icon.file}.svg`], [png, `app-icons/${icon.png}`]]} />
                            </li>
                        ))}
                    </ul>
                </div>

                <div>
                    <h3 className="part-title-sm">{words.brandingSocialTitle}</h3>
                    <p className="part-intro">{words.brandingSocialNote}</p>
                    <ul className={`max-w-3xl items-end sm:grid-cols-[1fr_2fr] ${iconsLook}`}>
                        <li>
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={`${brandBase}/social/avatar-1080.png`} alt={words.brandingSocialAvatar} width={1080} height={1080} loading="lazy" className="h-auto w-full max-w-[10rem] rounded-full" />
                            <h4>{words.brandingSocialAvatar}</h4>
                            <Files of={words.brandingSocialAvatar} files={[[png, "social/avatar-1080.png"]]} />
                        </li>
                        <li>
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={`${brandBase}/social/og-1200x630.png`} alt={words.brandingSocialOg} width={1200} height={630} loading="lazy" className="h-auto w-full rounded-control" />
                            <h4>{words.brandingSocialOg}</h4>
                            <Files of={words.brandingSocialOg} files={[[png, "social/og-1200x630.png"]]} />
                        </li>
                    </ul>
                </div>

                <details className="fold max-w-3xl border-t border-white/10">
                    <summary>{words.brandingRetiredLabel}</summary>
                    <p>{words.brandingRetiredNote}</p>
                </details>
            </section>

            <section aria-labelledby="logo-construction" className="grid items-center gap-x-12 gap-y-6 md:grid-cols-2">
                <div>
                    <h2 id="logo-construction" className="part-title">{words.brandingGeoTitle}</h2>
                    <p className={textLook}>{words.brandingGeoBody1}</p>
                    <p className={textLook}>{words.brandingGeoBody2}</p>
                    <p className={textLook}>{words.brandingGeoBody3}</p>
                </div>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`${brandBase}/construction.svg`} alt={words.brandingGeoAlt} width={1400} height={1300} loading="lazy" className="h-auto w-full max-w-xl rounded-control bg-[#07100B]" />
            </section>

            <section aria-labelledby="logo-rules">
                <h2 id="logo-rules" className="part-title">{words.brandingUsageTitle}</h2>
                <p className="part-intro">{words.brandingUsageIntro}</p>
                <div className="mt-6 grid max-w-4xl gap-8 sm:grid-cols-2">
                    <div>
                        <h3 className="part-title-sm">{words.brandingDoTitle}</h3>
                        <ul className={`${rulesLook} [&_svg]:text-primary-300`}>
                            {[words.brandingDo1, words.brandingDo2, words.brandingDo3, words.brandingDo4].map((item) => <li key={item}><svg aria-hidden="true" viewBox="0 0 24 24"><path d="m5 12 4 4L19 6" /></svg>{item}</li>)}
                        </ul>
                    </div>
                    <div>
                        <h3 className="part-title-sm">{words.brandingAvoidTitle}</h3>
                        <ul className={`${rulesLook} [&_svg]:text-red-300`}>
                            {[words.brandingAvoid1, words.brandingAvoid2, words.brandingAvoid3, words.brandingAvoid4].map((item) => <li key={item}><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18" /></svg>{item}</li>)}
                        </ul>
                    </div>
                </div>
            </section>

            <section aria-labelledby="brand-colors">
                <h2 id="brand-colors" className="part-title">{words.brandingColorTitle}</h2>
                <p className="part-intro">{words.brandingColorNote}</p>
                <ul className="mt-6 grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-3 lg:grid-cols-6 [&_h3]:mt-2.5 [&_h3]:font-sans [&_h3]:text-base [&_h3]:font-semibold [&_h3]:text-white [&_p]:font-mono [&_p]:text-sm [&_p]:text-ink-300">
                    {colors.map((color) => (
                        <li key={color.value}>
                            <div className="h-24 rounded-control border border-white/10" style={{backgroundColor: color.value}} />
                            <h3>{words[color.name]}</h3>
                            <p>{color.value}</p>
                        </li>
                    ))}
                </ul>
            </section>

            <section aria-labelledby="typography">
                <h2 id="typography" className="part-title">{words.brandingTypeTitle}</h2>
                <div className="mt-6 grid gap-10 lg:grid-cols-2">
                    <div>
                        <p className="label">{words.brandingTypeDisplayLabel}</p>
                        <p className="mt-1.5 text-base leading-7 text-ink-300">{words.brandingTypeDisplayNote}</p>
                        <p className="mt-4 font-display text-[2.75rem] font-bold leading-none tracking-tight text-white md:text-6xl">{words.brandingTypeDisplaySample}</p>
                    </div>
                    <div>
                        <p className="label">{words.brandingTypeBodyLabel}</p>
                        <p className="mt-1.5 text-base leading-7 text-ink-300">{words.brandingTypeBodyNote}</p>
                        <p className="mt-4 text-xl font-medium leading-8 text-white">{words.brandingTypeBodySample}</p>
                        <p className="mt-3 text-base font-semibold leading-7 text-ink-200">{words.brandingTypeBodySubSample}</p>
                    </div>
                </div>
            </section>

            <section aria-labelledby="brand-help">
                <h2 id="brand-help" className="part-title">{words.brandingHelpTitle}</h2>
                <p className="part-intro">{words.brandingHelpBody}</p>
                <a href="mailto:support@animaldex.app?subject=AnimalDex%20brand%20asset%20request" className="btn btn-main mt-5">{words.brandingHelpButton}</a>
            </section>
        </div>
    );
}

import '@/app/[locale]/_assets/globals.css'
import React, {ReactNode} from "react";
import {notFound} from "next/navigation";
import {fontClassName, fontCssVariables} from "@/app/fonts";
import {localeConfig} from "@/i18n";
import {Metadata} from "next";
import Cursor from "@/app/[locale]/_components/cursor";
import NavigationProgress from "@/app/[locale]/_components/navigation-progress";
import {loadLocaleMessages} from "@/loaders/locale";
import GoogleAnalytics from "@/components/analytics/google-analytics";
import CampaignAttribution from "@/app/[locale]/_components/campaign-attribution";
import AuthEventReporter from "@/components/analytics/auth-event-reporter";
import AppLocaleSync from "@/app/[locale]/_components/app-locale-sync";
import {getMetadataLocale, getSiteUrl} from "@/lib/site";
import {ARK_RENDER_IMAGE} from "@/lib/seo/ark-pages";
import {appStoreUrl, googlePlayUrl} from "@/lib/store-links";
import {AskAnimalDexProvider} from "@/components/ask-animaldex/ask-animaldex-provider";
import AskAnimalDexSurface from "@/components/ask-animaldex/ask-animaldex-surface";
import {getAskDrawerLabels} from "@/loaders/ask-labels";
import {getAiGateWords} from "@/loaders/ai-gate-words";
import {AiChatGateProvider} from "@/components/ai-gate/ai-chat-gate";
import ThemeScript from "@/components/theme/theme-script";
import CaptureMediaGuard from "@/components/capture-media-guard/capture-media-guard";

// 192 px rendition of /images/logo.webp (400 px, 132 KB), which every page
// used to download at high priority as a rel=icon.
// The geometric spiral-paw logo (owner-approved 2026-12-10) replaced the files at these fixed names, so every icon
// link carries a version query: browsers keep favicons for a long time and would otherwise show the old mark.
const ICON_V = "?v=2026-12";
const brandIconUrl = `/icon-192.webp${ICON_V}`;
// The default share card (SEO lane S3, 2026-11-12): a real render of the live Ark, the 3D world the product is
// about (S1's audit: the old advice-chat card was every page's fallback). A new file name, so networks fetch it afresh.
const socialImageUrl = ARK_RENDER_IMAGE;

type RootLayoutProps = {
    children: ReactNode;
    params: { locale: string };
};

export default async function RootLayout(
    {children, params: {locale: reqLocale}}: RootLayoutProps
) {
    if (!localeConfig.locales.includes(reqLocale)) {
        notFound();
    }

    const locale = reqLocale;
    // Ask AnimalDex is mounted once for every locale route — the composited
    // pages, the authenticated app, the journal and the legal pages — so one
    // conversation follows the reader instead of each surface owning a copy.
    // Its copy is resolved here because this codebase hands translations to
    // client components as props rather than through a context.
    // Every chat surface asks through one gate: the age check and the AI consent (SPEC 3.1).
    const [askLabels, gateWords] = await Promise.all([getAskDrawerLabels(locale), getAiGateWords(locale)]);

    // noinspection HtmlRequiredTitleElement
    return (
        <html data-theme="dark" suppressHydrationWarning lang={locale} className="scroll-smooth selection:bg-primary-200 selection:text-canvas-950">
        <head>
            <ThemeScript />
        </head>
        <body className={`${fontClassName} font-sans font-medium overscroll-none`} style={fontCssVariables}>
            <GoogleAnalytics />
            <CampaignAttribution />
            <AuthEventReporter />
            <AppLocaleSync locale={locale} />
            <Cursor />
            <CaptureMediaGuard />
            <NavigationProgress />
            <AiChatGateProvider words={gateWords}>
                <AskAnimalDexProvider locale={locale}>
                    {children}
                    <AskAnimalDexSurface labels={askLabels} />
                </AskAnimalDexProvider>
            </AiChatGateProvider>
        </body>
        </html>
    )
}

export async function generateMetadata({params: {locale: reqLocale}}: RootLayoutProps): Promise<Metadata> {
    const locale = localeConfig.locales.includes(reqLocale) ? reqLocale : localeConfig.defaultLocale;
    const messages = await loadLocaleMessages(locale);
    const meta = (messages.meta || {}) as Record<string, unknown>;
    const fullTitle = typeof meta.fullTitle === "string" ? meta.fullTitle : "AnimalDex";
    const title = typeof meta.title === "string" ? meta.title : "AnimalDex";
    const description = typeof meta.description === "string" ? meta.description : fullTitle;

    return {
        metadataBase: new URL(getSiteUrl()),
        title: {
            default: fullTitle,
            template: `%s | ${title}`
        },
        description,
        // No site-wide keywords: the home page's list leaked onto every page without its own (S1's audit).
        generator: "Next.js",
        other: {
            "apple-itunes-app": "app-id=6761607780",
            "facebook-domain-verification": "hi8zc0bm4dg7qrn95luj9isnn21ldo"
        },
        colorScheme: "dark light",
        themeColor: "#21C05E",
        category: "education",
        applicationName: title,
        appLinks: {
            ios: {
                url: appStoreUrl,
                app_store_id: "6761607780",
                app_name: "AnimalDex"
            },
            android: {
                package: "app.animaldex",
                url: googlePlayUrl,
                app_name: "AnimalDex"
            }
        },
        robots: {
            index: true,
            follow: true,
            googleBot: {
                index: true,
                follow: true,
                "max-image-preview": "large",
                "max-snippet": -1,
                "max-video-preview": -1
            }
        },
        formatDetection: {
            telephone: false,
            email: false,
            address: false
        },
        icons: {
            icon: [
                {url: `/favicon.svg${ICON_V}`, type: 'image/svg+xml', sizes: 'any'},
                {url: `/favicon.ico${ICON_V}`, sizes: '48x48'},
                {url: `/favicon-32x32.png${ICON_V}`, sizes: '32x32', type: 'image/png'},
                {url: `/favicon-16x16.png${ICON_V}`, sizes: '16x16', type: 'image/png'}
            ],
            shortcut: `/favicon.ico${ICON_V}`,
            apple: `/apple-touch-icon.png${ICON_V}`,
            other: [
                {
                    rel: "icon",
                    url: brandIconUrl,
                    sizes: "192x192",
                    type: "image/webp"
                }
            ]
        },
        manifest: "/site.webmanifest",
        // GROWTH item 5: Safari's Add to Home Screen / Add to Dock opens it in its own window, as the manifest asks.
        appleWebApp: {capable: true, title: "AnimalDex", statusBarStyle: "black-translucent"},
        openGraph: {
            type: "website",
            locale: getMetadataLocale(locale),
            title: fullTitle,
            description,
            siteName: title,
            images: [
                {
                    url: socialImageUrl,
                    width: 1200,
                    height: 630,
                    alt: fullTitle
                }
            ],
        },
        twitter: {
            card: "summary_large_image",
            title: fullTitle,
            description,
            images: [socialImageUrl],
        }
    };
}
